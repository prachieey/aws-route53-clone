# AWS Route 53 Clone

An AWS Route 53-inspired DNS management console and control-plane API built with **Next.js (TypeScript)**, **Python FastAPI**, and **SQLite**.

> **Scope Note:** This project simulates the AWS Route 53 management console and persistent control-plane APIs for Hosted Zones and DNS Resource Record Sets. It does **not** implement live DNS server/resolver infrastructure or registrar integrations.

---

## Architecture Overview

The repository is organized into two independent workspaces communicating over a versioned REST API (`/api/v1`):

- **`frontend/`**: Next.js (App Router) + strict TypeScript + Tailwind CSS + Vitest/React Testing Library.
- **`backend/`**: Python FastAPI + SQLAlchemy 2.0 + Pydantic v2 + SQLite (`WAL` mode, `PRAGMA foreign_keys = ON`) + Pytest + Ruff.

### Key Architectural Decisions
1. **Per-Owner Hosted Zone Uniqueness:** Hosted Zones enforce a composite unique constraint on `(owner_id, normalized_name)`, allowing different users to manage the same domain name independently.
2. **No Auto-Generated Editable NS/SOA Records:** Creating a Hosted Zone does not automatically insert editable `NS` or `SOA` DNS record rows; default zone metadata is kept separate from user-managed DNS records so all 9 required record types (`A`, `AAAA`, `CNAME`, `TXT`, `MX`, `NS`, `PTR`, `SRV`, `CAA`) remain cleanly and independently testable.
3. **Safe Hosted Zone Editing:** Updating Hosted Zone metadata (`comment`, `zone_type`) never modifies or invalidates associated DNS records.
4. **Server-Backed Session Cookies:** Authentication uses `HttpOnly`, `SameSite=Lax` session cookies backed by SQLite rather than `localStorage` tokens, enabling secure reload persistence and server-side revocation on logout.

### SQLite Validation UDFs & External Connections
- Application-managed SQLite connections created via `create_db_engine()` (`backend/app/db/database.py`) automatically register two deterministic SQLite functions on every connection (`connect` hook): `is_valid_hosted_zone_fqdn` and `is_valid_dns_record_fqdn`, alongside `PRAGMA foreign_keys = ON`, `WAL` mode, and `busy_timeout = 5000`.
- Both `hosted_zones` and `dns_records` enforce these functions in SQLite `CHECK` constraints so malformed or unnormalized FQDNs are rejected at the database layer across ORM, bulk, Core, and raw SQL writes.
- **External Connections:** Direct external SQLite connections (such as the `sqlite3` CLI or custom scripts) can read rows normally, but writes to `hosted_zones` or `dns_records` **fail closed** unless those same deterministic UDFs are registered on the connection first.

### SQLite Schema Migration
- On application startup, `create_app()` initializes missing tables with `Base.metadata.create_all()` and then runs the idempotent `migrate_sqlite_schema()` routine (`backend/app/db/migrations.py`).
- Fresh SQLite databases are initialized directly with the current schema and require no rebuild.
- Existing pre-migration databases missing the FQDN validation `CHECK` constraints on `hosted_zones` or `dns_records` are upgraded atomically inside a `BEGIN IMMEDIATE` transaction (with `PRAGMA foreign_key_check` verification and guaranteed restoration of `PRAGMA foreign_keys = ON`).
- Before rebuilding any table, existing rows are validated against the FQDN UDFs; if invalid legacy domain rows are detected, startup fails safely with an actionable `SchemaMigrationError` rather than silently deleting or corrupting data.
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

Verify the health endpoint:

```bash
curl http://localhost:8000/api/v1/health
```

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
| `DATABASE_URL` | `sqlite:///./data/route53.db` | SQLite database connection URL |
| `CORS_ORIGINS` | `http://localhost:3000` | Comma-separated allowed CORS origins |
| `SESSION_COOKIE_NAME` | `route53_session` | Session cookie name (Milestone 2+) |
| `SESSION_TTL_HOURS` | `24` | Session lifetime in hours (Milestone 2+) |
| `COOKIE_SECURE` | `false` | Set `true` behind HTTPS in production |
| `DEMO_USER_EMAIL` | `admin@route53.local` | Seeded demo account email (Milestone 2+) |
| `DEMO_USER_PASSWORD` | `change-me-in-local-env` | Seeded demo account password (Milestone 2+) |
| `DEMO_USER_NAME` | `Route 53 Admin` | Seeded demo account display name (Milestone 2+) |

### Frontend (`frontend/.env.example`)
| Variable | Default | Description |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_API_BASE_URL` | `http://localhost:8000/api/v1` | Base URL for backend REST API requests |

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

## API & Database Schema Status

- **Milestone 1 (Complete):** Project scaffolding, SQLite infrastructure (`WAL` + `PRAGMA foreign_keys = ON`), `/api/v1/health` endpoint, linting/testing foundations.
- **Upcoming Milestones:** Authentication & SQLite schema (Milestone 2), Hosted Zones CRUD (Milestone 3), DNS Records CRUD & 9-type validators (Milestone 4), Console UI (Milestones 5–6), and full API/schema documentation updates as each milestone lands.
