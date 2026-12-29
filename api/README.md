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
`02_flyway_schema.sql`. Then set a password for `o2o_app`.

| Variable | Default | Note |
|---|---|---|
| `DB_URL` | `jdbc:postgresql://127.0.0.1:54329/o2o` | Supabase: pooler URL with `sslmode=verify-full&sslrootcert=<Supabase root CA>` |
| `DB_USER` / `DB_PASSWORD` | `o2o_app` / empty | Supabase pooler user: `o2o_app.<project-ref>` |
| `FLYWAY_URL` | `DB_URL` | |
| `FLYWAY_USER` / `FLYWAY_PASSWORD` | `o2o_migrator` / empty | Supabase: `postgres.<project-ref>` |
| `DB_POOL_SIZE` | `5` | |
| `FLYWAY_ENABLED` | `true` | `false` for the long-running service |

```bash
./gradlew bootRun          # GET /actuator/health -> 200; everything else -> 401
./gradlew test             # RLS tests need Docker (Testcontainers) and db/; otherwise they skip
```

The Supabase CA is the one Supabase publishes (`prod-ca-2021.crt`). System CAs alone do not validate the
Supabase certificate chain. The app refuses to start if a non-local URL lacks `sslmode=verify-full` or the
`sslrootcert` file is unreadable; with a readable but wrong CA it starts, every DB connection fails, and health is 503.

RLS tests print `SKIPPED` (reason: `RLS NOT VERIFIED`) without Docker or `db/`. A PR that changes `db/` needs a local
`./gradlew test --rerun` with no skips.
