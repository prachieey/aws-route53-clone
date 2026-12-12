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
