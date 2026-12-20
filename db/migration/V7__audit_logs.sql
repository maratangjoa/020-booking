-- V7: security audit trail and statutory logs (schema audit).
--
-- | table            | what                                   | keep   | basis                                         |
-- |------------------|----------------------------------------|--------|-----------------------------------------------|
-- | audit_log        | who changed what (business + admin)    | 3 y    | internal security policy                      |
-- | pii_access_log   | 개인정보 접속기록 (view/download/...)  | 2 y    | 안전성 확보조치 기준 제8조 (고유식별정보 처리)|
-- | auth_event_log   | login, MFA, lockout, token events      | 2 y    | 안전성 확보조치 기준 제8조                    |
-- | access_grant_log | 권한 부여·변경·말소                     | 3 y    | 안전성 확보조치 기준 제5조                    |
--
-- Tamper evidence: every row gets row_hash = SHA-256(row as jsonb) in a BEFORE INSERT trigger.
-- A worker job seals rows in id order into audit_seal (hash chain) and copies each seal to
-- S3 Object Lock (WORM). Altering or deleting a row breaks the chain on verification.
-- App roles get column-level INSERT only (no id/occurred_at/row_hash): they cannot backdate,
-- update, delete or truncate. Partitions are dropped only by apply_retention() run by o2o_migrator.

CREATE FUNCTION audit.set_row_hash() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog
AS $$ BEGIN
  NEW.row_hash := sha256(convert_to((to_jsonb(NEW) - 'row_hash')::text, 'UTF8'));
  RETURN NEW;
END $$;

CREATE SEQUENCE audit.audit_log_id_seq;
CREATE TABLE audit.audit_log (
  id               bigint      NOT NULL DEFAULT nextval('audit.audit_log_id_seq'),
  occurred_at      timestamptz NOT NULL DEFAULT now(),
  actor_user_id    uuid,
  actor_type       text        NOT NULL CHECK (actor_type IN ('CUSTOMER','PARTNER','PLATFORM','SYSTEM','CHANNEL')),
  actor_tenant_id  uuid,
  action           text        NOT NULL CHECK (action ~ '^[A-Z_]+\.[A-Z_]+$'),  -- BOOKING.CANCEL, RATE.UPDATE, ...
  target_type      text        NOT NULL,
  target_id        text,
  target_tenant_id uuid,
  outcome          text        NOT NULL CHECK (outcome IN ('SUCCESS','DENIED','ERROR')),
  changes          jsonb,      -- field diff; PII fields are written as "[REDACTED]"
  client_ip        inet,
  user_agent       text,
  request_id       text,
  row_hash         bytea       NOT NULL,
  PRIMARY KEY (id, occurred_at)
) PARTITION BY RANGE (occurred_at);
CREATE INDEX audit_log_actor ON audit.audit_log (actor_user_id, occurred_at);
CREATE INDEX audit_log_target ON audit.audit_log (target_type, target_id);

-- 개인정보 접속기록: 계정, 접속일시, 접속지(IP), 처리한 정보주체, 수행업무 (+ 다운로드 사유).
CREATE SEQUENCE audit.pii_access_log_id_seq;
CREATE TABLE audit.pii_access_log (
  id               bigint      NOT NULL DEFAULT nextval('audit.pii_access_log_id_seq'),
  occurred_at      timestamptz NOT NULL DEFAULT now(),
  accessor_user_id uuid        NOT NULL,
  accessor_role    text        NOT NULL,
  accessor_tenant_id uuid,
  client_ip        inet        NOT NULL,
  subject_type     text        NOT NULL CHECK (subject_type IN ('CUSTOMER','GUEST','PASSENGER','PARTNER_REP','PAYOUT_ACCOUNT')),
  subject_ref      uuid,       -- row id of the data subject, never the PII itself
  fields           text[]      NOT NULL,  -- e.g. {phone,name}
  task             text        NOT NULL CHECK (task IN ('VIEW','SEARCH','DOWNLOAD','EXPORT','UPDATE','DELETE','DECRYPT')),
  record_count     int         NOT NULL DEFAULT 1 CHECK (record_count >= 0),
  reason           text,
  request_id       text,
  row_hash         bytea       NOT NULL,
  PRIMARY KEY (id, occurred_at),
  CHECK (task NOT IN ('DOWNLOAD','EXPORT') OR length(reason) >= 5)
) PARTITION BY RANGE (occurred_at);
CREATE INDEX pii_access_log_accessor ON audit.pii_access_log (accessor_user_id, occurred_at);
CREATE INDEX pii_access_log_subject ON audit.pii_access_log (subject_ref);

-- Fed by a Keycloak event-listener SPI. Unknown usernames are stored only as a blind index.
CREATE SEQUENCE audit.auth_event_log_id_seq;
CREATE TABLE audit.auth_event_log (
  id             bigint      NOT NULL DEFAULT nextval('audit.auth_event_log_id_seq'),
  occurred_at    timestamptz NOT NULL DEFAULT now(),
  user_id        uuid,
  idp_subject    text,
  username_bidx  bytea,
  event_type     text        NOT NULL CHECK (event_type IN (
                   'LOGIN_SUCCESS','LOGIN_FAILURE','LOGOUT','MFA_SUCCESS','MFA_FAILURE','ACCOUNT_LOCKED',
                   'ACCOUNT_UNLOCKED','PASSWORD_CHANGED','PASSWORD_RESET','TOKEN_REFRESH','TOKEN_REVOKED','SESSION_EXPIRED')),
  client_ip      inet        NOT NULL,
  user_agent     text,
  failure_reason text,
  request_id     text,
  row_hash       bytea       NOT NULL,
  PRIMARY KEY (id, occurred_at)
) PARTITION BY RANGE (occurred_at);
CREATE INDEX auth_event_log_user ON audit.auth_event_log (user_id, occurred_at);
CREATE INDEX auth_event_log_ip ON audit.auth_event_log (client_ip, occurred_at);

CREATE SEQUENCE audit.access_grant_log_id_seq;
CREATE TABLE audit.access_grant_log (
  id             bigint      NOT NULL DEFAULT nextval('audit.access_grant_log_id_seq'),
  occurred_at    timestamptz NOT NULL DEFAULT now(),
  target_user_id uuid        NOT NULL,
  change_type    text        NOT NULL CHECK (change_type IN ('GRANT','REVOKE','ACCOUNT_CREATE','ACCOUNT_DISABLE')),
  role           text,
  tenant_id      uuid,
  changed_by     uuid        NOT NULL,
  reason         text        NOT NULL,
  client_ip      inet,
  row_hash       bytea       NOT NULL,
  PRIMARY KEY (id, occurred_at)
) PARTITION BY RANGE (occurred_at);
CREATE INDEX access_grant_log_target ON audit.access_grant_log (target_user_id, occurred_at);

-- Hash-chain seals: seal_hash = SHA-256(prev_seal_hash || row_hash[seq_from..seq_to] in id order).
-- Only rows older than 5 minutes are sealed so in-flight transactions cannot leave gaps.
CREATE TABLE audit.audit_seal (
  id             bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  log_table      text        NOT NULL CHECK (log_table IN ('audit_log','pii_access_log','auth_event_log','access_grant_log')),
  seq_from       bigint      NOT NULL,
  seq_to         bigint      NOT NULL,
  row_count      int         NOT NULL CHECK (row_count >= 0),
  prev_seal_hash bytea,
  seal_hash      bytea       NOT NULL,
  sealed_at      timestamptz NOT NULL DEFAULT now(),
  anchor_uri     text,       -- s3://<object-lock bucket>/seals/<log_table>/<id>.json
  CHECK (seq_to >= seq_from),
  UNIQUE (log_table, seq_from)
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['audit_log','pii_access_log','auth_event_log','access_grant_log'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT ON audit.%I FOR EACH ROW EXECUTE FUNCTION audit.set_row_hash()',
                   t || '_row_hash', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON audit.%I FOR EACH ROW EXECUTE FUNCTION app.forbid_mutation()',
                   t || '_append_only', t);
  END LOOP;
END $$;
CREATE TRIGGER audit_seal_append_only BEFORE UPDATE OR DELETE ON audit.audit_seal
  FOR EACH ROW EXECUTE FUNCTION app.forbid_mutation();

-- Retention per partitioned log. Floor of 90 days guards against a typo wiping evidence.
CREATE TABLE audit.retention_policy (
  parent_table regclass PRIMARY KEY,
  keep_for     interval NOT NULL CHECK (keep_for >= interval '90 days'),
  legal_basis  text     NOT NULL
);
INSERT INTO audit.retention_policy (parent_table, keep_for, legal_basis) VALUES
  ('audit.audit_log',         interval '3 years', '내부 보안정책'),
  ('audit.pii_access_log',    interval '2 years', '안전성 확보조치 기준 제8조'),
  ('audit.auth_event_log',    interval '2 years', '안전성 확보조치 기준 제8조'),
  ('audit.access_grant_log',  interval '3 years', '안전성 확보조치 기준 제5조'),
  ('app.channel_message_log', interval '90 days', '운영 디버깅·분쟁 대응 (PII 최소보관)');

-- Monthly partitions: current month + p_months_ahead, plus a DEFAULT partition as a safety net
-- (a non-empty DEFAULT partition raises an alert). Scheduled monthly (pg_cron / worker) as o2o_migrator.
CREATE FUNCTION audit.ensure_monthly_partitions(p_months_ahead int DEFAULT 3) RETURNS void
  LANGUAGE plpgsql SET search_path = pg_catalog
AS $$
DECLARE
  p     record;
  m     date;
  i     int;
BEGIN
  FOR p IN SELECT n.nspname, c.relname, rp.parent_table
           FROM audit.retention_policy rp
           JOIN pg_class c ON c.oid = rp.parent_table
           JOIN pg_namespace n ON n.oid = c.relnamespace LOOP
    EXECUTE format('CREATE TABLE IF NOT EXISTS %I.%I PARTITION OF %s DEFAULT',
                   p.nspname, p.relname || '_default', p.parent_table);
    FOR i IN 0..p_months_ahead LOOP
      m := (date_trunc('month', now()) + make_interval(months => i))::date;
      EXECUTE format('CREATE TABLE IF NOT EXISTS %I.%I PARTITION OF %s FOR VALUES FROM (%L) TO (%L)',
                     p.nspname, p.relname || '_' || to_char(m, 'YYYYMM'), p.parent_table,
                     m, (m + interval '1 month')::date);
    END LOOP;
  END LOOP;
END $$;

-- Drops monthly partitions entirely older than the policy. Returns the number dropped.
CREATE FUNCTION audit.apply_retention() RETURNS int
  LANGUAGE plpgsql SET search_path = pg_catalog
AS $$
DECLARE
  r       record;
  dropped int := 0;
BEGIN
  FOR r IN SELECT rp.parent_table, rp.keep_for, c.oid::regclass AS part, c.relname
           FROM audit.retention_policy rp
           JOIN pg_inherits i ON i.inhparent = rp.parent_table
           JOIN pg_class c ON c.oid = i.inhrelid
           WHERE c.relname ~ '_[0-9]{6}$' LOOP
    IF to_date(right(r.relname, 6), 'YYYYMM') + interval '1 month' < now() - r.keep_for THEN
      EXECUTE format('ALTER TABLE %s DETACH PARTITION %s', r.parent_table, r.part);
      EXECUTE format('DROP TABLE %s', r.part);
      dropped := dropped + 1;
    END IF;
  END LOOP;
  RETURN dropped;
END $$;

REVOKE ALL ON FUNCTION audit.ensure_monthly_partitions(int), audit.apply_retention() FROM PUBLIC;

SELECT audit.ensure_monthly_partitions(3);
