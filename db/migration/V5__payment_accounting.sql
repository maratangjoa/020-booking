-- V5: payments (Toss Payments), double-entry ledger, partner settlement, PG reconciliation.
-- PCI scope: no card number, CVC or expiry is ever stored; only the PG's masked number.

CREATE TABLE app.payment (
  id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id         uuid        NOT NULL REFERENCES app.booking (id),
  pg                 text        NOT NULL DEFAULT 'TOSS' CHECK (pg IN ('TOSS')),
  pg_order_id        text        NOT NULL UNIQUE CHECK (pg_order_id ~ '^[A-Za-z0-9_-]{6,64}$'),
  payment_key        text        UNIQUE,
  method             text        CHECK (method IN ('CARD','VIRTUAL_ACCOUNT','TRANSFER','EASY_PAY')),
  status             text        NOT NULL DEFAULT 'READY' CHECK (status IN (
                       'READY','APPROVED','PARTIAL_CANCELLED','CANCELLED','FAILED','EXPIRED')),
  requested_amount   bigint      NOT NULL CHECK (requested_amount > 0),  -- server-side price; client amount is re-verified against it
  approved_amount    bigint      NOT NULL DEFAULT 0 CHECK (approved_amount >= 0),
  cancelled_amount   bigint      NOT NULL DEFAULT 0 CHECK (cancelled_amount >= 0),
  currency           char(3)     NOT NULL DEFAULT 'KRW',
  card_issuer        text,
  card_number_masked text        CHECK (card_number_masked IS NULL OR card_number_masked !~ '[0-9]{7,}'), -- guard: never a PAN
  approved_at        timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CHECK (cancelled_amount <= approved_amount),
  CHECK (approved_amount <= requested_amount)
);
CREATE INDEX payment_booking ON app.payment (booking_id);
CREATE TRIGGER payment_touch BEFORE UPDATE ON app.payment FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TABLE app.payment_transaction (
  id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id         uuid        NOT NULL REFERENCES app.payment (id),
  tx_type            text        NOT NULL CHECK (tx_type IN ('APPROVE','CANCEL','PARTIAL_CANCEL')),
  amount             bigint      NOT NULL CHECK (amount > 0),
  pg_transaction_key text        UNIQUE,
  idempotency_key    text        NOT NULL UNIQUE,  -- sent to the PG as Idempotency-Key
  status             text        NOT NULL CHECK (status IN ('SUCCEEDED','FAILED')),
  failure_code       text,
  requested_by       uuid        REFERENCES app.app_user (id),
  reason             text,
  occurred_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payment_transaction_payment ON app.payment_transaction (payment_id);
CREATE TRIGGER payment_transaction_append_only BEFORE UPDATE OR DELETE ON app.payment_transaction
  FOR EACH ROW EXECUTE FUNCTION app.forbid_mutation();

-- Webhooks: dedup by event id; trusted only after signature check or re-querying the PG API.
CREATE TABLE app.pg_webhook_event (
  id                  uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  pg                  text        NOT NULL CHECK (pg IN ('TOSS')),
  event_id            text        NOT NULL,
  event_type          text        NOT NULL,
  payload_enc         bytea       NOT NULL,  -- PAYLOAD key; may carry customer name/email
  payload_sha256      bytea       NOT NULL,
  verification        text        NOT NULL CHECK (verification IN ('SIGNATURE','API_REQUERY','FAILED')),
  received_at         timestamptz NOT NULL DEFAULT now(),
  processed_at        timestamptz,
  process_result      text        CHECK (process_result IN ('APPLIED','IGNORED_DUPLICATE','REJECTED','ERROR')),
  UNIQUE (pg, event_id)
);

-- Chart of accounts.
CREATE TABLE app.ledger_account (
  code         text PRIMARY KEY,
  name         text NOT NULL,
  account_type text NOT NULL CHECK (account_type IN ('ASSET','LIABILITY','EQUITY','REVENUE','EXPENSE')),
  normal_side  text NOT NULL CHECK (normal_side IN ('DEBIT','CREDIT'))
);
INSERT INTO app.ledger_account (code, name, account_type, normal_side) VALUES
  ('1100', 'PG 미수금',            'ASSET',     'DEBIT'),
  ('1200', '보통예금',             'ASSET',     'DEBIT'),
  ('1300', '공급사 선급금',        'ASSET',     'DEBIT'),
  ('2100', '입점사 미지급금',      'LIABILITY', 'CREDIT'),
  ('2200', '부가세 예수금',        'LIABILITY', 'CREDIT'),
  ('2300', '고객 선수금',          'LIABILITY', 'CREDIT'),
  ('2400', '공급사 미지급금',      'LIABILITY', 'CREDIT'),
  ('4100', '중개 수수료 수익',     'REVENUE',   'CREDIT'),
  ('4200', '상품 판매 수익',       'REVENUE',   'CREDIT'),
  ('4300', '취소 수수료 수익',     'REVENUE',   'CREDIT'),
  ('5100', 'PG 수수료 비용',       'EXPENSE',   'DEBIT'),
  ('5200', '상품 매입 원가',       'EXPENSE',   'DEBIT'),
  ('5300', '환차손익',             'EXPENSE',   'DEBIT');

-- Journal: immutable. Corrections are reversal entries (reverses_entry_id), never edits.
CREATE TABLE app.journal_entry (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_no          bigint      GENERATED ALWAYS AS IDENTITY UNIQUE,
  occurred_at       timestamptz NOT NULL DEFAULT now(),
  source_type       text        NOT NULL CHECK (source_type IN (
                      'PAYMENT','REFUND','SETTLEMENT','PAYOUT','PG_SETTLEMENT','SUPPLIER','ADJUSTMENT','REVERSAL')),
  source_id         uuid,
  description       text        NOT NULL,
  reverses_entry_id uuid        UNIQUE REFERENCES app.journal_entry (id),
  created_by        uuid        REFERENCES app.app_user (id),
  CHECK ((source_type = 'REVERSAL') = (reverses_entry_id IS NOT NULL))
);
CREATE INDEX journal_entry_source ON app.journal_entry (source_type, source_id);
CREATE TRIGGER journal_entry_append_only BEFORE UPDATE OR DELETE ON app.journal_entry
  FOR EACH ROW EXECUTE FUNCTION app.forbid_mutation();

CREATE TABLE app.journal_line (
  id           bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  entry_id     uuid        NOT NULL REFERENCES app.journal_entry (id),
  account_code text        NOT NULL REFERENCES app.ledger_account (code),
  tenant_id    uuid        REFERENCES app.tenant (id),  -- partner sub-ledger (2100 미지급금 per partner)
  debit        bigint      NOT NULL DEFAULT 0 CHECK (debit  >= 0),
  credit       bigint      NOT NULL DEFAULT 0 CHECK (credit >= 0),
  currency     char(3)     NOT NULL DEFAULT 'KRW',
  CHECK ((debit = 0) <> (credit = 0))
);
CREATE INDEX journal_line_entry ON app.journal_line (entry_id);
CREATE INDEX journal_line_account_tenant ON app.journal_line (account_code, tenant_id);
CREATE TRIGGER journal_line_append_only BEFORE UPDATE OR DELETE ON app.journal_line
  FOR EACH ROW EXECUTE FUNCTION app.forbid_mutation();

-- Debits = credits per entry and currency, checked at COMMIT (lines are inserted one by one).
CREATE FUNCTION app.check_journal_balanced() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog
AS $$
DECLARE unbalanced text;
BEGIN
  SELECT string_agg(currency, ',') INTO unbalanced FROM (
    SELECT currency FROM app.journal_line WHERE entry_id = NEW.entry_id
    GROUP BY currency HAVING sum(debit) <> sum(credit)) u;
  IF unbalanced IS NOT NULL THEN
    RAISE EXCEPTION 'journal entry % is unbalanced (%)', NEW.entry_id, unbalanced
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER journal_line_balanced AFTER INSERT ON app.journal_line
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.check_journal_balanced();

-- Partner payout bank account: account number is encrypted by law (FINANCIAL key).
CREATE TABLE app.partner_payout_account (
  id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          uuid        NOT NULL REFERENCES app.tenant (id),
  bank_code          char(3)     NOT NULL CHECK (bank_code ~ '^[0-9]{3}$'),
  account_no_enc     bytea       NOT NULL,
  account_no_masked  text        NOT NULL,
  holder_name_enc    bytea       NOT NULL,
  holder_name_masked text        NOT NULL,
  verified_at        timestamptz,  -- 1원 인증 / 예금주 조회
  -- New accounts start INACTIVE; the worker activates one only after verification + owner approval.
  status             text        NOT NULL DEFAULT 'INACTIVE' CHECK (status IN ('ACTIVE','INACTIVE')),
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  CHECK (status <> 'ACTIVE' OR verified_at IS NOT NULL)
);
CREATE UNIQUE INDEX partner_payout_account_one_active ON app.partner_payout_account (tenant_id) WHERE status = 'ACTIVE';
CREATE TRIGGER partner_payout_account_touch BEFORE UPDATE ON app.partner_payout_account FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

-- Settlement statement per partner and period. commission_vat = VAT on our commission.
CREATE TABLE app.settlement (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         uuid        NOT NULL REFERENCES app.tenant (id),
  period_start      date        NOT NULL,
  period_end        date        NOT NULL,
  gross_amount      bigint      NOT NULL CHECK (gross_amount >= 0),
  commission_amount bigint      NOT NULL CHECK (commission_amount >= 0),
  commission_vat    bigint      NOT NULL CHECK (commission_vat >= 0),
  adjustment_amount bigint      NOT NULL DEFAULT 0,
  net_payable       bigint      NOT NULL,
  currency          char(3)     NOT NULL DEFAULT 'KRW',
  status            text        NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','CONFIRMED','PAID','DISPUTED')),
  confirmed_by      uuid        REFERENCES app.app_user (id),
  confirmed_at      timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, period_start, period_end),
  CHECK (period_end >= period_start),
  CHECK (net_payable = gross_amount - commission_amount - commission_vat + adjustment_amount)
);
CREATE TRIGGER settlement_touch BEFORE UPDATE ON app.settlement FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TABLE app.settlement_item (
  settlement_id     uuid   NOT NULL,
  booking_stay_id   uuid   NOT NULL UNIQUE,  -- a stay is settled once; later changes go to adjustment_amount
  tenant_id         uuid   NOT NULL,
  gross_amount      bigint NOT NULL CHECK (gross_amount >= 0),
  commission_amount bigint NOT NULL CHECK (commission_amount >= 0),
  commission_vat    bigint NOT NULL CHECK (commission_vat >= 0),
  PRIMARY KEY (settlement_id, booking_stay_id),
  FOREIGN KEY (tenant_id, settlement_id)   REFERENCES app.settlement (tenant_id, id),
  FOREIGN KEY (tenant_id, booking_stay_id) REFERENCES app.booking_stay (tenant_id, id)
);

CREATE TABLE app.payout (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  settlement_id     uuid        NOT NULL UNIQUE,
  tenant_id         uuid        NOT NULL,
  payout_account_id uuid        NOT NULL,
  amount            bigint      NOT NULL CHECK (amount > 0),
  status            text        NOT NULL DEFAULT 'REQUESTED' CHECK (status IN ('REQUESTED','SENT','FAILED')),
  bank_tx_ref       text,
  requested_by      uuid        NOT NULL REFERENCES app.app_user (id),
  approved_by       uuid        NOT NULL REFERENCES app.app_user (id),  -- four-eyes: requester != approver
  requested_at      timestamptz NOT NULL DEFAULT now(),
  completed_at      timestamptz,
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CHECK (requested_by <> approved_by),
  FOREIGN KEY (tenant_id, settlement_id)     REFERENCES app.settlement (tenant_id, id),
  FOREIGN KEY (tenant_id, payout_account_id) REFERENCES app.partner_payout_account (tenant_id, id)
);
CREATE TRIGGER payout_touch BEFORE UPDATE ON app.payout FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

-- Money only goes to a verified, active account (a freshly registered one is INACTIVE).
CREATE FUNCTION app.check_payout_account_active() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog
AS $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.partner_payout_account a
                 WHERE a.id = NEW.payout_account_id AND a.tenant_id = NEW.tenant_id AND a.status = 'ACTIVE') THEN
    RAISE EXCEPTION 'payout account % is not active', NEW.payout_account_id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER payout_account_active BEFORE INSERT OR UPDATE OF payout_account_id ON app.payout
  FOR EACH ROW EXECUTE FUNCTION app.check_payout_account_active();

-- PG settlement file rows (imported CSV), matched against payment_transaction.
CREATE TABLE app.pg_settlement_record (
  id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  pg                 text        NOT NULL CHECK (pg IN ('TOSS')),
  payment_key        text        NOT NULL,
  pg_transaction_key text        NOT NULL,
  tx_type            text        NOT NULL CHECK (tx_type IN ('APPROVE','CANCEL')),
  amount             bigint      NOT NULL,
  fee                bigint      NOT NULL CHECK (fee >= 0),
  fee_vat            bigint      NOT NULL CHECK (fee_vat >= 0),
  settled_on         date        NOT NULL,
  source_file_sha256 bytea       NOT NULL,
  source_line        int         NOT NULL CHECK (source_line > 0),
  imported_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (pg, pg_transaction_key, tx_type)
);

CREATE TABLE app.reconciliation_result (
  id                     uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  pg_settlement_record_id uuid       REFERENCES app.pg_settlement_record (id),
  payment_transaction_id uuid        REFERENCES app.payment_transaction (id),
  status                 text        NOT NULL CHECK (status IN ('MATCHED','AMOUNT_MISMATCH','MISSING_IN_LEDGER','MISSING_IN_PG')),
  diff_amount            bigint      NOT NULL DEFAULT 0,
  resolved_by            uuid        REFERENCES app.app_user (id),
  resolved_at            timestamptz,
  note                   text,
  created_at             timestamptz NOT NULL DEFAULT now(),
  CHECK (pg_settlement_record_id IS NOT NULL OR payment_transaction_id IS NOT NULL)
);
CREATE INDEX reconciliation_open ON app.reconciliation_result (created_at) WHERE status <> 'MATCHED' AND resolved_at IS NULL;

-- Tax invoice for our commission (issued to the partner, 국세청 e-invoice).
CREATE TABLE app.tax_invoice (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid        NOT NULL,
  settlement_id   uuid        NOT NULL,
  supply_amount   bigint      NOT NULL CHECK (supply_amount >= 0),
  vat_amount      bigint      NOT NULL CHECK (vat_amount >= 0),
  issue_date      date        NOT NULL,
  nts_approval_no text        UNIQUE,
  status          text        NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','ISSUED','CANCELLED')),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, settlement_id) REFERENCES app.settlement (tenant_id, id)
);
CREATE TRIGGER tax_invoice_touch BEFORE UPDATE ON app.tax_invoice FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
