-- V3: channel manager. Channel credentials never enter the database: secret_ref points
-- at Vault / AWS Secrets Manager. Raw channel payloads contain guest PII and are stored
-- encrypted, in monthly partitions, for 90 days.

CREATE TABLE app.channel_connection (
  id                   uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id            uuid        NOT NULL,
  property_id          uuid        NOT NULL,
  channel_id           smallint    NOT NULL REFERENCES app.channel (id),
  external_property_id text        NOT NULL,
  secret_ref           text        NOT NULL CHECK (secret_ref ~ '^(vault|aws-sm)://'),
  inventory_mode       text        NOT NULL DEFAULT 'POOLED' CHECK (inventory_mode IN ('POOLED','ALLOCATED')),
  status               text        NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','PAUSED','DISCONNECTED')),
  last_full_sync_at    timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  UNIQUE (channel_id, external_property_id),
  UNIQUE (property_id, channel_id),
  FOREIGN KEY (tenant_id, property_id) REFERENCES app.property (tenant_id, id)
);
CREATE TRIGGER channel_connection_touch BEFORE UPDATE ON app.channel_connection FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TABLE app.channel_room_mapping (
  tenant_id          uuid NOT NULL,
  connection_id      uuid NOT NULL,
  room_type_id       uuid NOT NULL,
  rate_plan_id       uuid NOT NULL,
  external_room_code text NOT NULL,
  external_rate_code text NOT NULL,
  PRIMARY KEY (connection_id, external_room_code, external_rate_code),
  UNIQUE (connection_id, room_type_id, rate_plan_id),
  FOREIGN KEY (tenant_id, connection_id) REFERENCES app.channel_connection (tenant_id, id),
  FOREIGN KEY (tenant_id, room_type_id)  REFERENCES app.room_type (tenant_id, id),
  FOREIGN KEY (tenant_id, rate_plan_id)  REFERENCES app.rate_plan (tenant_id, id)
);

-- Outbound ARI pushes and inbound pulls, retried with backoff; DEAD = parked for an operator.
CREATE TABLE app.channel_sync_job (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid        NOT NULL,
  connection_id   uuid        NOT NULL,
  job_type        text        NOT NULL CHECK (job_type IN ('ARI_PUSH','RESERVATION_PULL','FULL_SYNC')),
  date_from       date,
  date_to         date,
  status          text        NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','RUNNING','SUCCEEDED','FAILED','DEAD')),
  attempts        int         NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error      text,       -- error code + sanitized message; never payload content
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (date_to IS NULL OR date_from IS NULL OR date_to >= date_from),
  FOREIGN KEY (tenant_id, connection_id) REFERENCES app.channel_connection (tenant_id, id)
);
CREATE INDEX channel_sync_job_due ON app.channel_sync_job (next_attempt_at) WHERE status IN ('PENDING','FAILED');
CREATE TRIGGER channel_sync_job_touch BEFORE UPDATE ON app.channel_sync_job FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

-- Raw message log for debugging and disputes. payload_sha256 proves integrity without decrypting.
CREATE TABLE app.channel_message_log (
  id             uuid        NOT NULL DEFAULT gen_random_uuid(),
  occurred_at    timestamptz NOT NULL DEFAULT now(),
  tenant_id      uuid        NOT NULL,
  connection_id  uuid        NOT NULL,
  direction      text        NOT NULL CHECK (direction IN ('INBOUND','OUTBOUND')),
  message_type   text        NOT NULL,   -- OTA_HotelAvailNotifRQ, OTA_HotelResNotifRQ, ...
  correlation_id text,
  http_status    smallint,
  latency_ms     int,
  payload_enc    bytea       NOT NULL,   -- AES-256-GCM, PAYLOAD key
  payload_sha256 bytea       NOT NULL,
  PRIMARY KEY (id, occurred_at)
) PARTITION BY RANGE (occurred_at);
CREATE INDEX channel_message_log_conn ON app.channel_message_log (connection_id, occurred_at);
CREATE TRIGGER channel_message_log_append_only BEFORE UPDATE OR DELETE ON app.channel_message_log
  FOR EACH ROW EXECUTE FUNCTION app.forbid_mutation();

-- Inbound reservations from channels; the unique key makes redelivery idempotent.
CREATE TABLE app.external_reservation (
  id                      uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id               uuid        NOT NULL,
  connection_id           uuid        NOT NULL,
  external_reservation_id text        NOT NULL,
  booking_stay_id         uuid,       -- FK added in V4
  status                  text        NOT NULL CHECK (status IN ('RECEIVED','APPLIED','MODIFIED','CANCELLED','REJECTED')),
  reject_reason           text,
  received_at             timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now(),
  UNIQUE (connection_id, external_reservation_id),
  FOREIGN KEY (tenant_id, connection_id) REFERENCES app.channel_connection (tenant_id, id)
);
CREATE TRIGGER external_reservation_touch BEFORE UPDATE ON app.external_reservation FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
