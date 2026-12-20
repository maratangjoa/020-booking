-- V2: property catalog, rates, sales channels, inventory (ARI) and mini-PMS room assignment.
-- Child tables carry tenant_id and reference parents by (tenant_id, id), so a row can never
-- point at another tenant's property even if the app passes a wrong id.

CREATE TABLE app.property (
  id             uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      uuid         NOT NULL REFERENCES app.tenant (id),
  name           text         NOT NULL,
  property_type  text         NOT NULL CHECK (property_type IN ('HOTEL','RESORT','PENSION','MOTEL','GUESTHOUSE')),
  address        text         NOT NULL,
  latitude       numeric(9,6) CHECK (latitude  BETWEEN -90  AND 90),
  longitude      numeric(9,6) CHECK (longitude BETWEEN -180 AND 180),
  timezone       text         NOT NULL DEFAULT 'Asia/Seoul',
  check_in_time  time         NOT NULL DEFAULT '15:00',
  check_out_time time         NOT NULL DEFAULT '11:00',
  status         text         NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','LISTED','UNLISTED')),
  created_at     timestamptz  NOT NULL DEFAULT now(),
  updated_at     timestamptz  NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id)
);
CREATE TRIGGER property_touch BEFORE UPDATE ON app.property FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TABLE app.room_type (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid        NOT NULL,
  property_id     uuid        NOT NULL,
  name            text        NOT NULL,
  base_occupancy  smallint    NOT NULL CHECK (base_occupancy > 0),
  max_occupancy   smallint    NOT NULL,
  active          boolean     NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  CHECK (max_occupancy >= base_occupancy),
  FOREIGN KEY (tenant_id, property_id) REFERENCES app.property (tenant_id, id)
);
CREATE INDEX room_type_property ON app.room_type (property_id);
CREATE TRIGGER room_type_touch BEFORE UPDATE ON app.room_type FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

-- Physical room (호실), mini PMS.
CREATE TABLE app.room (
  id                  uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           uuid        NOT NULL,
  property_id         uuid        NOT NULL,
  room_type_id        uuid        NOT NULL,
  room_number         text        NOT NULL,
  floor               smallint,
  housekeeping_status text        NOT NULL DEFAULT 'CLEAN'
                                  CHECK (housekeeping_status IN ('CLEAN','DIRTY','INSPECTING','OUT_OF_ORDER')),
  active              boolean     NOT NULL DEFAULT true,
  updated_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  UNIQUE (property_id, room_number),
  FOREIGN KEY (tenant_id, property_id)  REFERENCES app.property (tenant_id, id),
  FOREIGN KEY (tenant_id, room_type_id) REFERENCES app.room_type (tenant_id, id)
);
CREATE TRIGGER room_touch BEFORE UPDATE ON app.room FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

-- cancellation_policy example: [{"days_before":7,"fee_pct":0},{"days_before":1,"fee_pct":50},{"days_before":0,"fee_pct":100}]
CREATE TABLE app.rate_plan (
  id                  uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           uuid        NOT NULL,
  property_id         uuid        NOT NULL,
  name                text        NOT NULL,
  meal_plan           text        NOT NULL DEFAULT 'ROOM_ONLY' CHECK (meal_plan IN ('ROOM_ONLY','BREAKFAST','HALF_BOARD')),
  refundable          boolean     NOT NULL DEFAULT true,
  cancellation_policy jsonb       NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(cancellation_policy) = 'array'),
  active              boolean     NOT NULL DEFAULT true,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, property_id) REFERENCES app.property (tenant_id, id)
);
CREATE TRIGGER rate_plan_touch BEFORE UPDATE ON app.rate_plan FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

-- Rate calendar: price per room type x rate plan x night.
CREATE TABLE app.daily_rate (
  tenant_id    uuid        NOT NULL,
  room_type_id uuid        NOT NULL,
  rate_plan_id uuid        NOT NULL,
  stay_date    date        NOT NULL,
  price        bigint      NOT NULL CHECK (price >= 0),
  currency     char(3)     NOT NULL DEFAULT 'KRW',
  min_stay     smallint    NOT NULL DEFAULT 1 CHECK (min_stay > 0),
  closed       boolean     NOT NULL DEFAULT false,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_type_id, rate_plan_id, stay_date),
  FOREIGN KEY (tenant_id, room_type_id) REFERENCES app.room_type (tenant_id, id),
  FOREIGN KEY (tenant_id, rate_plan_id) REFERENCES app.rate_plan (tenant_id, id)
);
CREATE TRIGGER daily_rate_touch BEFORE UPDATE ON app.daily_rate FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

-- Sales channels our partners' inventory is distributed to (global reference data).
-- Wholesale suppliers we buy from (Hotelbeds) are not channels: see app.supplier_stay_order.
CREATE TABLE app.channel (
  id       smallint PRIMARY KEY,
  code     text     NOT NULL UNIQUE,
  name     text     NOT NULL,
  protocol text     NOT NULL CHECK (protocol IN ('INTERNAL','REST_JSON','OTA_XML')),
  active   boolean  NOT NULL DEFAULT true
);
INSERT INTO app.channel (id, code, name, protocol) VALUES
  (1, 'DIRECT',       'Own booking engine',        'INTERNAL'),
  (2, 'MOCK_YANOLJA', 'Simulated domestic OTA',    'OTA_XML'),
  (3, 'MOCK_AIRBNB',  'Simulated rental platform', 'REST_JSON'),
  (4, 'MOCK_TRIPCOM', 'Simulated global OTA',      'OTA_XML');

-- Inventory: one row = one room type for one night.
-- The CHECK makes overbooking impossible at the database level, whatever the app does.
-- Hold: UPDATE ... SET held = held + :q WHERE room_type_id = :rt AND stay_date >= :in AND stay_date < :out
--       AND total_rooms - sold - held - out_of_order >= :q AND NOT stop_sell   -> rows updated must equal nights.
CREATE TABLE app.room_inventory (
  tenant_id    uuid        NOT NULL,
  room_type_id uuid        NOT NULL,
  stay_date    date        NOT NULL,
  total_rooms  int         NOT NULL CHECK (total_rooms >= 0),
  sold         int         NOT NULL DEFAULT 0 CHECK (sold >= 0),
  held         int         NOT NULL DEFAULT 0 CHECK (held >= 0),
  out_of_order int         NOT NULL DEFAULT 0 CHECK (out_of_order >= 0),
  stop_sell    boolean     NOT NULL DEFAULT false,
  version      bigint      NOT NULL DEFAULT 0,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_type_id, stay_date),
  FOREIGN KEY (tenant_id, room_type_id) REFERENCES app.room_type (tenant_id, id),
  CONSTRAINT room_inventory_no_overbooking CHECK (sold + held + out_of_order <= total_rooms)
);
CREATE INDEX room_inventory_tenant_date ON app.room_inventory (tenant_id, stay_date);
CREATE TRIGGER room_inventory_touch BEFORE UPDATE ON app.room_inventory FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

-- Per-channel allotment for ALLOCATED connections (POOLED channels sell straight from room_inventory).
-- Sum of allotted per night <= total_rooms is enforced in the same transaction under
-- SELECT ... FOR UPDATE on the room_inventory row.
CREATE TABLE app.channel_allocation (
  tenant_id    uuid        NOT NULL,
  room_type_id uuid        NOT NULL,
  stay_date    date        NOT NULL,
  channel_id   smallint    NOT NULL REFERENCES app.channel (id),
  allotted     int         NOT NULL CHECK (allotted >= 0),
  sold         int         NOT NULL DEFAULT 0 CHECK (sold >= 0),
  held         int         NOT NULL DEFAULT 0 CHECK (held >= 0),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_type_id, stay_date, channel_id),
  FOREIGN KEY (room_type_id, stay_date) REFERENCES app.room_inventory (room_type_id, stay_date),
  FOREIGN KEY (tenant_id, room_type_id) REFERENCES app.room_type (tenant_id, id),
  CONSTRAINT channel_allocation_within_allotment CHECK (sold + held <= allotted)
);
CREATE TRIGGER channel_allocation_touch BEFORE UPDATE ON app.channel_allocation FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

-- Temporary hold while the customer pays; expired holds are released by a worker job.
-- booking_stay_id FK is added in V4.
CREATE TABLE app.inventory_hold (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid        NOT NULL,
  room_type_id    uuid        NOT NULL,
  channel_id      smallint    REFERENCES app.channel (id),  -- NULL = pooled
  check_in        date        NOT NULL,
  check_out       date        NOT NULL,
  quantity        int         NOT NULL CHECK (quantity > 0),
  booking_stay_id uuid,
  status          text        NOT NULL DEFAULT 'HELD' CHECK (status IN ('HELD','CONFIRMED','RELEASED','EXPIRED')),
  expires_at      timestamptz NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (check_out > check_in),
  FOREIGN KEY (tenant_id, room_type_id) REFERENCES app.room_type (tenant_id, id)
);
CREATE INDEX inventory_hold_expiry ON app.inventory_hold (expires_at) WHERE status = 'HELD';
CREATE TRIGGER inventory_hold_touch BEFORE UPDATE ON app.inventory_hold FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

-- Inventory ledger: every change to sold/held/total/allotment, append-only.
-- Replaying it reproduces room_inventory, which is how sync drift is detected.
CREATE TABLE app.inventory_movement (
  id            bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id     uuid        NOT NULL,
  room_type_id  uuid        NOT NULL,
  stay_date     date        NOT NULL,
  channel_id    smallint    REFERENCES app.channel (id),
  movement_type text        NOT NULL CHECK (movement_type IN (
                  'HOLD','RELEASE','CONFIRM','CANCEL','ALLOT_MOVE_OUT','ALLOT_MOVE_IN',
                  'ADJUST_TOTAL','OUT_OF_ORDER','STOP_SELL')),
  delta_sold    int         NOT NULL DEFAULT 0,
  delta_held    int         NOT NULL DEFAULT 0,
  delta_total   int         NOT NULL DEFAULT 0,
  delta_allot   int         NOT NULL DEFAULT 0,
  ref_type      text,
  ref_id        uuid,
  actor_user_id uuid,
  reason        text,
  occurred_at   timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, room_type_id) REFERENCES app.room_type (tenant_id, id)
);
CREATE INDEX inventory_movement_lookup ON app.inventory_movement (room_type_id, stay_date);
CREATE TRIGGER inventory_movement_append_only BEFORE UPDATE OR DELETE ON app.inventory_movement
  FOR EACH ROW EXECUTE FUNCTION app.forbid_mutation();

-- Room assignment (mini PMS). A room move closes the old row (MOVED) and links the new one.
-- The exclusion constraint makes double-assigning a room for overlapping nights impossible.
CREATE TABLE app.room_assignment (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid        NOT NULL,
  room_id         uuid        NOT NULL,
  booking_stay_id uuid        NOT NULL,                 -- FK added in V4
  stay            daterange   NOT NULL CHECK (NOT isempty(stay) AND lower_inc(stay) AND NOT upper_inc(stay)),
  status          text        NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','MOVED','CANCELLED')),
  moved_from_id   uuid        REFERENCES app.room_assignment (id),
  move_reason     text,
  assigned_by     uuid        REFERENCES app.app_user (id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, room_id) REFERENCES app.room (tenant_id, id),
  CONSTRAINT room_assignment_no_overlap EXCLUDE USING gist (room_id WITH =, stay WITH &&) WHERE (status = 'ACTIVE')
);
CREATE INDEX room_assignment_stay ON app.room_assignment (booking_stay_id);
CREATE TRIGGER room_assignment_touch BEFORE UPDATE ON app.room_assignment FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
