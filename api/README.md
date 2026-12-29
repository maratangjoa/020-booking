# api

Spring Boot 4.2 + Kotlin, Java 21. The database layer is PostgreSQL with forced row-level security.

## DB access model

- The app logs in as `o2o_app`. It owns nothing, cannot bypass RLS, and has no table rights of its own.
- Every query runs inside `ActorTransactions.run(Actor(...)) { }`. That call switches to the API role
  (customer / partner / admin) and sets `app.user_id`, `app.tenant_id` and a statement timeout, all
  transaction-local. Outside `run`, a query fails with `permission denied`.
- Flyway runs as the schema owner and keeps its history in schema `flyway`. The owner bypasses RLS, so a
  deployment migrates in a one-off run and starts the service with `FLYWAY_ENABLED=false` and no owner password.

## Run

Migrations and bootstrap SQL live in the private `db/` folder, which is not in git.
Set `O2O_DB_DIR` if it is not at `../db`.

One-time bootstrap, as the owner, in order: `db/bootstrap/00_roles.sql`, `01_app_login.sql`,
`02_flyway_schema.sql`, `03_auth_role.sql`. Then set a password for `o2o_app`.

| Variable | Default | Note |
|---|---|---|
| `DB_URL` | `jdbc:postgresql://127.0.0.1:54329/o2o` | Supabase: pooler URL with `sslmode=verify-full&sslrootcert=<Supabase root CA>` |
| `DB_USER` / `DB_PASSWORD` | `o2o_app` / empty | Supabase pooler user: `o2o_app.<project-ref>` |
| `FLYWAY_URL` | `DB_URL` | |
| `FLYWAY_USER` / `FLYWAY_PASSWORD` | `o2o_migrator` / empty | Supabase: `postgres.<project-ref>` |
| `DB_POOL_SIZE` | `5` | |
| `DB_CONNECTION_TIMEOUT_MS` | `3000` | How long a request waits for a pooled connection |
| `CATALOG_MAX_CONCURRENT_READS` | `3` | Connections public stay reads may hold at once; keep below `DB_POOL_SIZE` |
| `FLYWAY_ENABLED` | `true` | `false` for the long-running service |
| `PUBLIC_BASE_URL` | `http://localhost:3000` | The origin the browser sees (web app). Every redirect is built from it; https off localhost |
| `KEYCLOAK_ISSUER` | `http://localhost:8180/realms/customer` | https off localhost. Discovery runs at startup |
| `OIDC_CLIENT_ID` / `OIDC_CLIENT_SECRET` | `o2o-bff` / empty | Confidential client of the `customer` realm |
| `REDIS_HOST` / `REDIS_PORT` | `127.0.0.1` / `6379` | Session store (Valkey) |
| `REDIS_PASSWORD` / `REDIS_SSL` | empty / `false` | Off localhost both are required, or the app refuses to start |
| `SESSION_COOKIE_SECURE` | `true` | `false` only for plain-http localhost |
| `FORWARD_HEADERS_STRATEGY` | `none` | `native` only behind an edge proxy that overwrites `X-Forwarded-For`; otherwise clients can choose the audited IP |

Local login stack (Keycloak, its DB, Valkey): `cp infra/.env.example infra/.env`, fill in values, then
`docker compose -f infra/compose.yaml --env-file infra/.env up -d`. Test users `google.tester` etc. live in the
local-only `mock-social` realm (password `MOCK_USER_PASSWORD`).

```bash
./gradlew bootRun          # GET /actuator/health -> 200; /api/** -> 401 JSON until login
./gradlew test             # RLS tests need Docker (Testcontainers) and db/; otherwise they skip
```

The Supabase CA is the one Supabase publishes (`prod-ca-2021.crt`). System CAs alone do not validate the
Supabase certificate chain. The app refuses to start if a non-local URL lacks `sslmode=verify-full` or the
`sslrootcert` file is unreadable; with a readable but wrong CA it starts, every DB connection fails, and health is 503.

RLS tests print `SKIPPED` (reason: `RLS NOT VERIFIED`) without Docker or `db/`. A PR that changes `db/` needs a local
`./gradlew test --rerun` with no skips.
