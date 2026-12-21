-- V8: row-level security and least-privilege grants.
--
-- Request flow: the app opens a transaction on the pool of its role, then
--   SET LOCAL app.user_id = '<uuid from verified JWT>'; SET LOCAL app.tenant_id = '<uuid or empty>';
-- Context comes only from the verified token, never from request parameters.
-- No policy for a role on an RLS table = no rows for that role (deny by default).
-- FORCE RLS also binds the table owner. Reference tables (crypto_key, channel, ledger_account)
-- and outbox_event (insert-only for the APIs) are protected by grants only.

-- 1. RLS on every business table.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'tenant','app_user','user_role',
    'property','room_type','room','rate_plan','daily_rate','room_inventory','channel_allocation',
    'inventory_hold','inventory_movement','room_assignment',
    'channel_connection','channel_room_mapping','channel_sync_job','channel_message_log','external_reservation',
    'booking','booking_contact','booking_stay','booking_stay_guest','booking_status_history',
    'flight_order','flight_segment','flight_passenger','supplier_stay_order',
    'payment','payment_transaction','pg_webhook_event',
    'journal_entry','journal_line','partner_payout_account','settlement','settlement_item','payout',
    'pg_settlement_record','reconciliation_result','tax_invoice',
    'email_message','consent_record','privacy_request'] LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE app.%I FORCE ROW LEVEL SECURITY', t);
    -- Platform back office and background worker see all rows; the app logs every PII read.
    EXECUTE format('CREATE POLICY platform_all ON app.%I TO o2o_admin_api, o2o_worker USING (true) WITH CHECK (true)', t);
  END LOOP;
END $$;

-- 2. Partner isolation: tenant_id must equal the caller's tenant, for reads and writes.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'property','room_type','room','rate_plan','daily_rate','room_inventory','channel_allocation',
    'inventory_hold','inventory_movement','room_assignment',
    'channel_connection','channel_room_mapping','channel_sync_job','channel_message_log','external_reservation',
    'booking_stay','booking_stay_guest','booking_status_history',
    'partner_payout_account','settlement','settlement_item','payout','tax_invoice',
    'app_user','user_role'] LOOP
    EXECUTE format(
      'CREATE POLICY partner_isolation ON app.%I TO o2o_partner_api
         USING (tenant_id = app.ctx_tenant()) WITH CHECK (tenant_id = app.ctx_tenant())', t);
  END LOOP;
END $$;
CREATE POLICY partner_own_tenant ON app.tenant FOR SELECT TO o2o_partner_api USING (id = app.ctx_tenant());
-- Partners may only move a confirmed stay through front-desk states; holds, confirmation,
-- cancellations and refunds go through the saga. RLS cannot see OLD, so the exact pairs are a trigger.
CREATE POLICY partner_stay_frontdesk_only ON app.booking_stay AS RESTRICTIVE FOR UPDATE TO o2o_partner_api
  USING (status IN ('CONFIRMED','CHECKED_IN'))
  WITH CHECK (status IN ('CONFIRMED','CHECKED_IN','CHECKED_OUT','NO_SHOW'));
CREATE FUNCTION app.check_partner_stay_transition() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog
AS $$ BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
  IF (OLD.status, NEW.status) NOT IN (
       ('CONFIRMED','CHECKED_IN'), ('CONFIRMED','NO_SHOW'), ('CHECKED_IN','CHECKED_OUT')) THEN
    RAISE EXCEPTION 'partner may not move a stay from % to %', OLD.status, NEW.status
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- No early check-in/out or no-show: settlement keys off these states. Dates are Korean days.
  IF (now() AT TIME ZONE 'Asia/Seoul')::date < OLD.check_in THEN
    RAISE EXCEPTION 'stay % cannot be % before its check-in date', OLD.id, NEW.status
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER booking_stay_partner_transition BEFORE UPDATE OF status ON app.booking_stay
  FOR EACH ROW WHEN (current_user = 'o2o_partner_api') EXECUTE FUNCTION app.check_partner_stay_transition();

-- A partner may register a payout account but never activate or edit one: it starts INACTIVE and
-- unverified, and the worker activates it after 1원 인증 + owner approval (column grants below).
CREATE POLICY partner_payout_register_only ON app.partner_payout_account AS RESTRICTIVE FOR INSERT
  TO o2o_partner_api WITH CHECK (status = 'INACTIVE' AND verified_at IS NULL);

-- 3. Customer: public catalog + own data only.
CREATE POLICY customer_catalog ON app.property FOR SELECT TO o2o_customer_api USING (status = 'LISTED');
CREATE POLICY customer_catalog ON app.room_type FOR SELECT TO o2o_customer_api
  USING (active AND EXISTS (SELECT 1 FROM app.property p WHERE p.id = property_id));
CREATE POLICY customer_catalog ON app.rate_plan FOR SELECT TO o2o_customer_api
  USING (active AND EXISTS (SELECT 1 FROM app.property p WHERE p.id = property_id));
CREATE POLICY customer_catalog ON app.daily_rate FOR SELECT TO o2o_customer_api
  USING (EXISTS (SELECT 1 FROM app.room_type r WHERE r.id = room_type_id));
CREATE POLICY customer_catalog ON app.room_inventory FOR SELECT TO o2o_customer_api
  USING (EXISTS (SELECT 1 FROM app.room_type r WHERE r.id = room_type_id));

CREATE POLICY customer_self ON app.app_user TO o2o_customer_api
  USING (id = app.ctx_user()) WITH CHECK (id = app.ctx_user() AND user_type = 'CUSTOMER');

CREATE POLICY customer_own_read ON app.booking FOR SELECT TO o2o_customer_api
  USING (customer_user_id = app.ctx_user());
-- Money is never set by the customer: amounts stay NULL until the worker re-prices from daily_rate.
CREATE POLICY customer_own_create ON app.booking FOR INSERT TO o2o_customer_api
  WITH CHECK (customer_user_id = app.ctx_user() AND status = 'PENDING' AND total_amount IS NULL);

-- Child rows of the customer's own booking; inserts only while the booking is still PENDING.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['booking_contact','flight_passenger','booking_stay'] LOOP
    EXECUTE format(
      'CREATE POLICY customer_own_read ON app.%I FOR SELECT TO o2o_customer_api
         USING (EXISTS (SELECT 1 FROM app.booking b WHERE b.id = booking_id))', t);
    -- Ownership is stated explicitly instead of relying on RLS inside the subquery.
    EXECUTE format(
      'CREATE POLICY customer_own_create ON app.%I FOR INSERT TO o2o_customer_api
         WITH CHECK (EXISTS (SELECT 1 FROM app.booking b WHERE b.id = booking_id AND b.status = ''PENDING''
                             AND b.total_amount IS NULL AND b.customer_user_id = app.ctx_user()))', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['flight_order','supplier_stay_order','payment'] LOOP
    EXECUTE format(
      'CREATE POLICY customer_own_read ON app.%I FOR SELECT TO o2o_customer_api
         USING (EXISTS (SELECT 1 FROM app.booking b WHERE b.id = booking_id))', t);
  END LOOP;
END $$;
-- The front desk sees booking_no: it always comes from the parent booking, never from the caller.
CREATE FUNCTION app.copy_booking_no() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog
AS $$ BEGIN
  IF NEW.booking_id IS NOT NULL THEN
    SELECT b.booking_no INTO STRICT NEW.booking_no FROM app.booking b WHERE b.id = NEW.booking_id;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER booking_stay_booking_no BEFORE INSERT ON app.booking_stay
  FOR EACH ROW EXECUTE FUNCTION app.copy_booking_no();

-- Unpriced, direct, and only for a rate plan and room type of the same listed property.
CREATE POLICY customer_direct_only ON app.booking_stay AS RESTRICTIVE FOR INSERT TO o2o_customer_api
  WITH CHECK (status = 'PENDING' AND channel_id = 1 AND amount IS NULL AND commission_rate_bp IS NULL
    AND EXISTS (SELECT 1 FROM app.rate_plan r
                WHERE r.id = booking_stay.rate_plan_id AND r.property_id = booking_stay.property_id)
    AND EXISTS (SELECT 1 FROM app.room_type t
                WHERE t.id = booking_stay.room_type_id AND t.property_id = booking_stay.property_id));
-- Passport data must be purged soon after the trip: flights sell at most about a year ahead, + 30 days.
CREATE POLICY customer_passenger_purge_bound ON app.flight_passenger AS RESTRICTIVE FOR INSERT TO o2o_customer_api
  WITH CHECK (purge_after BETWEEN current_date AND current_date + 400);
CREATE POLICY customer_own_read ON app.booking_stay_guest FOR SELECT TO o2o_customer_api
  USING (EXISTS (SELECT 1 FROM app.booking_stay s WHERE s.id = booking_stay_id));
CREATE POLICY customer_own_create ON app.booking_stay_guest FOR INSERT TO o2o_customer_api
  WITH CHECK (EXISTS (SELECT 1 FROM app.booking_stay s JOIN app.booking b ON b.id = s.booking_id
                      WHERE s.id = booking_stay_id AND s.status = 'PENDING' AND b.total_amount IS NULL
                        AND b.customer_user_id = app.ctx_user()));
CREATE POLICY customer_own_read ON app.flight_segment FOR SELECT TO o2o_customer_api
  USING (EXISTS (SELECT 1 FROM app.flight_order f WHERE f.id = flight_order_id));
CREATE POLICY customer_self ON app.consent_record TO o2o_customer_api
  USING (user_id = app.ctx_user()) WITH CHECK (user_id = app.ctx_user());
CREATE POLICY customer_self ON app.privacy_request TO o2o_customer_api
  USING (user_id = app.ctx_user()) WITH CHECK (user_id = app.ctx_user() AND status = 'RECEIVED');

-- Idempotency keys: each API role sees only scopes of the calling user ('<actor>:<user id>:<op>').
ALTER TABLE app.idempotency_record ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.idempotency_record FORCE ROW LEVEL SECURITY;
CREATE POLICY worker_all ON app.idempotency_record TO o2o_worker USING (true) WITH CHECK (true);
DO $$
DECLARE r text[];
BEGIN
  FOREACH r SLICE 1 IN ARRAY ARRAY[['o2o_customer_api','customer'], ['o2o_partner_api','partner'],
                                   ['o2o_admin_api','admin']] LOOP
    EXECUTE format(
      'CREATE POLICY %I ON app.idempotency_record TO %I
         USING (starts_with(scope, %L || app.ctx_user() || '':''))
         WITH CHECK (starts_with(scope, %L || app.ctx_user() || '':''))', 'own_scope_' || r[2], r[1], r[2] || ':', r[2] || ':');
  END LOOP;
END $$;

-- Role grants: an admin may not grant or revoke for themselves, nor touch platform-privileged roles
-- (ADMIN, FINANCE, SECURITY); those go through an approved access request run by the worker.
CREATE POLICY admin_grant_limits ON app.user_role AS RESTRICTIVE FOR INSERT TO o2o_admin_api
  WITH CHECK (user_id <> app.ctx_user() AND granted_by = app.ctx_user()
              AND role IN ('CUSTOMER','PARTNER_OWNER','PARTNER_STAFF','PLATFORM_CS'));
CREATE POLICY admin_user_limits ON app.app_user AS RESTRICTIVE FOR UPDATE TO o2o_admin_api
  USING (id <> app.ctx_user() AND NOT EXISTS (
    SELECT 1 FROM app.user_role r
    WHERE r.user_id = app_user.id AND r.role IN ('PLATFORM_ADMIN','PLATFORM_FINANCE','PLATFORM_SECURITY')));
CREATE POLICY admin_revoke_limits ON app.user_role AS RESTRICTIVE FOR DELETE TO o2o_admin_api
  USING (user_id <> app.ctx_user() AND role IN ('CUSTOMER','PARTNER_OWNER','PARTNER_STAFF','PLATFORM_CS'));
-- Every grant/revoke is written to audit.access_grant_log by the database, not left to the app.
-- The caller sets SET LOCAL app.grant_reason = '<ticket / reason>' in the same transaction.
CREATE FUNCTION app.log_role_change() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog
AS $$
DECLARE
  actor  uuid := app.ctx_user();
  reason text := NULLIF(current_setting('app.grant_reason', true), '');
  r      record;
BEGIN
  IF actor IS NULL OR reason IS NULL THEN
    RAISE EXCEPTION 'role change needs app.user_id and app.grant_reason' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF TG_OP = 'DELETE' THEN r := OLD; ELSE r := NEW; END IF;
  INSERT INTO audit.access_grant_log (target_user_id, change_type, role, tenant_id, changed_by, reason)
  VALUES (r.user_id, CASE TG_OP WHEN 'DELETE' THEN 'REVOKE' ELSE 'GRANT' END, r.role, r.tenant_id, actor, reason);
  RETURN NULL;
END $$;
CREATE TRIGGER user_role_audit AFTER INSERT OR DELETE ON app.user_role
  FOR EACH ROW EXECUTE FUNCTION app.log_role_change();

-- 4. Grants. Schema usage first.
GRANT USAGE ON SCHEMA app   TO o2o_customer_api, o2o_partner_api, o2o_admin_api, o2o_worker;
GRANT USAGE ON SCHEMA audit TO o2o_customer_api, o2o_partner_api, o2o_admin_api, o2o_worker, o2o_auditor;
GRANT SELECT ON app.crypto_key, app.channel TO o2o_customer_api, o2o_partner_api, o2o_admin_api, o2o_worker;
GRANT SELECT ON app.ledger_account TO o2o_admin_api, o2o_worker;
-- APIs only enqueue; delivery state (status, attempts, published_at) belongs to the relay worker.
-- Consumers must re-read state from the DB and never act on the payload alone.
GRANT INSERT (aggregate_type, aggregate_id, event_type, payload) ON app.outbox_event
  TO o2o_customer_api, o2o_partner_api, o2o_admin_api;

-- Customer API
GRANT SELECT ON app.property, app.room_type, app.rate_plan, app.daily_rate, app.room_inventory,
                app.booking, app.booking_contact, app.booking_stay, app.booking_stay_guest,
                app.flight_order, app.flight_segment, app.flight_passenger, app.supplier_stay_order,
                app.payment, app.app_user, app.consent_record, app.privacy_request
  TO o2o_customer_api;
GRANT INSERT ON app.app_user, app.consent_record TO o2o_customer_api;
-- PII the customer types in; retention dates, purge markers, order links and handler fields are server-owned.
GRANT INSERT (booking_id, name_enc, name_masked, email_enc, email_masked, phone_enc, phone_masked)
  ON app.booking_contact TO o2o_customer_api;
GRANT INSERT (booking_stay_id, tenant_id, name_enc, name_masked, phone_enc, phone_masked, special_request_enc)
  ON app.booking_stay_guest TO o2o_customer_api;
GRANT INSERT (booking_id, passenger_type, given_name_enc, family_name_enc, name_masked, birth_date_enc, gender,
              nationality, passport_no_enc, passport_no_masked, passport_expiry_enc, passport_issuing_country,
              purge_after)
  ON app.flight_passenger TO o2o_customer_api;
GRANT INSERT (user_id, request_type) ON app.privacy_request TO o2o_customer_api;
-- No price, status or workflow columns: those keep their defaults (NULL / PENDING) until the worker acts.
GRANT INSERT (booking_no, customer_user_id, idempotency_key) ON app.booking TO o2o_customer_api;
GRANT INSERT (booking_id, tenant_id, property_id, room_type_id, rate_plan_id, channel_id,
              check_in, check_out, quantity, adults, children) ON app.booking_stay TO o2o_customer_api;
GRANT UPDATE (email_enc, email_bidx, email_masked, phone_enc, phone_bidx, phone_masked,
              name_enc, name_masked, birth_date_enc, last_login_at) ON app.app_user TO o2o_customer_api;
GRANT SELECT, INSERT ON app.idempotency_record TO o2o_customer_api, o2o_partner_api, o2o_admin_api, o2o_worker;
GRANT UPDATE (resource_id, response_status) ON app.idempotency_record
  TO o2o_customer_api, o2o_partner_api, o2o_admin_api, o2o_worker;

-- Partner API (mini PMS / extranet)
GRANT SELECT, INSERT, UPDATE ON app.property, app.room_type, app.room, app.rate_plan, app.daily_rate,
                               app.room_assignment, app.channel_room_mapping
  TO o2o_partner_api;
-- Connections (secret_ref = vault path, external_property_id claim) are set up by the platform; a partner
-- choosing secret_ref could make the worker read another tenant's credentials.
GRANT SELECT ON app.channel_connection TO o2o_partner_api;
GRANT UPDATE (inventory_mode, status) ON app.channel_connection TO o2o_partner_api;
GRANT SELECT ON app.partner_payout_account TO o2o_partner_api;
GRANT INSERT (tenant_id, bank_code, account_no_enc, account_no_masked, holder_name_enc, holder_name_masked)
  ON app.partner_payout_account TO o2o_partner_api;
GRANT SELECT, INSERT ON app.inventory_movement, app.channel_sync_job, app.booking_status_history
  TO o2o_partner_api;
-- sold/held are moved only by the booking saga (worker); partners manage capacity only.
GRANT SELECT ON app.room_inventory, app.channel_allocation TO o2o_partner_api;
GRANT INSERT (tenant_id, room_type_id, stay_date, total_rooms, out_of_order, stop_sell)
  ON app.room_inventory TO o2o_partner_api;
GRANT UPDATE (total_rooms, out_of_order, stop_sell, version) ON app.room_inventory TO o2o_partner_api;
GRANT INSERT (tenant_id, room_type_id, stay_date, channel_id, allotted) ON app.channel_allocation TO o2o_partner_api;
GRANT UPDATE (allotted) ON app.channel_allocation TO o2o_partner_api;
GRANT SELECT ON app.inventory_hold, app.channel_message_log, app.external_reservation,
                app.booking_stay, app.booking_stay_guest,
                app.settlement, app.settlement_item, app.payout, app.tax_invoice,
                app.tenant, app.app_user, app.user_role
  TO o2o_partner_api;
GRANT UPDATE (status) ON app.booking_stay TO o2o_partner_api;

-- Admin API: reads everything; writes limited to back-office operations. Money movement,
-- payment state and keys are never written by humans directly (worker / migrator only).
GRANT SELECT ON ALL TABLES IN SCHEMA app TO o2o_admin_api;
-- app_user: only lock/unlock, and never on oneself or on a platform-privileged account. Identity columns
-- (idp_subject, user_type, tenant_id) bind a login to a user id; changing them would bypass user_role limits.
GRANT UPDATE (status) ON app.app_user TO o2o_admin_api;
GRANT INSERT, UPDATE ON app.tenant, app.property, app.room_type, app.room, app.rate_plan,
                       app.channel_connection, app.channel_room_mapping,
                       app.reconciliation_result, app.tax_invoice, app.privacy_request
  TO o2o_admin_api;
-- Finance confirms or disputes a statement the worker computed; amounts and payouts stay worker-only.
GRANT UPDATE (status, confirmed_by, confirmed_at) ON app.settlement TO o2o_admin_api;
GRANT INSERT, DELETE ON app.user_role TO o2o_admin_api;  -- narrowed by admin_grant_limits / admin_revoke_limits
-- No journal writes: manual ADJUSTMENT entries are requested in the back office and posted by the
-- worker after a second approver (four-eyes), so the ledger only has system-written entries.
GRANT INSERT ON app.booking_status_history, app.consent_record, app.channel_sync_job
  TO o2o_admin_api;

-- Worker: system processes (saga activities, sync, settlement, purge).
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA app TO o2o_worker;
REVOKE INSERT, UPDATE ON app.crypto_key, app.channel, app.ledger_account FROM o2o_worker;
GRANT DELETE ON app.idempotency_record, app.outbox_event TO o2o_worker;
GRANT DELETE ON app.user_role TO o2o_worker;  -- approved revocations of platform-privileged roles

-- Append-only tables: no UPDATE/DELETE for anyone (the trigger also blocks the owner).
REVOKE UPDATE, DELETE ON app.inventory_movement, app.booking_status_history, app.payment_transaction,
                          app.journal_entry, app.journal_line, app.channel_message_log, app.consent_record
  FROM o2o_customer_api, o2o_partner_api, o2o_admin_api, o2o_worker;

-- 5. Audit schema: column-level INSERT (no id / occurred_at / row_hash), no read for app roles.
GRANT USAGE ON SEQUENCE audit.audit_log_id_seq, audit.pii_access_log_id_seq,
                        audit.auth_event_log_id_seq, audit.access_grant_log_id_seq
  TO o2o_customer_api, o2o_partner_api, o2o_admin_api, o2o_worker;
GRANT INSERT (actor_user_id, actor_type, actor_tenant_id, action, target_type, target_id, target_tenant_id,
              outcome, changes, client_ip, user_agent, request_id)
  ON audit.audit_log TO o2o_customer_api, o2o_partner_api, o2o_admin_api, o2o_worker;
GRANT INSERT (accessor_user_id, accessor_role, accessor_tenant_id, client_ip, subject_type, subject_ref,
              fields, task, record_count, reason, request_id)
  ON audit.pii_access_log TO o2o_partner_api, o2o_admin_api, o2o_worker;
GRANT INSERT (user_id, idp_subject, username_bidx, event_type, client_ip, user_agent, failure_reason, request_id)
  ON audit.auth_event_log TO o2o_worker;
GRANT INSERT (target_user_id, change_type, role, tenant_id, changed_by, reason, client_ip)
  ON audit.access_grant_log TO o2o_admin_api, o2o_worker;
-- Sealer reads logs and appends seals; auditor reads everything in audit.
GRANT SELECT ON audit.audit_log, audit.pii_access_log, audit.auth_event_log, audit.access_grant_log
  TO o2o_worker;
GRANT SELECT, INSERT ON audit.audit_seal TO o2o_worker;
GRANT SELECT ON ALL TABLES IN SCHEMA audit TO o2o_auditor;
