# Flowbit — Project Management & Workflow Collaboration Platform

Flowbit is a multi-tenant project management and workflow collaboration platform built as a **modular monolith** (`apps/web`, `apps/api`, `packages/shared`) with strict server-side `workspace_id` isolation, a single canonical RBAC permission matrix, dark developer-focused UI primitives, and a server-isolated AI assistant module.

---

## Architecture Overview

```mermaid
flowchart TB
    User["User (Browser)"] -->|http://localhost:5173| Web["apps/web (React + Vite + TypeScript)"]
    Web -->|/api/v1 Vite Proxy| API["apps/api (FastAPI Modular Monolith)"]
    Web -.->|Shared Schemas & RBAC| Shared["packages/shared (Zod + permission-matrix.json)"]
    API -.->|Shared RBAC Matrix| Shared

    subgraph Modules["FastAPI Feature Modules (apps/api/app/modules)"]
        Auth["auth (Argon2id, JWT, Rotating Refresh Cookies)"]
        WS["workspaces (Tenancy, Memberships, Invitations)"]
        Proj["projects (Projects, Members, Overview)"]
        Tasks["tasks (Atomic Task Keys, Bulk TX, Optimistic Version)"]
        WF["workflows (Workflows, Statuses, Transitions)"]
        Comments["comments (Task Threads)"]
        AI["ai (Provider Interface, Caps, Prompt Isolation)"]
        Audit["audit (ActivityLog & OutboxEvent)"]
    end

    API --> Modules
    Modules -->|SQLAlchemy 2.0 + Alembic| DB["SQLite (flowbit.db)"]
    AI -->|Server-Only HTTPS| LLM["OpenAI-Compatible Provider / FakeAIProvider"]
```

For full architectural specifications, ER diagrams, sequence diagrams, and decision tradeoffs, see [docs/SYSTEM_DESIGN.md](docs/SYSTEM_DESIGN.md).

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Monorepo** | `pnpm` workspaces (`apps/web`, `apps/api`, `packages/shared`) |
| **Frontend (`apps/web`)** | React 18, Vite 6, TypeScript (`strict: true`), Tailwind CSS, Radix UI primitives, TanStack Query, Zustand (UI & in-memory auth state), Framer Motion, Lucide Icons, `@fontsource/inter`, `@fontsource/jetbrains-mono` |
| **Backend (`apps/api`)** | Python 3.11+ (FastAPI, SQLAlchemy 2.0 ORM, Alembic migrations, SQLite with `PRAGMA foreign_keys=ON` & WAL mode, Argon2id, PyJWT, `httpx`) |
| **Shared (`packages/shared`)** | TypeScript types, Zod validation schemas, and canonical RBAC `permission-matrix.json` |
| **Tooling & QA** | ESLint, TypeScript `tsc --noEmit`, Vitest, React Testing Library, Ruff, Mypy (`strict`), Pytest |

---

## Implemented Capabilities

- **Design System (`/design`):** Dark developer palette (`#050505` canvas, `#0E0E11` surface, `#16161B` elevated, `#26262E` border, `#7C3AED`/`#8B5CF6` violet, `#22D3EE` cyan), 8px spacing rhythm, `10px` radius, reduced-motion support, collapsible `AppShell`, breadcrumbs, `Ctrl/Cmd+K` Command Palette, and accessible primitives (`Button`, `Input`, `Select`, `Dialog`, `Drawer`, `DropdownMenu`, `Tabs`, `DataTable`, `Badge`, `AvatarStack`, `Toast`, `Tooltip`, `Skeleton`, `EmptyState`, `ErrorState`, `ProgressBar`).
- **Authentication & RBAC:** Sign up, email verification, login, logout, password reset (revoking active sessions), Google OAuth2 (PKCE + signed state cookie), Argon2id password hashing, short-lived JWT access tokens, rotating `HttpOnly` refresh cookies with family reuse detection, double-submit CSRF checks, and sliding-window rate limits. Roles (`OWNER`, `ADMIN`, `MEMBER`, `VIEWER`) share one matrix across API guards and UI `<Can />` checks.
- **Workspaces, Invitations & Projects:** Guided onboarding, workspace switching, expiring email invitations with revocation & email verification, member role updates with last-owner protection, project CRUD/archive with custom color/icon/due date, concurrency-safe readable task keys (e.g., `FLW-12`), and a live Project Overview (completion progress, upcoming deadlines, recent activity).
- **AI Project & Task Workflows (`app/modules/ai`):**
  - Single server-side `AIProvider` interface + `FakeAIProvider` for deterministic tests (`AI_API_KEY` never reaches the browser or `ai_requests` logs).
  - Structured JSON output validated by Pydantic, timeouts, max 1 retry, per-user rate limits, daily usage cap, and untrusted-data prompt delimiters.
  - **Break down with AI:** Generates 3–8 editable draft tasks from a goal and saves only user-approved tasks in a single atomic transaction.
  - **Summarize project:** Computes `completed`, `inProgress`, `overdue`, and `blocked` counts strictly in Python, generates a fact-only summary with linked tasks, shows generation timestamp, and supports copy.
  - **Catch me up:** Summarizes task comment threads into decisions, open questions, and action items linked to source comments; creates tasks only after explicit user confirmation.
  - **Tasks at Risk & Assignee Suggestions:** Flags incomplete tasks using deterministic rules (near due date, blocked, no recent activity) with 1-line AI explanations, and ranks assignee suggestions from current workload and similar past tasks without ever auto-assigning.

---

## Local Setup

### Prerequisites
- **Node.js** 20+ and **pnpm** 10+
- **Python** 3.11+

### 1. Configure Environment
Copy `.env.example` to `.env` (and `apps/api/.env` if running API commands directly inside `apps/api`):
```powershell
Copy-Item .env.example .env
```
Set a strong local `JWT_SECRET` and, to use live AI endpoints, set `AI_API_KEY`, `AI_MODEL`, and `AI_API_BASE_URL` in `apps/api/.env`.

### 2. Install Dependencies
```powershell
pnpm install

python -m venv apps/api/.venv
apps\api\.venv\Scripts\python.exe -m pip install -e "apps/api[dev]"
```

### 3. Run Database Migrations & Seed Demo Data
```powershell
Set-Location apps/api
.\.venv\Scripts\alembic.exe upgrade head
.\.venv\Scripts\python.exe -m app.db.seed
```

### 4. Start Local Servers
In terminal 1 (API on port `8000`):
```powershell
Set-Location apps/api
.\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000
```
In terminal 2 (Web on port `5173`, proxying `/api` to `127.0.0.1:8000`):
```powershell
pnpm --filter @flowbit/web dev --host 0.0.0.0 --port 5173
```

### Key Local URLs
- **Login:** http://localhost:5173/login
- **Sign Up:** http://localhost:5173/signup
- **Design System Showcase:** http://localhost:5173/design
- **Workspace App:** http://localhost:5173/app
- **API Health & OpenAPI Docs:** http://127.0.0.1:8000/api/v1/health · http://127.0.0.1:8000/api/docs

---

## Seeded Demo Accounts (`Flowbit Demo` Workspace)

| Role | Email | Password |
| :--- | :--- | :--- |
| **Owner** | `owner@flowbit.dev` | `FlowbitDemo!2026` |
| **Admin** | `admin@flowbit.dev` | `FlowbitDemo!2026` |
| **Member** | `member@flowbit.dev` | `FlowbitDemo!2026` |
| **Viewer** | `viewer@flowbit.dev` | `FlowbitDemo!2026` |

---

## Verification Commands

### Frontend & Shared (`pnpm`)
```powershell
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

### Backend (`apps/api`)
```powershell
Set-Location apps/api
.\.venv\Scripts\ruff.exe check app alembic tests
.\.venv\Scripts\mypy.exe app
.\.venv\Scripts\pytest.exe -v
```

---

## Repository Structure

```text
Flowbit/
├── AGENTS.md                   # Project stack, architecture & engineering rules
├── .env.example                # Environment template (no secrets committed)
├── docs/
│   └── SYSTEM_DESIGN.md        # Architecture, ER & sequence diagrams, tradeoffs
├── packages/
│   └── shared/                 # Zod schemas, TS types, canonical permission-matrix.json
├── apps/
│   ├── api/
│   │   ├── alembic/            # SQLAlchemy migrations
│   │   ├── app/
│   │   │   ├── core/           # Config, errors, security, CSRF, rate limits, RBAC deps
│   │   │   ├── db/             # Engine, base mixins, GUID type, demo seed
│   │   │   └── modules/        # auth, workspaces, projects, workflows, tasks, comments, files, notifications, audit, ai
│   │   └── tests/              # Pytest suites (auth, RBAC, isolation, schema/keys, AI)
│   └── web/
│       └── src/
│           ├── components/     # Design system UI, layout AppShell/WorkspaceShell, AI drawers
│           ├── lib/            # Same-origin API client & CSRF handling
│           ├── pages/          # /design, auth, onboarding, members, projects, overview
│           └── stores/         # Zustand UI & in-memory auth session stores
```
