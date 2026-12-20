-- V1: schemas, RLS context helpers, encryption key registry, tenants, users, roles.
--
-- Column conventions for personal data (see docs/01-data-design.md §3):
--   *_enc    bytea  AES-256-GCM envelope: [ver 1B][key_id 2B][nonce 12B][ciphertext][tag 16B],
--                   AAD = "<table>.<column>:<row id>" so a ciphertext cannot be moved to another row.
--   *_bidx   bytea  HMAC-SHA256(blind-index key, normalized value) for exact-match lookup only.
--   *_masked text   display form (홍*동, 010-****-1234, a***@d***.com); never enough to re-identify.
-- Money: bigint in minor units (KRW = won) + ISO-4217 currency. Never float.

CREATE SCHEMA app;
CREATE SCHEMA audit;

-- RLS context, set by the app per transaction with SET LOCAL.
-- Unset -> NULL -> policies match nothing (fail closed).
CREATE FUNCTION app.ctx_tenant() RETURNS uuid
  LANGUAGE sql STABLE SET search_path = pg_catalog
AS $$ SELECT NULLIF(current_setting('app.tenant_id', true), '')::uuid $$;

CREATE FUNCTION app.ctx_user() RETURNS uuid
  LANGUAGE sql STABLE SET search_path = pg_catalog
AS $$ SELECT NULLIF(current_setting('app.user_id', true), '')::uuid $$;

CREATE FUNCTION app.touch_updated_at() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog
AS $$ BEGIN NEW.updated_at := now(); RETURN NEW; END $$;

-- Rejects UPDATE/DELETE on ledgers, histories and logs.
CREATE FUNCTION app.forbid_mutation() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog
AS $$ BEGIN
  RAISE EXCEPTION 'append-only table %.%: % is not allowed', TG_TABLE_SCHEMA, TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'insufficient_privilege';
END $$;

-- Envelope-encryption key registry. DEKs are stored only wrapped by a KMS/Vault KEK;
-- plaintext keys exist only in app memory. One ACTIVE key per purpose; old keys stay
-- DECRYPT_ONLY until a re-encryption job has moved every row to the new key.
CREATE TABLE app.crypto_key (
  key_id      smallint    PRIMARY KEY,
  purpose     text        NOT NULL CHECK (purpose IN ('PII','PASSPORT','FINANCIAL','BLIND_INDEX','PAYLOAD')),
  algorithm   text        NOT NULL CHECK (algorithm IN ('AES-256-GCM','ARIA-256-GCM','HMAC-SHA256')),
  wrapped_dek bytea       NOT NULL,
  kek_ref     text        NOT NULL,  -- KMS key ARN / Vault transit key name
  status      text        NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','DECRYPT_ONLY','RETIRED')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  retired_at  timestamptz,
  CHECK ((purpose = 'BLIND_INDEX') = (algorithm = 'HMAC-SHA256'))
);
CREATE UNIQUE INDEX crypto_key_one_active ON app.crypto_key (purpose) WHERE status = 'ACTIVE';

-- Partner (숙소 운영사) = tenant.
CREATE TABLE app.tenant (
  id                      uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  legal_name              text        NOT NULL,
  display_name            text        NOT NULL,
  business_reg_no         varchar(10) NOT NULL UNIQUE CHECK (business_reg_no ~ '^[0-9]{10}$'), -- public NTS registry data
  representative_name_enc bytea,      -- personal data for sole proprietors
  commission_rate_bp      int         NOT NULL CHECK (commission_rate_bp BETWEEN 0 AND 10000), -- 1500 = 15%
  settlement_cycle_days   int         NOT NULL DEFAULT 7 CHECK (settlement_cycle_days > 0),
  status                  text        NOT NULL DEFAULT 'PENDING'
                                      CHECK (status IN ('PENDING','ACTIVE','SUSPENDED','TERMINATED')),
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER tenant_touch BEFORE UPDATE ON app.tenant FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

-- Credentials, MFA, lockout and password hashing (Argon2id) live in Keycloak; this table
-- holds the profile only. Withdrawal wipes every PII column (enforced by CHECK).
CREATE TABLE app.app_user (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  idp_subject    text        NOT NULL UNIQUE,
  user_type      text        NOT NULL CHECK (user_type IN ('CUSTOMER','PARTNER','PLATFORM')),
  tenant_id      uuid        REFERENCES app.tenant (id),
  email_enc      bytea,
  email_bidx     bytea,
  email_masked   text,
  phone_enc      bytea,
  phone_bidx     bytea,
  phone_masked   text,
  name_enc       bytea,
  name_masked    text,
  birth_date_enc bytea,
  status         text        NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','LOCKED','WITHDRAWN')),
  last_login_at  timestamptz,
  withdrawn_at   timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CHECK ((user_type = 'PARTNER') = (tenant_id IS NOT NULL)),
  CHECK (status <> 'WITHDRAWN' OR (
         withdrawn_at IS NOT NULL
     AND email_enc IS NULL AND email_bidx IS NULL AND email_masked IS NULL
     AND phone_enc IS NULL AND phone_bidx IS NULL AND phone_masked IS NULL
     AND name_enc  IS NULL AND name_masked IS NULL AND birth_date_enc IS NULL))
);
CREATE UNIQUE INDEX app_user_email_bidx ON app.app_user (user_type, email_bidx) WHERE email_bidx IS NOT NULL;
CREATE INDEX app_user_phone_bidx ON app.app_user (phone_bidx) WHERE phone_bidx IS NOT NULL;
CREATE INDEX app_user_tenant ON app.app_user (tenant_id) WHERE tenant_id IS NOT NULL;
CREATE TRIGGER app_user_touch BEFORE UPDATE ON app.app_user FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

-- Current grants. Every grant/revoke is also written to audit.access_grant_log (kept 3 years).
CREATE TABLE app.user_role (
  user_id    uuid        NOT NULL REFERENCES app.app_user (id),
  role       text        NOT NULL CHECK (role IN (
                'CUSTOMER','PARTNER_OWNER','PARTNER_STAFF',
                'PLATFORM_ADMIN','PLATFORM_CS','PLATFORM_FINANCE','PLATFORM_SECURITY')),
  tenant_id  uuid        REFERENCES app.tenant (id),
  granted_by uuid        REFERENCES app.app_user (id),
  granted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, role),
  CHECK ((role LIKE 'PARTNER\_%') = (tenant_id IS NOT NULL))
);
CREATE INDEX user_role_tenant ON app.user_role (tenant_id) WHERE tenant_id IS NOT NULL;
