-- Test-only: builds the same roles and database as a real install, from the private db/bootstrap folder.
\i /bootstrap/00_roles.sql
-- 01 and 02 act on the current database, so switch to the one 00 created.
\connect o2o
\i /bootstrap/01_app_login.sql
\i /bootstrap/02_flyway_schema.sql
\i /bootstrap/03_auth_role.sql
\i /bootstrap/04_catalog_role.sql
\i /bootstrap/05_worker_member.sql
-- Flyway runs as the real owner (as in production), not the container superuser.
ALTER SCHEMA flyway OWNER TO o2o_migrator;
ALTER ROLE o2o_app PASSWORD 'test';
ALTER ROLE o2o_migrator PASSWORD 'test';
