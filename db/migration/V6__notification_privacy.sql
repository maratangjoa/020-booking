-- V6: transactional outbox, email log, consent and data-subject requests.

-- Outbox: written in the same transaction as the business change, relayed to Kafka by the worker.
-- payload holds ids and codes only; consumers load PII themselves (rule checked in code review + test).
CREATE TABLE app.outbox_event (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  aggregate_type  text        NOT NULL,
  aggregate_id    uuid        NOT NULL,
  event_type      text        NOT NULL,
  payload         jsonb       NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  status          text        NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','PUBLISHED','FAILED')),
  attempts        int         NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  created_at      timestamptz NOT NULL DEFAULT now(),
  published_at    timestamptz
);
CREATE INDEX outbox_event_pending ON app.outbox_event (next_attempt_at) WHERE status IN ('PENDING','FAILED');

-- Sent mail log (resend, bounce handling). Kept 1 year, then recipient purged.
CREATE TABLE app.email_message (
  id                  uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_user_id   uuid        REFERENCES app.app_user (id),
  recipient_email_enc bytea,
  template_code       text        NOT NULL,  -- BOOKING_CONFIRMED, BOOKING_CANCELLED, CHECKIN_REMINDER, VOUCHER, ...
  ref_type            text        NOT NULL,
  ref_id              uuid        NOT NULL,
  dedup_key           text        NOT NULL UNIQUE,  -- e.g. 'BOOKING_CONFIRMED:<booking id>' -> one mail per event
  status              text        NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED','SENT','BOUNCED','FAILED')),
  provider_message_id text,
  attempts            int         NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  created_at          timestamptz NOT NULL DEFAULT now(),
  sent_at             timestamptz,
  retain_until        date        NOT NULL,
  purged_at           timestamptz,
  CHECK (purged_at IS NULL OR recipient_email_enc IS NULL)
);
CREATE INDEX email_message_retention ON app.email_message (retain_until) WHERE purged_at IS NULL;

-- Consent history: one row per decision, never overwritten (withdrawal = new row agreed=false).
CREATE TABLE app.consent_record (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid        NOT NULL REFERENCES app.app_user (id),
  consent_type     text        NOT NULL CHECK (consent_type IN (
                     'TERMS','PRIVACY_REQUIRED','PASSPORT_UNIQUE_ID','THIRD_PARTY_PARTNER',
                     'OVERSEAS_TRANSFER','MARKETING_EMAIL','MARKETING_SMS')),
  document_version text        NOT NULL,
  agreed           boolean     NOT NULL,
  decided_at       timestamptz NOT NULL DEFAULT now(),
  client_ip        inet,
  channel          text        NOT NULL CHECK (channel IN ('WEB','APP','CS'))
);
CREATE INDEX consent_record_user ON app.consent_record (user_id, consent_type, decided_at DESC);
CREATE TRIGGER consent_record_append_only BEFORE UPDATE OR DELETE ON app.consent_record
  FOR EACH ROW EXECUTE FUNCTION app.forbid_mutation();

-- Data-subject rights (열람·정정·삭제·처리정지), statutory answer within 10 days.
CREATE TABLE app.privacy_request (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid        NOT NULL REFERENCES app.app_user (id),
  request_type text        NOT NULL CHECK (request_type IN ('ACCESS','CORRECTION','DELETION','SUSPENSION','PORTABILITY')),
  status       text        NOT NULL DEFAULT 'RECEIVED' CHECK (status IN ('RECEIVED','IN_PROGRESS','COMPLETED','REJECTED')),
  requested_at timestamptz NOT NULL DEFAULT now(),
  due_at       timestamptz NOT NULL DEFAULT now() + interval '10 days',  -- statutory 10-day deadline, set by the DB
  completed_at timestamptz,
  handled_by   uuid        REFERENCES app.app_user (id),
  result_note  text,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (due_at > requested_at)
);
CREATE INDEX privacy_request_open ON app.privacy_request (due_at) WHERE status IN ('RECEIVED','IN_PROGRESS');
CREATE TRIGGER privacy_request_touch BEFORE UPDATE ON app.privacy_request FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
