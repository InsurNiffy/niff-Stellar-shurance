# Security Policy

## Supported Versions

Use this section to tell people about which versions of your project are
currently being supported with security updates.

| Version | Supported          |
| ------- | ------------------ |
| 5.1.x   | :white_check_mark: |
| 5.0.x   | :x:                |
| 4.0.x   | :white_check_mark: |
| < 4.0   | :x:                |

## Reporting a Vulnerability

Use this section to tell people how to report a vulnerability.

Tell them where to go, how often they can expect to get an update on a
reported vulnerability, what to expect if the vulnerability is accepted or
declined, etc.

## Database Connection Pooling (Production)

Production deployments should front the database with PgBouncer to bound
connection usage and protect the database from connection storms.

### Recommended PgBouncer settings

```ini
[databases]
app = host=db.internal port=5432 dbname=app

[pgbouncer]
pool_mode = transaction
max_client_conn = 1000
default_pool_size = 20
min_pool_size = 5
reserve_pool_size = 5
reserve_pool_timeout = 3
max_db_connections = 100
server_idle_timeout = 600
server_lifetime = 3600
client_idle_timeout = 300
query_wait_timeout = 30
```

- `pool_mode = transaction` gives the best multiplexing for typical
  request/response workloads. Use `session` only for clients that rely on
  session state (prepared statements, advisory locks, `SET` without
  `LOCAL`).
- `max_client_conn` caps total client connections across all app instances.
- `max_db_connections` caps the connections PgBouncer opens to PostgreSQL and
  must stay below the database's `max_connections`.
- Timeouts (`query_wait_timeout`, `server_idle_timeout`, `client_idle_timeout`)
  prevent stuck clients and idle servers from exhausting the pool.

### Sizing pools

1. Determine the database connection budget: `max_connections` minus
   superuser/reserved connections and connections used by migrations or
   admin tooling. Leave at least 10% headroom.
2. Divide the remaining budget across PgBouncer instances (one per
   availability zone or service) to set `max_db_connections`.
3. Size `default_pool_size` per database/user pair so that
   `default_pool_size * number_of_pools <= max_db_connections`.
4. Size `max_client_conn` from application concurrency:
   `max_client_conn >= service_instances * connections_per_instance`.
5. Start conservative (e.g. `default_pool_size = 20`) and tune based on
   observed wait times and database CPU; avoid oversized pools, which
   increase contention and memory pressure.
