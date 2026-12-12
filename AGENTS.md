# AWS Route 53 Clone — Repository & Engineering Guidelines

## 1. Project Overview & Scope

This repository implements an **AWS Route 53 Clone** for an SDE Full Stack Assignment. It simulates the Route 53 management console and control-plane APIs for managing Hosted Zones and DNS Resource Record Sets with persistent SQLite storage.

**Out of Scope:** Do **not** implement actual DNS server/resolver infrastructure, zone file broadcasting, or live registrar integrations.

---

## 2. Mandatory Technology Stack

Do not replace or expand the core stack with unnecessary technologies:

- **Frontend:** Next.js (App Router) with strict TypeScript (`frontend/`)
- **Backend:** Python FastAPI with strict type annotations (`backend/`)
- **Database:** SQLite with persistent local storage (`backend/data/route53.db`, excluded from Git)
- **Architecture:** Independently structured `frontend/` and `backend/` directories communicating over a versioned REST API (`/api/v1/...`).

---

## 3. Assignment Requirements

### Authentication & Session Management (Mock Auth)
- Login, logout, and persistent session restoration across page reloads.
- Use secure session practices: hashed passwords (e.g., PBKDF2/Argon2/bcrypt), signed `HttpOnly`, `SameSite=Lax` session cookies (or server-verified session tokens backed by SQLite), expiration, and explicit server-side invalidation on logout.
- Seed a deterministic demo account for assignment evaluation via environment-configurable credentials (never hardcoded production secrets).

### Hosted Zones
- Complete persistent CRUD (Create, Read, Update, Delete) and server-side search, filtering, sorting, and pagination.
- Attributes: `id` (Route 53-style zone ID, e.g., `Z...`), `owner_id`, `name` (valid FQDN), `comment`, `type` (`public` / `private`), `record_count` (derived), `created_at`, `updated_at`.
- Enforce domain name normalization (lowercase, canonical FQDN handling) and a composite uniqueness constraint on `(owner_id, normalized_name)` so different users can manage the same domain independently (returning `409` on duplicate within the same owner).
- Editing a hosted zone (e.g., `comment` or `type`) must never accidentally modify or invalidate its associated DNS records; domain name changes are immutable or safely guarded.
- Deleting a hosted zone must cascade or safely clean up its child DNS records (with explicit user confirmation in the UI).

### DNS Records
- Complete persistent CRUD and server-side search, filtering (by record type), sorting, and pagination scoped to a Hosted Zone.
- Must support and validate all **9 required record types**:
  - `A` (IPv4 address)
  - `AAAA` (IPv6 address)
  - `CNAME` (canonical domain name; enforce RFC-aligned conflict rules, e.g., no CNAME alongside other records of the same name where applicable, and apex CNAME warning/rule)
  - `TXT` (text strings, properly validated length/quoting)
  - `MX` (`<priority> <mail-server-fqdn>`)
  - `NS` (nameserver FQDN)
  - `PTR` (pointer FQDN)
  - `SRV` (`<priority> <weight> <port> <target-fqdn>`)
  - `CAA` (`<flags> <tag> "<value>"`, where tag is `issue`, `issuewild`, or `iodef`)
- Support TTL validation, multi-value records (or structured value entries), routing policy metadata (Simple default), and timestamps.
- Do **not** automatically create editable `NS` or `SOA` DNS record entries when creating a Hosted Zone; keep default zone metadata separate and ensure all 9 required record types are fully functional and independently testable.

### UI / UX (AWS Route 53 Console-Inspired)
- Route 53-inspired layout: top utility header (user session menu, logout), collapsible left navigation sidebar (Dashboard, Hosted Zones), breadcrumbs, resource summary cards, data tables, slide-over/modal forms, search & type filters, pagination controls, confirmation modals, and toast notifications.
- Accessible (keyboard navigation, ARIA labels, focus management in modals, sufficient color contrast) and responsive across desktop and tablet/mobile viewports.

### Persistence & Documentation
- All state must persist in SQLite. **Never** use in-memory mock arrays or hardcoded client-side data as a substitute for persistent CRUD.
- Maintain a comprehensive `README.md` covering setup prerequisites, environment variables, architecture overview, SQLite schema, API endpoints, and testing commands.

---

## 4. Project Structure & Module Organization

Keep `frontend/` and `backend/` cleanly separated with layered, feature-oriented modules:

- `backend/app/`
  - `core/`: configuration (`pydantic-settings`), security/hashing, logging, exceptions
  - `db/`: SQLite engine/session setup, ORM models, migrations/init, seed helpers
  - `schemas/`: Pydantic request/response DTOs and record-type validators
  - `repositories/`: data-access layer (SQLite queries only, no HTTP logic)
  - `services/`: business logic, domain validation, DNS record rules
  - `api/v1/`: FastAPI routers, dependency injection (`deps.py`)
- `backend/tests/`: `pytest` unit tests (validators, services) and integration tests (API + ephemeral SQLite DB)
- `frontend/src/`
  - `app/`: Next.js App Router layouts and pages (thin route shells)
  - `components/`: reusable UI primitives (`ui/`) and Route 53 layout shells (`layout/`)
  - `features/`: domain modules (`auth/`, `hosted-zones/`, `dns-records/`) containing feature-specific components, hooks, and types
  - `lib/`: API client, error normalization, formatters, client-side validation schemas
- `frontend/__tests__/` or co-located `*.test.ts(x)`: Vitest + React Testing Library unit and component tests

Keep generated output (`node_modules/`, `.next/`, `.venv/`, `__pycache__/`, `*.db`, `.env`) out of version control.

---

## 5. Engineering Standards

1. **Clean Architecture & SOLID:** Separate HTTP transport, business rules, and persistence. Depend on clear interfaces/abstractions rather than coupling routers directly to raw SQL or UI components directly to `fetch`.
2. **Strict Typing:**
   - TypeScript: `"strict": true`, no `any`, explicit API DTO types.
   - Python: full type annotations on all functions, Pydantic v2 models, SQLAlchemy 2.0 `Mapped[...]` typing, and `from __future__ import annotations` for Python 3.9+ compatibility.
3. **Validation & Error Handling:** Validate all inputs at both UI and API boundaries. Return consistent, structured JSON error responses (`code`, `message`, `details`) with accurate HTTP status codes (`400`, `401`, `404`, `409`, `422`, `500`).
4. **Modularity & Simplicity:** Keep components and functions small, focused, and reusable. Avoid code duplication, premature abstractions, and monolithic files.
5. **Security & Configuration:**
   - Never commit secrets, `.env` files, or local database files. Provide `.env.example` in both `backend/` and `frontend/`.
   - Use parameterized queries via ORM/query builder (prevent SQL injection), strict CORS allowlists, `HttpOnly` cookies, and safe error messages (no stack traces leaked to clients).
6. **Incremental Delivery:** Implement in planned milestones; never generate the entire application in one step. Inspect existing files before modifying them.

---

## 6. Build, Test, and Development Commands

Document and keep exact commands updated here and in `README.md` as each workspace is scaffolded:

### Backend (`backend/`)
- Setup: `python3 -m venv .venv && source .venv/bin/activate && pip install -r requirements.txt`
- Run dev server: `uvicorn app.main:app --reload --port 8000`
- Run tests: `pytest -v`
- Lint & format: `ruff check . && ruff format --check .`

### Frontend (`frontend/`)
- Setup: `npm install`
- Run dev server: `npm run dev` (default port `3000`)
- Type-check: `npm run typecheck`
- Lint: `npm run lint`
- Run tests: `npm test`
- Production build: `npm run build`

---

## 7. Testing Guidelines

- Every feature and bug fix must include deterministic automated tests independent of external network services.
- **Backend (`pytest`):**
  - Unit tests for all 9 DNS record type validators, domain normalization, and conflict rules.
  - Integration tests using FastAPI `TestClient` against an isolated temporary/in-memory SQLite database covering auth lifecycle, Hosted Zone CRUD/search/pagination, and DNS Record CRUD/search/filtering.
- **Frontend (Vitest + React Testing Library):**
  - Unit tests for API client error handling, form validation helpers, and DNS record formatting.
  - Component tests for key UI flows (login form, hosted zone modal, record editor validation, table filtering/pagination).
- Run all relevant checks before concluding a milestone.

---

## 8. Commit & Pull Request Guidelines

- Use concise, imperative commit subjects (e.g., `Add DNS record type validation for SRV and CAA`).
- Keep commits scoped to a single milestone or logical change.
- PRs should summarize changes, explain architectural motivation, list executed test/lint commands, and include screenshots for UI changes.

