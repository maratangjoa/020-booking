-- Run once as a superuser/DBA before Flyway. Passwords are set out-of-band from the
-- secrets manager (ALTER ROLE ... PASSWORD), never committed here.
-- Least privilege: every app role is NOBYPASSRLS and owns nothing.

CREATE ROLE o2o_migrator     LOGIN NOBYPASSRLS;  -- schema owner, runs Flyway + partition maintenance
CREATE ROLE o2o_customer_api LOGIN NOBYPASSRLS;  -- customer web/app API
CREATE ROLE o2o_partner_api  LOGIN NOBYPASSRLS;  -- partner extranet (mini PMS), tenant-isolated by RLS
CREATE ROLE o2o_admin_api    LOGIN NOBYPASSRLS;  -- platform back office (every PII read is logged by the app)
CREATE ROLE o2o_worker       LOGIN NOBYPASSRLS;  -- Temporal activities, outbox relay, channel sync, settlement, purge jobs
CREATE ROLE o2o_auditor      LOGIN NOBYPASSRLS;  -- security officer: read-only on audit schema

CREATE DATABASE o2o OWNER o2o_migrator;

\connect o2o

REVOKE ALL ON DATABASE o2o FROM PUBLIC;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT CONNECT ON DATABASE o2o
  TO o2o_customer_api, o2o_partner_api, o2o_admin_api, o2o_worker, o2o_auditor;

-- GiST exclusion constraint for "one room, one guest per night".
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Statement timeouts cap runaway queries per role.
ALTER ROLE o2o_customer_api SET statement_timeout = '5s';
ALTER ROLE o2o_partner_api  SET statement_timeout = '10s';
ALTER ROLE o2o_admin_api    SET statement_timeout = '30s';
