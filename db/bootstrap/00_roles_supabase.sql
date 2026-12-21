-- Supabase version of 00_roles.sql (applied to project o2o-booking as migration v0_roles_supabase).
-- Supabase gives one database and runs migrations as postgres, so: no CREATE DATABASE, no o2o_migrator,
-- and app roles are NOLOGIN until a backend connects (then: ALTER ROLE ... LOGIN PASSWORD from a secret store).
CREATE ROLE o2o_customer_api NOLOGIN NOBYPASSRLS;
CREATE ROLE o2o_partner_api  NOLOGIN NOBYPASSRLS;
CREATE ROLE o2o_admin_api    NOLOGIN NOBYPASSRLS;
CREATE ROLE o2o_worker       NOLOGIN NOBYPASSRLS;
CREATE ROLE o2o_auditor      NOLOGIN NOBYPASSRLS;
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA extensions;
ALTER ROLE o2o_customer_api SET statement_timeout = '5s';
ALTER ROLE o2o_partner_api  SET statement_timeout = '10s';
ALTER ROLE o2o_admin_api    SET statement_timeout = '30s';
