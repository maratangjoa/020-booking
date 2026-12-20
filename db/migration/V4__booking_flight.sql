-- V4: bookings (stay + flight), guests, passengers, idempotency.
-- Split by audience: booking/contact/flight are platform+customer data; booking_stay and
-- booking_stay_guest carry tenant_id so a partner sees only its own stays, never flights or passports.
-- The customer API writes the PENDING booking (encrypted PII included), then starts the
-- Temporal saga with the booking id only, so no PII lands in workflow history.

CREATE TABLE app.booking (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_no       text        NOT NULL UNIQUE CHECK (booking_no ~ '^[A-Z0-9]{10}$'), -- random, not sequential (no enumeration)
  customer_user_id uuid        NOT NULL REFERENCES app.app_user (id),
  status           text        NOT NULL DEFAULT 'PENDING' CHECK (status IN (
                     'PENDING','HELD','PAID','CONFIRMED','CANCELLED','COMPLETED','FAILED')),
  total_amount     bigint      CHECK (total_amount >= 0),  -- NULL until the worker prices it (customer never sets money)
  currency         char(3)     NOT NULL DEFAULT 'KRW',
  idempotency_key  text        NOT NULL,
  workflow_id      text        UNIQUE,  -- Temporal saga
  hold_expires_at  timestamptz,
  version          bigint      NOT NULL DEFAULT 0,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (customer_user_id, idempotency_key),
  CHECK (status IN ('PENDING','FAILED','CANCELLED') OR total_amount IS NOT NULL)
);
CREATE INDEX booking_customer ON app.booking (customer_user_id, created_at DESC);
CREATE TRIGGER booking_touch BEFORE UPDATE ON app.booking FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

-- Booker contact. Kept 5 years (전자상거래법: 계약·결제 기록) even after withdrawal, then purged.
CREATE TABLE app.booking_contact (
  booking_id   uuid        PRIMARY KEY REFERENCES app.booking (id),
  name_enc     bytea,
  name_masked  text,
  email_enc    bytea,
  email_masked text,
  phone_enc    bytea,
  phone_masked text,
  retain_until date        NOT NULL DEFAULT (current_date + interval '5 years')::date,  -- set by the DB, never the customer
  purged_at    timestamptz,
  CHECK (purged_at IS NULL OR (name_enc IS NULL AND email_enc IS NULL AND phone_enc IS NULL))
);
CREATE INDEX booking_contact_retention ON app.booking_contact (retain_until) WHERE purged_at IS NULL;

CREATE TABLE app.booking_stay (
  id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id         uuid        REFERENCES app.booking (id),  -- NULL for stays sold by an external channel
  booking_no         text        NOT NULL,                    -- shown to the front desk
  tenant_id          uuid        NOT NULL,
  property_id        uuid        NOT NULL,
  room_type_id       uuid        NOT NULL,
  rate_plan_id       uuid        NOT NULL,
  channel_id         smallint    NOT NULL REFERENCES app.channel (id),
  check_in           date        NOT NULL,
  check_out          date        NOT NULL,
  quantity           int         NOT NULL DEFAULT 1 CHECK (quantity > 0),
  adults             smallint    NOT NULL CHECK (adults > 0),
  children           smallint    NOT NULL DEFAULT 0 CHECK (children >= 0),
  amount             bigint      CHECK (amount >= 0),  -- NULL until the worker prices it from daily_rate
  currency           char(3)     NOT NULL DEFAULT 'KRW',
  commission_rate_bp int         CHECK (commission_rate_bp BETWEEN 0 AND 10000), -- snapshot of tenant rate, set with amount
  status             text        NOT NULL DEFAULT 'PENDING' CHECK (status IN (
                       'PENDING','HELD','CONFIRMED','CHECKED_IN','CHECKED_OUT','CANCELLED','NO_SHOW')),
  cancel_fee         bigint      NOT NULL DEFAULT 0 CHECK (cancel_fee >= 0 AND cancel_fee <= amount),
  cancelled_at       timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  CHECK (check_out > check_in),
  CHECK ((booking_id IS NULL) = (channel_id <> 1)),  -- DIRECT (1) sales always belong to a platform booking
  CHECK (status IN ('PENDING','CANCELLED') OR (amount IS NOT NULL AND commission_rate_bp IS NOT NULL)),
  FOREIGN KEY (tenant_id, property_id)  REFERENCES app.property (tenant_id, id),
  FOREIGN KEY (tenant_id, room_type_id) REFERENCES app.room_type (tenant_id, id),
  FOREIGN KEY (tenant_id, rate_plan_id) REFERENCES app.rate_plan (tenant_id, id)
);
CREATE INDEX booking_stay_booking ON app.booking_stay (booking_id);
CREATE INDEX booking_stay_tenant_dates ON app.booking_stay (tenant_id, check_in);
CREATE TRIGGER booking_stay_touch BEFORE UPDATE ON app.booking_stay FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

-- Guest info shared with the partner (제3자 제공, consent: THIRD_PARTY_PARTNER).
CREATE TABLE app.booking_stay_guest (
  booking_stay_id     uuid  PRIMARY KEY,
  tenant_id           uuid  NOT NULL,
  name_enc            bytea,
  name_masked         text,
  phone_enc           bytea,
  phone_masked        text,
  special_request_enc bytea,  -- free text may contain health/PII: always encrypted
  -- shortcut: same 5 years as booking_contact until a guest-data retention period is decided.
  retain_until        date  NOT NULL DEFAULT (current_date + interval '5 years')::date,
  purged_at           timestamptz,
  FOREIGN KEY (tenant_id, booking_stay_id) REFERENCES app.booking_stay (tenant_id, id),
  CHECK (purged_at IS NULL OR (name_enc IS NULL AND phone_enc IS NULL AND special_request_enc IS NULL))
);
CREATE INDEX booking_stay_guest_retention ON app.booking_stay_guest (retain_until) WHERE purged_at IS NULL;

-- Deferred FKs from V2/V3.
ALTER TABLE app.inventory_hold
  ADD CONSTRAINT inventory_hold_stay_fk FOREIGN KEY (tenant_id, booking_stay_id) REFERENCES app.booking_stay (tenant_id, id);
ALTER TABLE app.room_assignment
  ADD CONSTRAINT room_assignment_stay_fk FOREIGN KEY (tenant_id, booking_stay_id) REFERENCES app.booking_stay (tenant_id, id);
ALTER TABLE app.external_reservation
  ADD CONSTRAINT external_reservation_stay_fk FOREIGN KEY (tenant_id, booking_stay_id) REFERENCES app.booking_stay (tenant_id, id);

-- Status transitions (who, when, why). tenant_id set for stay-level rows so partners can read them.
CREATE TABLE app.booking_status_history (
  id              bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking_id      uuid        REFERENCES app.booking (id),
  booking_stay_id uuid        REFERENCES app.booking_stay (id),
  tenant_id       uuid,
  from_status     text,
  to_status       text        NOT NULL,
  actor_type      text        NOT NULL CHECK (actor_type IN ('CUSTOMER','PARTNER','PLATFORM','SYSTEM','CHANNEL')),
  actor_user_id   uuid,
  reason          text,
  occurred_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (booking_id IS NOT NULL OR booking_stay_id IS NOT NULL),
  CHECK ((booking_stay_id IS NULL) = (tenant_id IS NULL))
);
CREATE INDEX booking_status_history_booking ON app.booking_status_history (booking_id);
CREATE INDEX booking_status_history_stay ON app.booking_status_history (booking_stay_id);
CREATE TRIGGER booking_status_history_append_only BEFORE UPDATE OR DELETE ON app.booking_status_history
  FOR EACH ROW EXECUTE FUNCTION app.forbid_mutation();

-- Flights (Duffel). booking_reference (PNR) + surname lets anyone manage the trip at the airline: encrypted.
CREATE TABLE app.flight_order (
  id                       uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id               uuid          NOT NULL REFERENCES app.booking (id),
  provider                 text          NOT NULL DEFAULT 'DUFFEL' CHECK (provider IN ('DUFFEL')),
  provider_offer_id        text          NOT NULL,
  provider_order_id        text          UNIQUE,
  booking_reference_enc    bytea,
  booking_reference_masked text,
  status                   text          NOT NULL DEFAULT 'PENDING' CHECK (status IN (
                             'PENDING','HELD','TICKETED','CANCELLED','FAILED')),
  total_amount             bigint        NOT NULL CHECK (total_amount >= 0),
  currency                 char(3)       NOT NULL,
  krw_amount               bigint        NOT NULL CHECK (krw_amount >= 0),
  fx_rate                  numeric(18,8) NOT NULL CHECK (fx_rate > 0),
  ticketing_deadline       timestamptz,
  created_at               timestamptz   NOT NULL DEFAULT now(),
  updated_at               timestamptz   NOT NULL DEFAULT now()
);
CREATE INDEX flight_order_booking ON app.flight_order (booking_id);
CREATE TRIGGER flight_order_touch BEFORE UPDATE ON app.flight_order FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TABLE app.flight_segment (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  flight_order_id   uuid        NOT NULL REFERENCES app.flight_order (id),
  segment_no        smallint    NOT NULL CHECK (segment_no > 0),
  marketing_carrier char(2)     NOT NULL,
  flight_number     varchar(5)  NOT NULL,
  origin            char(3)     NOT NULL,
  destination       char(3)     NOT NULL,
  departs_at        timestamptz NOT NULL,
  arrives_at        timestamptz NOT NULL,
  cabin_class       text        NOT NULL CHECK (cabin_class IN ('ECONOMY','PREMIUM_ECONOMY','BUSINESS','FIRST')),
  UNIQUE (flight_order_id, segment_no),
  CHECK (arrives_at > departs_at),
  CHECK (origin <> destination)
);

-- Passport number is 고유식별정보: separate PASSPORT key, processed only with explicit consent
-- (consent_type PASSPORT_UNIQUE_ID), decrypted only by the worker at ticketing, purged after the trip.
CREATE TABLE app.flight_passenger (
  id                       uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id               uuid        NOT NULL REFERENCES app.booking (id),
  flight_order_id          uuid        REFERENCES app.flight_order (id),  -- set by the worker after ordering
  passenger_type           text        NOT NULL CHECK (passenger_type IN ('ADT','CHD','INF')),
  given_name_enc           bytea,
  family_name_enc          bytea,
  name_masked              text,
  birth_date_enc           bytea,
  gender                   char(1)     CHECK (gender IN ('M','F')),  -- airline API requirement
  nationality              char(2),
  passport_no_enc          bytea,      -- PASSPORT key
  passport_no_masked       text,       -- last 3 characters only
  passport_expiry_enc      bytea,
  passport_issuing_country char(2),
  purge_after              date        NOT NULL,   -- last segment date + 30 days
  purged_at                timestamptz,
  created_at               timestamptz NOT NULL DEFAULT now(),
  updated_at               timestamptz NOT NULL DEFAULT now(),
  CHECK (purged_at IS NULL OR (
         given_name_enc IS NULL AND family_name_enc IS NULL AND birth_date_enc IS NULL
     AND passport_no_enc IS NULL AND passport_no_masked IS NULL AND passport_expiry_enc IS NULL))
);
CREATE INDEX flight_passenger_booking ON app.flight_passenger (booking_id);
CREATE INDEX flight_passenger_purge ON app.flight_passenger (purge_after) WHERE purged_at IS NULL;
CREATE TRIGGER flight_passenger_touch BEFORE UPDATE ON app.flight_passenger FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

-- Hotels bought from a wholesaler (Hotelbeds APItude) and resold; no partner tenant involved.
CREATE TABLE app.supplier_stay_order (
  id                    uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id            uuid          NOT NULL REFERENCES app.booking (id),
  provider              text          NOT NULL DEFAULT 'HOTELBEDS' CHECK (provider IN ('HOTELBEDS')),
  provider_rate_key     text          NOT NULL,
  provider_booking_ref  text          UNIQUE,
  hotel_code            text          NOT NULL,
  hotel_name            text          NOT NULL,
  room_name             text          NOT NULL,
  check_in              date          NOT NULL,
  check_out             date          NOT NULL,
  rooms                 smallint      NOT NULL DEFAULT 1 CHECK (rooms > 0),
  holder_name_enc       bytea,
  holder_name_masked    text,
  status                text          NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','CONFIRMED','CANCELLED','FAILED')),
  total_amount          bigint        NOT NULL CHECK (total_amount >= 0),
  currency              char(3)       NOT NULL,
  krw_amount            bigint        NOT NULL CHECK (krw_amount >= 0),
  fx_rate               numeric(18,8) NOT NULL CHECK (fx_rate > 0),
  cancellation_deadline timestamptz,
  created_at            timestamptz   NOT NULL DEFAULT now(),
  updated_at            timestamptz   NOT NULL DEFAULT now(),
  CHECK (check_out > check_in)
);
CREATE INDEX supplier_stay_order_booking ON app.supplier_stay_order (booking_id);
CREATE TRIGGER supplier_stay_order_touch BEFORE UPDATE ON app.supplier_stay_order FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

-- API idempotency (Idempotency-Key header). Stores only a request hash and the resulting id, never bodies.
CREATE TABLE app.idempotency_record (
  scope           text        NOT NULL,   -- e.g. 'customer:<user id>:POST /bookings'
  idempotency_key text        NOT NULL,
  request_sha256  bytea       NOT NULL,   -- same key + different body -> 422
  resource_id     uuid,
  response_status smallint,
  created_at      timestamptz NOT NULL DEFAULT now(),
  expires_at      timestamptz NOT NULL,
  PRIMARY KEY (scope, idempotency_key)
);
CREATE INDEX idempotency_record_expiry ON app.idempotency_record (expires_at);
