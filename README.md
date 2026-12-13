# AWS Route 53 Clone

An AWS Route 53-inspired DNS management console and control-plane API built with **Next.js (TypeScript)**, **Python FastAPI**, and **SQLite**.

> **Scope Note:** This project simulates the AWS Route 53 management console and persistent control-plane APIs for Hosted Zones and DNS Resource Record Sets. It does **not** implement live DNS server/resolver infrastructure or registrar integrations.

---

## Live Application & Evaluator Access

- **Live Deployed Application:** [https://aws-route53-clone-umber.vercel.app](https://aws-route53-clone-umber.vercel.app)
- **Live API Health Check:** [https://aws-route53-clone-umber.vercel.app/api/v1/health](https://aws-route53-clone-umber.vercel.app/api/v1/health)
- **No Shared Credentials Needed:** Self-service account registration is enabled in production. Evaluators can create their own isolated account directly in the app and test every feature immediately without needing shared credentials.

### Quick Start for Evaluators
1. **Open the Application:** Visit [https://aws-route53-clone-umber.vercel.app](https://aws-route53-clone-umber.vercel.app) (unauthenticated visitors are directed to `/login`).
2. **Create Your Own Account (Recommended):**
   - On `/login`, click **Create a new account**.
   - Enter your **Full name** (at least 2 characters), **Email address**, and **Password** (at least 8 characters), then click **Create account**.
   - You are signed in automatically with a fresh, isolated account backed by an `HttpOnly` session cookie.
   - *(Optional)* If separate evaluator credentials were shared with your assessment submission, you may also sign in directly on `/login` using those credentials.
3. **Explore Core Features:**
   - Use the left navigation sidebar to open **Hosted zones**, click **Create hosted zone** to create a public or private zone, then click the zone name to create, search, filter, edit, import/export, and delete DNS records across all 9 supported types (`A`, `AAAA`, `CNAME`, `TXT`, `MX`, `NS`, `PTR`, `SRV`, `CAA`).
   - Reload the browser at any point to verify persistent session restoration and SQLite data persistence.
4. **Log Out & Log Back In:**
   - **Log out:** Click your **Account menu** (your display name in the top-right header bar) and select **Sign out**. This revokes the server-side session and clears the session cookie.
   - **Log in again:** On `/login`, enter your registered **Email address** and **Password**, then click **Sign in**.

> **Permissions & Hosting Note:** The backend implements owner-scoped accounts (every authenticated user has full CRUD access over their own isolated Hosted Zones, DNS Records, and simulated Route 53 resources; the Root/IAM selector on `/login` provides AWS Console-style visual context only). If the free-tier backend has been idle, the first request may take a few seconds to wake up.

---

## Architecture Overview

The repository is organized into two independent workspaces communicating over a versioned REST API (`/api/v1`):

- **`frontend/`**: Next.js (App Router) + strict TypeScript + Tailwind CSS + Vitest/React Testing Library.
- **Backend (`backend/`)**: Python FastAPI + SQLAlchemy 2.0 + Pydantic v2 + SQLite (`WAL` mode, `PRAGMA foreign_keys = ON`) + Pytest + Ruff.

### Implemented Features
- **Authentication & Sessions:** Mock AWS account/IAM sign-in with PBKDF2-HMAC-SHA256 salted password hashing, `HttpOnly` / `SameSite=Lax` SQLite-backed session cookies, automatic reload persistence, and server-side session revocation on logout.
- **Hosted Zones:** Persistent CRUD, public & private zone types, server-side search, type filtering, sorting, pagination, copyable Route 53-style Zone IDs (`Z...`), and cascade deletion with explicit confirmation.
- **DNS Resource Record Sets:** Complete persistent CRUD, search, type filtering, sorting, pagination, and strict RFC-aligned validation across all 9 required record types (`A`, `AAAA`, `CNAME`, `TXT`, `MX`, `NS`, `PTR`, `SRV`, `CAA`).
- **AWS Route 53 Console UI:** High-fidelity AWS Cloudscape-inspired layout including global top nav, collapsible left sidebar, right-hand Help/Info drawer, breadcrumbs, and visually consistent mock console sections (`Dashboard`, `Health Checks`, `Traffic Policies`, `Resolver`, `Profiles`).
- **Bonus Features (All 5 Implemented):**
  1. **BIND Zone File Import:** Upload (`.zone`/`.txt`/`.db`), drag-and-drop, or paste BIND zone files (`$ORIGIN`, `$TTL`, comments, multi-line records, inherited owners), preview parsed records with conflict & validation diagnostics (`dry_run`), and safely import valid records into the selected Hosted Zone.
  2. **Export Hosted Zones:** Download any Hosted Zone (or selected DNS records) in **JSON** (`.json`) or standard **BIND** zone-file (`.zone`) format.
  3. **Dark Mode:** Complete AWS Cloudscape Light & Dark themes with anti-FOUC initialization, `localStorage` persistence, and system preference fallback across all pages, tables, forms, modals, and the login screen.
  4. **Keyboard Shortcuts:** Global shortcuts with automatic input/modal guards (`g d`/`g h`/`g c`/`g t`/`g r`/`g p` navigation chords, `/` table search, `Alt+S` global search, `c` create, `r` refresh, `i` BIND import, `Shift+D` theme toggle, `?` shortcuts help modal).
  5. **Bulk Operations:** Multi-select DNS record checkboxes (with page-level select-all and indeterminate state), transactional bulk delete with confirmation modal, bulk export of selected records (JSON/BIND), and bulk BIND import.

### Key Architectural Decisions
1. **Per-Owner Hosted Zone Uniqueness:** Hosted Zones enforce a composite unique constraint on `(owner_id, normalized_name)`, allowing different users to manage the same domain name independently.
2. **No Auto-Generated Editable NS/SOA Records:** Creating a Hosted Zone does not automatically insert editable `NS` or `SOA` DNS record rows; default zone metadata is kept separate from user-managed DNS records so all 9 required record types (`A`, `AAAA`, `CNAME`, `TXT`, `MX`, `NS`, `PTR`, `SRV`, `CAA`) remain cleanly and independently testable.
3. **Safe Hosted Zone Editing:** Updating Hosted Zone metadata (`comment`, `zone_type`) never modifies or invalidates associated DNS records.
4. **Server-Backed Session Cookies:** Authentication uses `HttpOnly`, `SameSite=Lax` session cookies backed by SQLite rather than `localStorage` tokens, enabling secure reload persistence and server-side revocation on logout.

### SQLite Validation UDFs & External Connections
- Application-managed SQLite connections created via `create_db_engine()` (`backend/app/db/database.py`) automatically register three deterministic SQLite functions on every connection (`connect` hook), alongside `PRAGMA foreign_keys = ON`, `WAL` mode, and `busy_timeout = 5000`:
  - **`hosted_zones` table:** enforces `is_valid_hosted_zone_fqdn(normalized_name) = 1` in its `CHECK` constraint (requiring a canonical lowercase FQDN and rejecting IPv4 address literals).
  - **`dns_records` table:** enforces `is_valid_dns_record_fqdn(normalized_name) = 1` and `is_valid_dns_values_json(values_json) = 1` in its `CHECK` constraints (plus `BEFORE INSERT` / `BEFORE UPDATE` triggers enforcing CNAME apex and coexistence rules).
- **External Connections:** Direct external SQLite connections (such as the `sqlite3` CLI or custom scripts) can read rows normally, but direct writes to `hosted_zones` **fail closed** unless `is_valid_hosted_zone_fqdn` is registered, and direct writes to `dns_records` **fail closed** unless `is_valid_dns_record_fqdn` and `is_valid_dns_values_json` are registered on the connection first.

### SQLite Schema Migration
- On application startup, `create_app()` initializes missing tables with `Base.metadata.create_all()` and then runs the idempotent `migrate_sqlite_schema()` routine (`backend/app/db/migrations.py`).
- Fresh SQLite databases are initialized directly with the current schema (including FQDN and `values_json` `CHECK` constraints and CNAME integrity triggers) and require no rebuild.
- Existing pre-migration databases missing `is_valid_hosted_zone_fqdn` on `hosted_zones`, `is_valid_dns_record_fqdn` or `is_valid_dns_values_json` on `dns_records`, or the CNAME triggers on `dns_records` are upgraded atomically: `PRAGMA foreign_keys = OFF` is set outside the transaction, `BEGIN IMMEDIATE` acquires the write lock before preflight checks run, affected tables/triggers are upgraded and verified with `PRAGMA foreign_key_check`, and `PRAGMA foreign_keys = ON` is always restored afterward.
- **Conditional Preflight, Rollback & Data Preservation:** Already-current schemas skip migration preflight and return immediately. When an upgrade is required, preflight validation runs under `BEGIN IMMEDIATE` only for the specific table(s) and trigger upgrades selected for migration/rebuild (for example, a `dns_records`-only migration validates `dns_records` rows and CNAME rules without revalidating an already-current `hosted_zones` table). If any invalid legacy row is detected in a table selected for migration (malformed/IPv4 Hosted Zone FQDN, malformed `dns_records` FQDN or `values_json`, or apex/coexisting CNAME conflict), migration rolls back cleanly, restores `PRAGMA foreign_keys = ON`, and raises an actionable `SchemaMigrationError` while **preserving all existing data untouched**; operators must repair the reported legacy rows before restarting.
- **Operator Guidance:** Back up your local SQLite `.db` file before upgrading existing databases.

### PBKDF2 Hashing Bounds & Timing Trade-off
- **New Hashes:** Newly generated PBKDF2-HMAC-SHA256 password hashes require an iteration count in `[100,000, 2,000,000]`, a 16-byte random salt, and a 32-byte digest.
- **Legacy Compatibility & Bounds:** Existing stored hashes with positive iteration counts in `[1, 2,000,000]`, a 16-byte salt, and a 32-byte digest remain verifiable. Zero, negative, malformed, or out-of-range (`> 2,000,000`) hashes are rejected before derivation and routed through bounded dummy work at `PBKDF2_ITERATIONS` to prevent `OverflowError` or CPU denial-of-service.
- **Upgrades & Higher-Iteration Timing:** Valid legacy hashes below `PBKDF2_ITERATIONS` receive compensating dummy work during verification to match the configured work floor and are transparently rehashed on successful active login. Higher-iteration hashes within the supported range are **never weakened or downgraded**; as a deliberate security trade-off, if `PBKDF2_ITERATIONS` is lowered below existing stored hashes, those higher-iteration accounts will perform their full stored work factor rather than raising unbounded dummy work for unknown accounts.

---

## Prerequisites

- **Node.js** `>= 20` and **npm**
- **Python** `>= 3.9` with `venv` and `pip`
- **SQLite** (included with Python's standard library)

---

## Local Setup

### 1. Backend (`backend/`)

```bash
cd "backend"
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env
```

Start the FastAPI development server:

```bash
uvicorn app.main:app --reload --port 8000
```

Verify the health endpoint and interactive FastAPI API documentation:

```bash
curl http://localhost:8000/api/v1/health
```

- **Interactive Swagger UI:** `http://localhost:8000/docs`
- **ReDoc:** `http://localhost:8000/redoc`
- **OpenAPI JSON Schema:** `http://localhost:8000/openapi.json`

### 2. Frontend (`frontend/`)

```bash
cd "frontend"
npm install
cp .env.example .env.local
```

Start the Next.js development server:

```bash
npm run dev
```

The console is available at `http://localhost:3000`.

---

## Environment Variables

### Backend (`backend/.env.example`)
| Variable | Default | Description |
| :--- | :--- | :--- |
| `APP_NAME` | `AWS Route 53 Clone API` | Service display name |
| `APP_ENV` | `development` | Runtime environment (`development`, `test`, `production`) |
| `API_V1_PREFIX` | `/api/v1` | Versioned API path prefix |
| `DATABASE_URL` | `sqlite:///./data/route53.db` | SQLite database connection URL (local persistent file; non-SQLite URLs are rejected) |
| `CORS_ORIGINS` | `http://localhost:3000` | Comma-separated allowed CORS origins |
| `SESSION_COOKIE_NAME` | `route53_session` | Session cookie name |
| `SESSION_TTL_HOURS` | `24` | Session lifetime in hours |
| `COOKIE_SECURE` | `false` | Set `true` behind HTTPS in production |
| `PBKDF2_ITERATIONS` | `600000` | PBKDF2-HMAC-SHA256 password hashing work factor (`100000..2000000`) |
| `SEED_DEMO_ACCOUNT` | `true` | Enable/disable seeding the optional demo account on startup |
| `DEMO_USER_EMAIL` | `admin@route53.local` | Seeded demo account email |
| `DEMO_USER_PASSWORD` | `change-me-in-local-env` | Seeded demo account password (leave blank to skip seeding) |
| `DEMO_USER_NAME` | `Route 53 Admin` | Seeded demo account display name |

### Frontend (`frontend/.env.example`)
| Variable | Default | Description |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_API_BASE_URL` | `http://localhost:8000/api/v1` | Client-side base URL for backend REST API requests. Use `http://localhost:8000/api/v1` for direct local development, or `/api/v1` in production when routing through the Next.js same-origin rewrite proxy. |
| `BACKEND_API_ORIGIN` | _(unset)_ | Server-side origin used by `frontend/next.config.ts` to proxy `/api/v1/:path*` to the FastAPI backend (for example, `https://<your-backend-service>.onrender.com`). Only needed when using the same-origin proxy (`NEXT_PUBLIC_API_BASE_URL="/api/v1"`). Must use `https://` when `APP_ENV=production`. |
| `APP_ENV` | `development` | Runtime environment (`development`, `test`, `production`). When set to `production`, `frontend/next.config.ts` rejects any non-HTTPS `BACKEND_API_ORIGIN`. |

### Deployment Configuration & SQLite Persistence Notes
- **Local Development (direct API, persistent SQLite):** Set `NEXT_PUBLIC_API_BASE_URL="http://localhost:8000/api/v1"` and leave `BACKEND_API_ORIGIN` unset. The browser calls FastAPI directly on `localhost:8000`, and all data persists locally in `backend/data/route53.db` across backend restarts.
- **Same-Origin Proxy (Vercel Frontend + External FastAPI Backend):** Because authentication uses `HttpOnly`, `SameSite=Lax` session cookies, serving the frontend and API on the same origin avoids cross-site cookie restrictions:
  - Set `NEXT_PUBLIC_API_BASE_URL="/api/v1"` (baked into the client bundle so browser requests hit the frontend origin).
  - Set `BACKEND_API_ORIGIN="https://<your-backend-host>"` (read server-side by `frontend/next.config.ts` to rewrite `/api/v1/:path*` to `${BACKEND_API_ORIGIN}/api/v1/:path*`).
  - Set `APP_ENV="production"` on both frontend and backend. In production, `frontend/next.config.ts` enforces that `BACKEND_API_ORIGIN` uses `https://` and rejects `http://` origins.
  - On the backend, set `DATABASE_URL="sqlite:///./data/route53.db"` (or an absolute path on a persistent filesystem), `COOKIE_SECURE=true`, and `CORS_ORIGINS` to your deployed frontend origin(s).
- **Important Free-Tier Hosting Caveat for SQLite:** Free serverless and container tiers (such as **Vercel Hobby** and **Render Free Web Services**) provide **ephemeral filesystems** only—local SQLite files are wiped on redeploys, restarts, or idle spin-downs. Persistent SQLite storage in production requires a host with a persistent local filesystem or attached volume; do not rely on free ephemeral tiers for durable SQLite persistence.

---

## Validation, Linting & Testing Commands

### Backend (`backend/`)
```bash
source .venv/bin/activate
pytest -v
ruff check .
ruff format --check .
```

### Frontend (`frontend/`)
```bash
npm run typecheck
npm run lint
npm test
npm run build
```

---

## Project Structure

```text
.
├── AGENTS.md               # Engineering standards & assignment specifications
├── README.md               # Setup, architecture, and documentation
├── backend/
│   ├── app/
│   │   ├── api/v1/         # FastAPI routers & request dependencies
│   │   ├── core/           # Settings, exceptions, security
│   │   ├── db/             # SQLite engine, session factory, ORM models
│   │   ├── repositories/   # Persistence queries
│   │   ├── schemas/        # Pydantic DTOs & validators
│   │   └── services/       # Business rules
│   └── tests/              # Pytest unit & integration tests
└── frontend/
    └── src/
        ├── app/            # Next.js App Router pages & layouts
        ├── components/     # Reusable UI primitives & console layout
        ├── features/       # Feature modules (auth, hosted-zones, dns-records)
        └── lib/            # API client, env config, validation helpers
```

---

## SQLite Database Schema

The persistent SQLite database (`backend/data/route53.db`) enforces `PRAGMA foreign_keys = ON`, `WAL` journal mode, `CHECK` constraints, and CNAME integrity triggers across 10 tables:

| Table | Primary Key | Key Columns & Constraints |
| :--- | :--- | :--- |
| `users` | `id` (`VARCHAR(36)` UUID) | `email` (`UNIQUE`), `full_name`, `password_hash` (PBKDF2-HMAC-SHA256), `is_active`, `created_at`, `updated_at` |
| `sessions` | `id` (`VARCHAR(36)` UUID) | `user_id` (`FK -> users.id ON DELETE CASCADE`), `token_hash` (`UNIQUE` SHA-256), `expires_at`, `created_at` |
| `hosted_zones` | `id` (`VARCHAR(32)` `Z...`) | `owner_id` (`FK -> users.id ON DELETE CASCADE`), `name`, `normalized_name`, `zone_type` (`public` \| `private`), `comment`, `created_at`, `updated_at`. Enforces `UNIQUE (owner_id, normalized_name)` and `is_valid_hosted_zone_fqdn(normalized_name) = 1`. |
| `dns_records` | `id` (`VARCHAR(36)` UUID) | `hosted_zone_id` (`FK -> hosted_zones.id ON DELETE CASCADE`), `name`, `normalized_name`, `record_type` (9 types), `ttl` (`0..2147483647`), `values_json`, `routing_policy` (`simple`), `comment`, `created_at`, `updated_at`. Enforces `UNIQUE (hosted_zone_id, normalized_name, record_type)`, FQDN/JSON `CHECK` constraints, and `BEFORE INSERT`/`BEFORE UPDATE` CNAME apex & coexistence triggers. |
| `traffic_policies` | `id` (`VARCHAR(36)` `TP...`) | `owner_id` (`FK -> users.id ON DELETE CASCADE`), `name`, `routing_type` (`weighted` \| `latency` \| `failover` \| `geolocation` \| `geoproximity`), `version`, `endpoints_json`, `associated_records_json`, `comment`. Enforces `UNIQUE (owner_id, name)`. |
| `health_checks` | `id` (`VARCHAR(36)` `HC...`) | `owner_id` (`FK -> users.id ON DELETE CASCADE`), `name`, `protocol` (`HTTP` \| `HTTPS` \| `TCP`), `endpoint`, `port`, `path`, `interval_seconds` (`10` \| `30`), `failure_threshold`, `status` (`healthy` \| `unhealthy` \| `impaired`), `last_checked_at`, `comment`. Enforces `UNIQUE (owner_id, name)`. |
| `resolver_endpoints` | `id` (`VARCHAR(36)` `RSLV...`) | `owner_id` (`FK -> users.id ON DELETE CASCADE`), `name`, `direction` (`INBOUND` \| `OUTBOUND`), `vpc_id`, `ip_addresses_json`, `status`, `comment`. Enforces `UNIQUE (owner_id, name)`. |
| `resolver_rules` | `id` (`VARCHAR(36)` `RRUL...`) | `owner_id` (`FK -> users.id ON DELETE CASCADE`), `name`, `domain_name`, `rule_type` (`FORWARD` \| `SYSTEM` \| `RECURSIVE`), `resolver_endpoint_id` (`FK -> resolver_endpoints.id ON DELETE SET NULL`), `target_ips_json`, `associated_vpcs_json`, `status`, `comment`. |
| `dns_profiles` | `id` (`VARCHAR(36)` `PROF...`) | `owner_id` (`FK -> users.id ON DELETE CASCADE`), `name`, `status` (`COMPLETE` \| `FAILED`), `comment`. Enforces `UNIQUE (owner_id, name)`. |
| `dns_profile_associations` | `id` (`VARCHAR(36)` UUID) | `profile_id` (`FK -> dns_profiles.id ON DELETE CASCADE`), `resource_type` (`VPC` \| `HOSTED_ZONE` \| `RESOLVER_RULE` \| `FIREWALL_RULE_GROUP`), `resource_id`, `resource_name`. Enforces `UNIQUE (profile_id, resource_type, resource_id)`. |

---

## REST API Reference (`/api/v1`)

- **Local Interactive API Docs:** Swagger UI at `http://localhost:8000/docs`, ReDoc at `http://localhost:8000/redoc`, OpenAPI JSON at `http://localhost:8000/openapi.json`.
- **Live Production API Base:** `https://aws-route53-clone-umber.vercel.app/api/v1` (proxied same-origin to the FastAPI backend; e.g., `GET https://aws-route53-clone-umber.vercel.app/api/v1/health`). Interactive `/docs` is served directly by FastAPI during local development and is not exposed through the Vercel `/api/v1/*` proxy.

All Hosted Zone and DNS Record endpoints require an authenticated `HttpOnly` session cookie (`401 UNAUTHORIZED` otherwise) and are strictly scoped to the authenticated owner (`404` on missing or cross-owner resources to prevent IDOR).

### Health & Authentication
- `GET /api/v1/health` — Service and SQLite health check (`200`).
- `POST /api/v1/auth/register` — Register a new user account `{ "email", "full_name", "password" }` with zero preloaded resources and issue an `HttpOnly` session cookie (`201`; `409` on duplicate email).
- `POST /api/v1/auth/login` — Authenticate with `{ "email", "password" }` and issue `HttpOnly` session cookie (`200`).
- `POST /api/v1/auth/logout` — Revoke server-side session and clear cookie (`200`).
- `GET /api/v1/auth/me` — Return current authenticated user (`200`).

> Optional demo seeding can be disabled by setting `SEED_DEMO_ACCOUNT=false` (or leaving `DEMO_USER_PASSWORD` empty) in `backend/.env`.

### Hosted Zones
- `GET /api/v1/hosted-zones` — Paginated list supporting `search`, `zone_type` (`public` | `private`), `sort_by` (`name` | `zone_type` | `record_count` | `created_at` | `updated_at`), `sort_order` (`asc` | `desc`), `page` (`1..10000`), `page_size` (`1..100`).
- `POST /api/v1/hosted-zones` — Create a Hosted Zone (`201`; `409 HOSTED_ZONE_ALREADY_EXISTS` on duplicate `(owner_id, normalized_name)`).
- `GET /api/v1/hosted-zones/{zone_id}` — Get Hosted Zone detail with derived `record_count` (`200`).
- `PATCH /api/v1/hosted-zones/{zone_id}` — Update editable metadata (`zone_type`, `comment`) without altering child DNS records (`200`).
- `DELETE /api/v1/hosted-zones/{zone_id}` — Delete Hosted Zone and cascade-delete its child DNS records (`204`).

### DNS Records (Scoped to a Hosted Zone)
- `GET /api/v1/hosted-zones/{zone_id}/records` — Paginated list supporting:
  - `search`: case-insensitive match against record name (supports `@` apex shorthand and trailing-dot FQDNs), value, and comment (SQL `LIKE` wildcards escaped literally).
  - `record_type`: optional filter across the 9 supported types.
  - `sort_by`: `name` | `record_type` | `ttl` | `created_at` | `updated_at` (`sort_order`: `asc` | `desc`).
  - `page` (`1..10000`), `page_size` (`1..100`).
- `POST /api/v1/hosted-zones/{zone_id}/records` — Create a Resource Record Set (`201`).
- `GET /api/v1/hosted-zones/{zone_id}/records/{record_id}` — Fetch a single record set (`200`).
- `PATCH /api/v1/hosted-zones/{zone_id}/records/{record_id}` — Update editable fields (`name`, `record_type`, `ttl`, `values`, `routing_policy`, `comment`) after re-validating the complete resulting record and rechecking uniqueness/CNAME conflicts (`200`).
- `DELETE /api/v1/hosted-zones/{zone_id}/records/{record_id}` — Delete a record set (`204`).

### Bulk Operations, BIND Import & Zone Export
- `POST /api/v1/hosted-zones/{zone_id}/records/bulk-delete` — Atomically delete up to 100 selected DNS records scoped to an owned Hosted Zone (`200`, returns `{ "deleted_ids", "not_found_ids", "deleted_count" }`).
- `POST /api/v1/hosted-zones/{zone_id}/records/import-bind` — Parse, validate, preview (`dry_run: true`), or commit (`dry_run: false`) records from a BIND zone file (`200`, supports `skip_conflicts` and returns parsed records, conflicts, line-level errors, warnings, and imported records).
- `GET /api/v1/hosted-zones/{zone_id}/export` — Download an owned Hosted Zone and its DNS records (`format=json` or `format=bind`; optional comma-separated `record_ids` query param to export a selected subset) with `Content-Disposition: attachment`.

### Simulated Route 53 Modules (Persisted in SQLite, Owner-Scoped)
- **Traffic Policies (`/api/v1/traffic-policies`):** `GET` (search, `routing_type` filter, sort, pagination), `POST`, `GET /{id}`, `PATCH /{id}` (optional version bump), `DELETE /{id}`.
- **Health Checks (`/api/v1/health-checks`):** `GET /summary`, `GET` (search, `status`/`protocol` filters, sort, pagination), `POST`, `GET /{id}`, `PATCH /{id}` (including simulated status toggles), `DELETE /{id}`.
- **Resolver (`/api/v1/resolver`):** `GET`/`POST`/`PATCH`/`DELETE` for `/endpoints` (Inbound/Outbound) and `/rules` (Forward/System/Recursive rules & VPC associations).
- **Profiles (`/api/v1/profiles`):** `GET`/`POST`/`GET /{id}`/`PATCH /{id}`/`DELETE /{id}`, plus `POST /{id}/associations` and `DELETE /{id}/associations/{assoc_id}`.

#### Example: Create & Response (`POST /api/v1/hosted-zones/{zone_id}/records`)

Request:
```json
{
  "name": "@",
  "record_type": "MX",
  "ttl": 3600,
  "values": ["10 Mail1.Example.COM.", "20 mail2.example.com"],
  "routing_policy": "simple",
  "comment": "Primary mail exchangers"
}
```

Response (`201 Created`):
```json
{
  "id": "8e8c66d4-3c9f-4f9e-9c52-8e7a610b9e11",
  "hosted_zone_id": "Z0123456789ABCDEF",
  "name": "example.com",
  "record_type": "MX",
  "ttl": 3600,
  "values": ["10 mail1.example.com", "20 mail2.example.com"],
  "routing_policy": "simple",
  "comment": "Primary mail exchangers",
  "created_at": "2026-12-12T08:30:00Z",
  "updated_at": "2026-12-12T08:30:00Z"
}
```

---

## DNS Record Types, Value Representations & Validation Rules

Each `DnsRecord` represents a Route 53-style **Resource Record Set** uniquely identified by `(hosted_zone_id, normalized_name, record_type)` with `values: list[str]` (`1..100` unique canonical entries; `CNAME` requires exactly `1` entry).

| Type | Canonical Value String Format | Validation Rules |
| :--- | :--- | :--- |
| `A` | `"203.0.113.10"` | Valid IPv4 address (`ipaddress.IPv4Address`); rejects IPv6, CIDR suffixes, ports, and hostnames. |
| `AAAA` | `"2001:db8::1"` | Valid IPv6 address compressed to RFC 5952 lowercase (`ipaddress.IPv6Address`); rejects IPv4, `%zone` scope IDs, brackets, and CIDR. |
| `CNAME` | `"target.example.net"` | Exactly 1 canonical DNS domain name (underscores allowed in service targets; no wildcards, no all-numeric TLDs/IPs). Cannot be placed at zone apex or coexist with other record types at the same name. |
| `TXT` | `"\"v=spf1 ~all\""` or `"\"chunk1\" \"chunk2\""` | Printable ASCII (`0x20`–`0x7E`) stored in RFC 1035 double-quoted `<character-string>` format (`1..255` bytes per chunk, `<= 4096` bytes total). Accepts unquoted strings `<= 255` bytes (wrapped automatically) or pre-quoted single/multi-chunk strings with `\"`, `\\`, and `\DDD` escapes preserved losslessly and idempotently. |
| `MX` | `"10 mail.example.com"` | `<priority> <mail-server-fqdn>` where `priority` is an integer `0..65535` and target is a valid hostname FQDN (no wildcards or IPs). |
| `NS` | `"ns1.example.net"` | Valid hostname FQDN (no wildcards, underscores, or IP addresses). |
| `PTR` | `"host.example.com"` | Valid hostname FQDN (no wildcards, underscores, or IP addresses). |
| `SRV` | `"10 60 5060 sip.example.com"` or `"0 0 0 ."` | `<priority> <weight> <port> <target-fqdn>` with integers `0..65535` and a valid hostname FQDN target (or `.` for RFC 2782 service-unavailable). |
| `CAA` | `'0 issue "letsencrypt.org"'` | `<flags> <tag> "<value>"` where `flags` is `0..255`, `tag` is `issue`, `issuewild`, or `iodef` (normalized lowercase), and `<value>` is double-quoted (`;` or valid CA domain + optional `key=value` params for `issue`/`issuewild`; `mailto:`, `http://`, or `https://` URI for `iodef`). |

### Record Name, TTL & CNAME Conflict Rules
- **Record Names:** Accepts `@` (zone apex shorthand) or a valid FQDN (with optional single trailing dot) belonging to the Hosted Zone (`name == zone.name` or ending with `.{zone.name}`). Leftmost `*` wildcards (e.g., `*.example.com`), `_` service labels (e.g., `_sip._tcp.example.com`, `_dmarc.example.com`), and private DNS names with numeric final labels (e.g., `corp.123`) are supported; IPv4 address literals are rejected as DNS targets, and record names outside the zone are rejected (`422 VALIDATION_ERROR`).
- **TTL:** Strict integer (`bool`, floats, and strings rejected) within `0 <= ttl <= 2147483647` (default `300`).
- **CNAME & Duplicate Conflicts:**
  - `CNAME` at the Hosted Zone apex is rejected with `422 CNAME_APEX_NOT_ALLOWED`.
  - Duplicate `(hosted_zone_id, normalized_name, record_type)` record sets return `409 DNS_RECORD_ALREADY_EXISTS`.
  - `CNAME` cannot coexist with any other record type at the same `(hosted_zone_id, normalized_name)` (`409 DNS_RECORD_CNAME_CONFLICT`), enforced both in `DnsRecordService` and atomically at the SQLite database layer via `BEFORE INSERT` / `BEFORE UPDATE` triggers (`trg_dns_records_cname_insert`, `trg_dns_records_cname_update`).

### Known Limitations & Simplifications
- **Mock Control Plane Only:** Simulates AWS Route 53 management APIs and SQLite persistence only; does not answer UDP/TCP port 53 DNS queries or broadcast zone files.
- **Simple Routing Policy:** Only `routing_policy = "simple"` is supported (weighted, latency, failover, geolocation, and alias records are intentionally omitted).
- **Relative Input Shorthand:** `@` is supported as shorthand for the zone apex; subdomain records use their full FQDN within the zone (e.g., `api.example.com`).

---

## Milestone Status

- **Backend & Core Console (Complete):** SQLite infrastructure & migrations, PBKDF2 cookie authentication + self-service registration (`POST /api/v1/auth/register`), optional demo account seeding (`SEED_DEMO_ACCOUNT`), Hosted Zones CRUD API, DNS Records CRUD API + 9-type validation engine, and AWS Route 53-inspired console UI.
- **Simulated Modules (Complete):** SQLite-backed CRUD APIs and Cloudscape UIs for Traffic Policies, Health Checks (with monitoring summary cards), Resolver (Endpoints & Rules), and Profiles (with resource associations), plus live Dashboard counters.
- **Bonus Features (Complete):** BIND Zone File Import (upload/paste, preview, validation, commit), Hosted Zone Export (JSON & BIND), persistent Light/Dark Mode, Keyboard Shortcuts + help modal, clickable pagination page numbers, and Bulk Operations (multi-select, bulk delete, bulk export).
