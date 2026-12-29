# Flowbit — System Design Document

**Status:** Updated for Python + SQLAlchemy + SQLite Stack  
**Architecture Style:** Multi-Tenant Modular Monolith (`apps/web`, `apps/api`, `packages/shared`)  
**Target Scale:** 10,000 users, p95 API latency `< 300 ms`, real-time updates `< 1 s`

---

## 1. Requirements & Targets

### 1.1 Functional Requirements

| Domain | Core Capabilities |
| :--- | :--- |
| **Auth** | Email/password registration and login, Argon2id password hashing, short-lived JWT access tokens, rotating opaque refresh tokens (`HttpOnly` cookies), session revocation, password reset flow. |
| **Workspaces** | Multi-tenant workspace creation, slug/name management, member invitations via token, RBAC (`OWNER`, `ADMIN`, `MEMBER`, `VIEWER`), strict server-side `workspace_id` isolation. |
| **Projects** | Workspace-scoped projects with key prefixes (e.g., `FLW-42`), archiving, project membership/visibility, and default workflow assignment. |
| **Workflows** | Customizable board stages/columns per project (e.g., Backlog, In Progress, Review, Done), stage categories (`TODO`, `IN_PROGRESS`, `DONE`), WIP limits, ordered via fractional indexing. |
| **Tasks** | CRUD, assignment, priority, due dates, labels/tags, stage transitions, drag-and-drop reordering across/within columns, optimistic concurrency control (`version`), soft deletion. |
| **Comments** | Threaded or flat task comments, `@mention` parsing, edit/delete by author or admin, real-time sync. |
| **Files** | Direct-to-MinIO/S3 presigned uploads and downloads scoped by `workspace_id`, MIME/size validation, attachment association with tasks/comments, orphan cleanup. |
| **Notifications** | In-app notification inbox, unread counters, mark-as-read (single & bulk), user notification preferences, real-time toast delivery, async email dispatch via BullMQ. |
| **Search** | Workspace-scoped full-text and prefix search across tasks, projects, and comments filtered by stage, assignee, priority, and project. |
| **Analytics** | Workspace and project metrics (task distribution by stage/priority, completion throughput over time, overdue counts, workload by assignee) powering Recharts dashboards. |
| **Audit** | Immutable append-only audit trail for security-sensitive and domain mutations (membership changes, role updates, project/task lifecycle, task moves). |

### 1.2 Non-Functional Requirements & Design Load

| Metric / Dimension | Target | Engineering Budget / Notes |
| :--- | :--- | :--- |
| **API Latency (p95)** | `< 300 ms` | Target p50 `< 60 ms`, p95 `< 250 ms` (excluding presigned S3 upload transfer). DB query budget: `< 40 ms` per request. |
| **Real-time Delivery** | `< 1 s` end-to-end | From PostgreSQL commit to Socket.IO client receipt: Outbox wake-up/poll (`<= 200 ms`) + BullMQ dispatch (`<= 100 ms`) + Redis Pub/Sub & WebSocket push (`<= 100 ms`). |
| **Design Load** | `10,000` registered users | Assuming 20% DAU (`2,000` daily users), ~`500`–`800` concurrent active users at peak, ~`500`–`1,000` active WebSocket connections, ~`75`–`150` HTTP req/s average peak (`300` req/s burst), ~`1,000` workspaces, ~`500,000`–`1,000,000` tasks. |
| **Tenant Isolation** | Zero cross-tenant leakage | Every tenant-owned table includes `workspace_id`; server resolves tenant scope from authenticated membership and rejects cross-workspace IDs. |
| **Reliability & Durability** | Zero lost domain events | ACID PostgreSQL transactions + Transactional Outbox guarantee at-least-once event delivery even if Redis/workers restart. |
| **Availability Target** | `99.9%` (single-region HA ready) | Stateless HTTP/WS processes behind load balancer; Redis & PostgreSQL with automated backups and health checks. |
| **UI Completeness** | 100% real states | Every view implements loading, empty, and error states; zero mock data or non-functional actions. |

---

## 2. Architecture Diagrams

### 2.1 System Context

```mermaid
flowchart LR
    User["Workspace User (Browser)"] -->|HTTPS / WSS| Web["Flowbit Web App (React SPA)"]
    Web -->|REST /api/v1 & Socket.IO| Platform["Flowbit Platform (NestJS Modular Monolith)"]
    Web -->|Presigned PUT / GET| ObjectStore["MinIO / S3 Object Storage"]
    Platform -->|SQL / SQLAlchemy| DB["SQLite (Dev) / Portable Relational DB"]
    Platform -->|Cache / Queues / PubSub| Redis["Redis / In-Memory Dev Adapter"]
    Platform -->|Presign / HeadObject| ObjectStore
    Platform -->|Transactional Emails| SMTP["Email Provider (SMTP / Resend)"]
```

### 2.2 Container Architecture

```mermaid
flowchart TB
    subgraph Client["Client Tier (apps/web)"]
        SPA["React + Vite SPA (TanStack Query, Zustand, dnd-kit, Recharts)"]
    end

    subgraph Runtime["Backend Tier (apps/api)"]
        API["FastAPI HTTP + WebSocket/Socket.IO Gateway"]
        Relay["Outbox Relay Service"]
        Worker["Background Event Workers"]
    end

    subgraph Data["Data & Messaging Tier"]
        PG["SQLite (Local/Dev) / Relational DB"]
        RDS["Redis (Cache, Queues, Pub/Sub, Rate Limit) + In-Memory Fallback"]
        S3["MinIO / Local S3-Compatible Storage"]
    end

    SPA -->|HTTPS /api/v1| API
    SPA -->|WSS Realtime| API
    SPA -->|Direct Presigned Upload/Download| S3

    API -->|SQLAlchemy 2.0 ORM| PG
    API -->|Cache & Rate Limit| RDS
    API -->|Presign URLs| S3
    API -.->|Pub/Sub Adapter| RDS

    Relay -->|Batch Poll| PG
    Relay -->|Enqueue Jobs| RDS

    Worker -->|Consume Queues| RDS
    Worker -->|Read/Write Rollups, Notifications, Cleanup| PG
    Worker -->|Delete Orphan Objects| S3
    Worker -->|Emit WS Fan-Out| RDS
```

### 2.3 Module Boundaries (Modular Monolith)

Each module owns its SQLAlchemy models/tables and exposes an exported service interface. Direct cross-module table queries are forbidden.

```mermaid
flowchart TD
    Auth["auth"] --> Workspaces["workspaces"]
    Auth --> Audit["audit"]

    Workspaces --> Audit

    Projects["projects"] --> Workspaces
    Projects --> Workflows["workflows"]
    Projects --> Audit

    Workflows --> Workspaces
    Workflows --> Audit

    Tasks["tasks"] --> Workspaces
    Tasks --> Projects
    Tasks --> Workflows
    Tasks --> Audit

    Comments["comments"] --> Workspaces
    Comments --> Tasks
    Comments --> Audit

    Files["files"] --> Workspaces
    Files --> Tasks
    Files --> Audit

    Notifications["notifications"] --> Workspaces
    Notifications --> Auth

    Search["search"] --> Workspaces
    Analytics["analytics"] --> Workspaces

    subgraph Infra["Shared Infrastructure (Cross-Cutting)"]
        Outbox["outbox_events + Workers"]
        Realtime["Socket.IO / WS Gateway"]
        Prisma["SQLAlchemy SessionFactory"]
    end

    Tasks -.->|Writes in same TX| Outbox
    Comments -.->|Writes in same TX| Outbox
    Projects -.->|Writes in same TX| Outbox
    Workspaces -.->|Writes in same TX| Outbox
    Files -.->|Writes in same TX| Outbox

    Outbox --> Notifications
    Outbox --> Search
    Outbox --> Analytics
    Outbox --> Realtime
```

> **Note on `search` and `analytics`:** Both enforce `workspace_id` via `workspaces` membership verification and query read-optimized SQL views / indexed tables or projection tables updated via Outbox events rather than importing every domain service, preventing circular dependencies.

### 2.4 Entity-Relationship Diagram

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : owns
    USERS ||--o{ WORKSPACE_MEMBERS : joins
    WORKSPACES ||--o{ WORKSPACE_MEMBERS : has
    WORKSPACES ||--o{ WORKSPACE_INVITES : issues
    WORKSPACES ||--o{ PROJECTS : contains
    WORKSPACES ||--o{ AUDIT_LOGS : records
    WORKSPACES ||--o{ NOTIFICATIONS : scopes
    WORKSPACES ||--o{ FILES : stores
    WORKSPACES ||--o{ IDEMPOTENCY_KEYS : deduplicates

    PROJECTS ||--|| WORKFLOWS : uses
    WORKFLOWS ||--o{ WORKFLOW_STAGES : defines
    PROJECTS ||--o{ TASKS : groups
    WORKFLOW_STAGES ||--o{ TASKS : holds

    TASKS ||--o{ COMMENTS : has
    TASKS ||--o{ FILES : attaches
    USERS ||--o{ TASKS : assigned_to
    USERS ||--o{ COMMENTS : authors

    USERS {
        uuid id PK
        text email UK
        text password_hash
        text name
        text avatar_url
        timestamptz created_at
    }

    SESSIONS {
        uuid id PK
        uuid user_id FK
        text refresh_token_hash UK
        timestamptz expires_at
        timestamptz revoked_at
        timestamptz created_at
    }

    WORKSPACES {
        uuid id PK
        text name
        text slug UK
        uuid owner_id FK
        timestamptz created_at
    }

    WORKSPACE_MEMBERS {
        uuid id PK
        uuid workspace_id FK
        uuid user_id FK
        text role
        timestamptz created_at
    }

    WORKSPACE_INVITES {
        uuid id PK
        uuid workspace_id FK
        text email
        text role
        text token_hash UK
        timestamptz expires_at
        timestamptz accepted_at
    }

    PROJECTS {
        uuid id PK
        uuid workspace_id FK
        text key
        text name
        text description
        text status
        timestamptz created_at
    }

    WORKFLOWS {
        uuid id PK
        uuid workspace_id FK
        uuid project_id FK
        text name
        timestamptz created_at
    }

    WORKFLOW_STAGES {
        uuid id PK
        uuid workspace_id FK
        uuid workflow_id FK
        text name
        text category
        text position
        int wip_limit
    }

    TASKS {
        uuid id PK
        uuid workspace_id FK
        uuid project_id FK
        uuid stage_id FK
        uuid assignee_id FK
        uuid reporter_id FK
        int number
        text title
        text description
        text priority
        text position
        int version
        timestamptz due_at
        timestamptz deleted_at
        timestamptz created_at
        timestamptz updated_at
    }

    COMMENTS {
        uuid id PK
        uuid workspace_id FK
        uuid task_id FK
        uuid author_id FK
        text body
        jsonb mentions
        timestamptz deleted_at
        timestamptz created_at
        timestamptz updated_at
    }

    FILES {
        uuid id PK
        uuid workspace_id FK
        uuid task_id FK
        uuid uploaded_by FK
        text object_key UK
        text filename
        text mime_type
        bigint size_bytes
        text status
        timestamptz created_at
    }

    NOTIFICATIONS {
        uuid id PK
        uuid workspace_id FK
        uuid user_id FK
        text type
        text title
        text body
        jsonb payload
        timestamptz read_at
        timestamptz created_at
    }

    AUDIT_LOGS {
        uuid id PK
        uuid workspace_id FK
        uuid actor_id FK
        text action
        text entity_type
        uuid entity_id
        jsonb metadata
        timestamptz created_at
    }

    OUTBOX_EVENTS {
        uuid id PK
        uuid workspace_id
        text event_type
        text aggregate_type
        uuid aggregate_id
        jsonb payload
        int attempts
        timestamptz available_at
        timestamptz processed_at
        text last_error
        timestamptz created_at
    }

    IDEMPOTENCY_KEYS {
        uuid id PK
        uuid workspace_id
        uuid user_id
        text route
        text key
        text request_hash
        int status_code
        jsonb response_body
        timestamptz expires_at
        timestamptz created_at
    }
```

### 2.5 Sequence Diagram — Login

```mermaid
sequenceDiagram
    autonumber
    actor U as User (Browser)
    participant API as AuthController
    participant Auth as AuthService
    participant DB as PostgreSQL
    participant Redis as Redis

    U->>API: POST /api/v1/auth/login (email, password)
    API->>API: Validate DTO with Zod schema
    API->>Redis: Check IP/email rate limit
    Redis-->>API: Allowed
    API->>Auth: login(email, password, meta)
    Auth->>DB: Find user by normalized email
    DB-->>Auth: User record (password_hash)
    Auth->>Auth: Verify Argon2id hash (constant time)
    alt Invalid credentials
        Auth->>DB: Insert failed login audit_log (if user exists)
        Auth-->>API: Throw UnauthorizedException
        API-->>U: 401 INVALID_CREDENTIALS
    else Valid credentials
        Auth->>Auth: Generate opaque refreshToken + hash(SHA-256)
        Auth->>DB: TX: Insert session + insert audit_log (auth.login)
        DB-->>Auth: Session persisted
        Auth->>Auth: Sign short-lived JWT accessToken (15m)
        Auth-->>API: accessToken, refreshToken, user summary
        API-->>U: 200 OK + Set-Cookie(refreshToken HttpOnly, Secure, SameSite=Lax)
    end
```

### 2.6 Sequence Diagram — Moving a Task (Optimistic Locking + Fractional Index + Outbox)

```mermaid
sequenceDiagram
    autonumber
    actor U as User (dnd-kit UI)
    participant Web as Web Client
    participant API as TasksController
    participant TaskSvc as TasksService
    participant DB as PostgreSQL
    participant Relay as OutboxRelay + BullMQ
    participant WS as Socket.IO (Redis Adapter)
    actor Peers as Other Workspace Users

    U->>Web: Drag task card to new stage / position
    Web->>Web: Compute local fractional position + optimistic TanStack Query update
    Web->>API: PATCH /api/v1/workspaces/:wid/tasks/:tid/move (stageId, position, expectedVersion)
    API->>TaskSvc: moveTask(wid, userId, tid, dto)
    TaskSvc->>TaskSvc: Verify workspace membership & role (>= MEMBER)
    TaskSvc->>DB: Verify target stage belongs to same workspace & task project
    TaskSvc->>DB: TX: UPDATE tasks SET stage_id=?, position=?, version=version+1 WHERE id=? AND workspace_id=? AND version=? AND deleted_at IS NULL
    alt 0 rows updated (version mismatch or missing)
        DB-->>TaskSvc: Count = 0
        TaskSvc->>DB: Fetch current task version/state (scoped by workspace_id)
        TaskSvc-->>API: Throw ConflictException (TASK_VERSION_CONFLICT, currentTask)
        API-->>Web: 409 Conflict (with current server version)
        Web->>Web: Rollback optimistic cache & prompt/resync
    else 1 row updated
        TaskSvc->>DB: TX: Insert audit_logs (task.moved)
        TaskSvc->>DB: TX: Insert outbox_events (task.moved)
        DB-->>TaskSvc: Commit OK
        TaskSvc-->>API: Updated Task (new version)
        API-->>Web: 200 OK (Task with version+1)
        Relay->>DB: Poll/NOTIFY SKIP LOCKED outbox_events
        Relay->>WS: BullMQ worker emits to room workspace:{wid}:project:{pid}
        WS-->>Peers: Event task.moved (< 1 s from commit)
        Peers->>Peers: Patch/invalidate TanStack Query board state
    end
```

### 2.7 Sequence Diagram — Sending a Notification

```mermaid
sequenceDiagram
    autonumber
    participant Domain as CommentsService (TX)
    participant DB as PostgreSQL
    participant Relay as OutboxRelay
    participant Q as BullMQ (notifications queue)
    participant Worker as NotificationWorker
    participant WS as Socket.IO (Redis Adapter)
    participant Mail as Email Provider
    actor Target as Mentioned User

    Domain->>DB: TX: Insert comment + Insert outbox_events (comment.created with mentions)
    DB-->>Domain: Commit OK
    Relay->>DB: Fetch unprocessed outbox_events (SKIP LOCKED)
    Relay->>Q: Enqueue job (jobId = outbox_event.id)
    Relay->>DB: Mark outbox_event processed_at = NOW()
    Q->>Worker: Deliver job payload
    Worker->>DB: Verify mentioned userIds are active members of workspace_id
    Worker->>DB: Insert notifications rows (idempotent on source_event_id + user_id)
    Worker->>WS: Emit notification.created to room user:{uid}:workspace:{wid}
    WS-->>Target: Real-time toast + unread badge increment
    opt Email channel enabled for user
        Worker->>Mail: Send email notification (retried with exponential backoff)
    end
```

---

## 3. Module Specifications

All modules live under `apps/api/app/modules/<module>` with a strict structure: `router.py` (thin FastAPI transport), `service.py` (business rules & authorization), `models.py` (SQLAlchemy models scoped by `workspace_id`), and `schemas.py` (Pydantic DTOs).

| Module | Owned Tables | Public Service Interface | Key Responsibilities & Invariants |
| :--- | :--- | :--- | :--- |
| **`auth`** | `users`, `sessions`, `password_reset_tokens` | `AuthService` (`validateToken`, `getUserById`) | Password hashing (Argon2id), JWT signing/verification, rotating refresh token cookies, session revocation, auth rate limiting. |
| **`workspaces`** | `workspaces`, `workspace_members`, `workspace_invites` | `WorkspacesService` (`assertMember`, `assertRole`, `getMemberRole`, `listWorkspaceMemberIds`) | Tenant boundary gatekeeper. Creates workspaces, manages invites and RBAC roles (`OWNER`, `ADMIN`, `MEMBER`, `VIEWER`), caches membership lookups in Redis. |
| **`projects`** | `projects` | `ProjectsService` (`getProjectOrThrow`, `assertProjectInWorkspace`) | Project CRUD, unique `(workspace_id, key)` enforcement, atomic task sequence counter (`next_task_number`), archive/unarchive. |
| **`workflows`** | `workflows`, `workflow_stages` | `WorkflowsService` (`createDefaultWorkflow`, `assertStageInProject`, `getStagesForProject`) | Defines ordered stages per project using fractional indexing, enforces stage category invariants (`TODO`, `IN_PROGRESS`, `DONE`), prevents deleting stages containing active tasks without target migration. |
| **`tasks`** | `tasks`, `task_labels`, `task_label_links` | `TasksService` (`getTaskOrThrow`, `moveTask`, `rebalanceStagePositions`) | Task CRUD, optimistic locking (`version`), fractional index ordering, WIP limit checks (soft/hard warning per stage), soft deletes, emits `task.*` outbox events. |
| **`comments`** | `comments` | `CommentsService` (`listByTask`, `createComment`) | Comment CRUD on workspace tasks, extracts `@mentions`, validates mentioned users belong to `workspace_id`, emits `comment.created` outbox event. |
| **`files`** | `files` | `FilesService` (`createPresignedUpload`, `confirmUpload`, `getPresignedDownload`, `deleteFile`) | Generates workspace-prefixed MinIO/S3 presigned URLs (`workspaces/{wid}/tasks/{tid}/{uuid}-{filename}`), verifies `HeadObject` size/MIME on confirm, sweeps abandoned `PENDING` uploads. |
| **`notifications`** | `notifications`, `notification_preferences` | `NotificationsService` (`dispatchFromEvent`, `markRead`, `getUnreadCount`) | Consumes domain outbox events via BullMQ, deduplicates per `(event_id, user_id)`, stores inbox rows, pushes real-time Socket.IO events and optional emails. |
| **`search`** | Uses indexed `tasks`, `projects`, `comments` (plus `search_vector` columns) | `SearchService` (`searchWorkspace`) | Workspace-scoped PostgreSQL FTS (`tsvector` + GIN) + trigram fallback (`pg_trgm`) with cursor pagination and permission check via `WorkspacesService`. |
| **`analytics`** | `analytics_daily_snapshots` (optional rollup) + indexed `tasks` | `AnalyticsService` (`getWorkspaceOverview`, `getProjectMetrics`) | Computes cycle time, stage distribution, throughput, overdue tasks, and assignee workload strictly filtered by `workspace_id`, cached briefly in Redis. |
| **`audit`** | `audit_logs` | `AuditService` (`record`, `recordInTx`, `listLogs`) | Append-only audit logging; supports passing Prisma transaction client (`tx`) so audit records commit atomically with mutations. |

---

## 4. API Conventions

### 4.1 Base Path & Resource Routing
- All HTTP endpoints live under `/api/v1`.
- Global routes (non-tenant-specific): `/api/v1/auth/*`, `/api/v1/users/me`, `/api/v1/workspaces` (list/create).
- Tenant-scoped routes always include `:workspaceId`:
  - `/api/v1/workspaces/:workspaceId/projects`
  - `/api/v1/workspaces/:workspaceId/projects/:projectId/tasks`
  - `/api/v1/workspaces/:workspaceId/tasks/:taskId/move`
  - `/api/v1/workspaces/:workspaceId/tasks/:taskId/comments`
  - `/api/v1/workspaces/:workspaceId/files/presign`
  - `/api/v1/workspaces/:workspaceId/notifications`
  - `/api/v1/workspaces/:workspaceId/search`
  - `/api/v1/workspaces/:workspaceId/analytics/overview`
  - `/api/v1/workspaces/:workspaceId/audit-logs`
- A global `WorkspaceMemberGuard` resolves `(userId, workspaceId)` from the route param and JWT session—never from body/query parameters alone.

### 4.2 Cursor Pagination
- All list endpoints accept `?cursor=<opaque_base64>&limit=<1..100>` (default `limit=25`, max `100`).
- Cursor encodes the deterministic sort key tuple (e.g., `base64url(JSON.stringify({ createdAt, id }))` or `{ position, id }`), signed or validated with Zod.
- Query fetches `limit + 1` rows to compute `hasMore` without executing a costly `COUNT(*)` on large tables.
- Standard paginated response envelope:
```json
{
  "data": [],
  "pageInfo": {
    "nextCursor": "eyJjcmVhdGVkQXQiOiIyMDI2LTEyLTMwVDAyOjAwOjAwLjAwMFoiLCJpZCI6IjAxOTM...In0",
    "hasMore": true,
    "limit": 25
  }
}
```

### 4.3 Uniform Error Format
All non-2xx responses are normalized by a global NestJS `AllExceptionsFilter` into one strict JSON shape (defined in `packages/shared`):

```json
{
  "error": {
    "code": "TASK_VERSION_CONFLICT",
    "message": "The task was updated by another user. Refresh and retry.",
    "details": {
      "expectedVersion": 4,
      "currentVersion": 5
    },
    "requestId": "req_01JGB9X7K2M8P4...",
    "timestamp": "2026-12-30T02:25:00.000Z",
    "path": "/api/v1/workspaces/ws_123/tasks/tsk_456/move"
  }
}
```
- Zod validation failures map to `400 Bad Request` with `code: "VALIDATION_ERROR"` and field-level `details.issues`.
- Auth failures map to `401 UNAUTHORIZED`; tenant/RBAC denials map to `403 FORBIDDEN` (or `404 NOT_FOUND` where existence must not leak across tenants).

### 4.4 Idempotency Keys on Create Actions
- Create endpoints (`POST` for workspaces, projects, tasks, comments, invites, file presign/confirm) support the `Idempotency-Key` HTTP header (string `1..128` chars, recommended UUIDv4).
- Flow via `IdempotencyInterceptor`:
  1. Compute `request_hash = sha256(method + path + canonicalBody)`.
  2. Insert/claim key in `idempotency_keys` (`UNIQUE(workspace_id, user_id, route, key)`), or check Redis fast-lock (`idem:{wid}:{uid}:{route}:{key}`).
  3. If key already exists with **different** `request_hash` -> return `422 IDEMPOTENCY_KEY_REUSED`.
  4. If key is currently **in-flight** -> return `409 IDEMPOTENCY_IN_PROGRESS`.
  5. If key completed within 24h -> replay exact `status_code` and `response_body` with header `Idempotency-Replayed: true`.
  6. Expired keys (`> 24h`) are purged nightly by a BullMQ cron job.

---

## 5. Concurrency & Ordering

### 5.1 Optimistic Locking on Tasks (`version`)
- `tasks.version` starts at `1` (`INT NOT NULL DEFAULT 1`).
- Every mutating request (`PATCH /tasks/:id`, `PATCH /tasks/:id/move`, `DELETE /tasks/:id`) requires `expectedVersion`.
- Service executes a conditional update inside a transaction:
  ```sql
  UPDATE tasks
  SET stage_id = $1, position = $2, version = version + 1, updated_at = NOW()
  WHERE id = $3 AND workspace_id = $4 AND version = $5 AND deleted_at IS NULL
  RETURNING *;
  ```
- If `0` rows are returned:
  - Query whether the task exists in `workspace_id` with `deleted_at IS NULL`.
  - If not found -> `404 TASK_NOT_FOUND`.
  - If found with `version != expectedVersion` -> `409 TASK_VERSION_CONFLICT` returning the latest task snapshot so the client can reconcile UI state cleanly.

### 5.2 Fractional Indexing for Card & Stage Order
- `tasks.position` and `workflow_stages.position` store variable-length lexicographically sortable ASCII strings over a fixed Base62 alphabet (`0-9A-Za-z`, collated with PostgreSQL `"C"` collation so SQL `ORDER BY position ASC` matches JS string comparison deterministically).
- **Inserting / Moving:**
  - Append to end: increment last key after `prev.position` (e.g., `"a0"` -> `"a1"`).
  - Prepend to start: decrement before `next.position`.
  - Insert between `prev` and `next`: compute midpoint string between `prev.position` and `next.position` (e.g., between `"a0"` and `"a1"` -> `"a0V"`).
- **Result:** Dragging a task updates **only 1 row** in `tasks` regardless of column size.
- **Rebalancing:**
  - If a generated key exceeds `32` characters (or equals a neighbor due to concurrent inserts between the same pair), the service enqueues an idempotent BullMQ job `tasks.rebalance_positions` for `(workspace_id, project_id, stage_id)`.
  - Worker acquires `SELECT id FROM tasks WHERE workspace_id=$1 AND project_id=$2 AND stage_id=$3 AND deleted_at IS NULL ORDER BY position COLLATE "C" ASC, id ASC FOR UPDATE`, reassigns evenly spaced Base62 keys, and emits a `stage.rebalanced` outbox event.

---

## 6. Event Pipeline & Real-Time Architecture

```
Domain TX (PostgreSQL) ──> outbox_events (same TX)
                                │
                    LISTEN/NOTIFY + 200ms Poll (SKIP LOCKED)
                                │
                                ▼
                         BullMQ (Redis)
          ┌─────────────────────┼─────────────────────┐
          ▼                     ▼                     ▼
  realtime.fanout      notifications.dispatch   search / analytics
          │
          ▼
Socket.IO Redis Adapter ──> Room: workspace:{wid}:project:{pid} / user:{uid}:workspace:{wid}
```

### 6.1 Transactional Outbox
- Every significant mutation (`task.created`, `task.updated`, `task.moved`, `task.deleted`, `comment.created`, `file.attached`, `member.updated`) inserts a row into `outbox_events` in the **same PostgreSQL transaction** as the domain state change.
- Prevents dual-write drift: if the transaction rolls back, no event is emitted; if it commits, the event is guaranteed to exist durably.

### 6.2 Outbox Relay & BullMQ Workers
- **Relay:** On commit, a lightweight post-commit hook can trigger `NOTIFY outbox_wakeup` (non-blocking) to wake the relay immediately (`< 20 ms`), backed by a `200 ms` fallback poller using `SELECT ... FROM outbox_events WHERE processed_at IS NULL AND available_at <= NOW() ORDER BY created_at ASC LIMIT 100 FOR UPDATE SKIP LOCKED`.
- **BullMQ Queues:**
  - `realtime`: high-priority queue (`priority: 1`), pushes Socket.IO room broadcasts.
  - `notifications`: creates DB notifications, pushes user room toast, sends emails.
  - `maintenance`: position rebalancing, orphan S3 file cleanup, expired idempotency/outbox pruning.
  - `analytics`: periodic or event-driven rollup updates.
- **Retry & DLQ:** Failed BullMQ jobs use exponential backoff (`5` attempts: `1s, 4s, 16s, 64s, 256s`); exhausted jobs move to failed/DLQ inspection with structured error logs and alert metrics.

### 6.3 WebSocket Fan-Out via Socket.IO Redis Adapter
- Socket.IO uses `@socket.io/redis-adapter` backed by Redis Pub/Sub so horizontal API instances share room state.
- **Handshake Auth:** Client connects with JWT access token in `auth.token`. Server verifies JWT, stores `socket.data.userId`, and rejects invalid tokens immediately.
- **Room Authorization:** Client requests `join:project` (`{ workspaceId, projectId }`). Server calls `WorkspacesService.assertMember` and `ProjectsService.assertProjectInWorkspace` before calling `socket.join("workspace:{wid}:project:{pid}")`.
- **Membership Revocation:** When a member is removed or downgraded, an immediate `member.removed` event forces `io.in("user:{uid}:workspace:{wid}").disconnectSockets(true)` or removes them from workspace rooms.
- **Reconnection Catch-Up:** Events carry monotonic timestamps/versions; on Socket.IO `reconnect`, `apps/web` invalidates active TanStack Query board/task queries so missed updates during offline gaps are reconciled cleanly.

---

## 7. Security, Caching, Indexing, Failure Modes & Scaling

### 7.1 Security Model
- **Authentication:**
  - Passwords hashed with Argon2id (memory-hard).
  - Access token: short-lived JWT (`15 min`, HS256/RS256) in memory on the client (never `localStorage` for refresh tokens).
  - Refresh token: opaque 256-bit random token stored hashed (SHA-256) in `sessions`, delivered via `HttpOnly; Secure; SameSite=Lax; Path=/api/v1/auth` cookie, rotated on every refresh with reuse detection (reuse revokes the entire session family).
- **Authorization & Tenant Isolation:**
  - Every tenant table has a non-null `workspace_id` foreign key.
  - Controllers extract `workspaceId` from URL/session context, `WorkspaceMemberGuard` verifies active membership, and all service queries pass `workspaceId` explicitly in `WHERE` clauses.
  - Optional defense-in-depth: Prisma client extension asserting `workspace_id` is present on tenant-scoped model queries.
- **Validation & Hardening:**
  - Strict Zod schemas in `packages/shared` enforced on both `apps/web` forms and `apps/api` controllers (`ZodValidationPipe`).
  - Helmet security headers, strict CORS allowlist, Redis-backed sliding-window rate limits (stricter on `/auth/login`, `/auth/register`, `/invites`).
  - Presigned S3/MinIO uploads enforce max `content-length`, allowed MIME allowlist, private bucket ACL, and `Content-Disposition: attachment` for untrusted file downloads.
  - Secrets injected via environment variables only; `.env` is gitignored, `.env.example` contains placeholders only.

### 7.2 Caching Plan (Redis)

| Key Pattern | Value | TTL | Invalidation Strategy |
| :--- | :--- | :--- | :--- |
| `ws:member:{wid}:{uid}` | `{ role, status }` | `60s` | Explicit `DEL` on member role change, removal, or workspace deletion. |
| `wf:stages:{wid}:{pid}` | Ordered workflow stages | `5m` | Explicit `DEL` on stage create/update/reorder/delete. |
| `analytics:ws:{wid}:{range}` | Aggregated workspace stats | `60s` | TTL expiry (acceptable eventual consistency for charts) or bust on explicit refresh. |
| `ws:unread:{wid}:{uid}` | Unread notification count | `5m` | `INCR` / `DEL` when notification created or marked read. |
| `ratelimit:{bucket}:{id}` | Sliding window counter | Window | Auto-expires via Redis TTL. |

- **What is NOT cached in Redis:** Mutable `tasks` lists and task details are **not** cached in Redis to avoid stale read anomalies across concurrent board edits; PostgreSQL covering indexes serve them in `< 20 ms`, and TanStack Query manages client-side caching synchronized via Socket.IO.

### 7.3 Indexing Plan (PostgreSQL)

| Table | Index Definition | Purpose |
| :--- | :--- | :--- |
| `workspace_members` | `UNIQUE (workspace_id, user_id)` & `(user_id)` | Membership guard (`O(1)` lookup) and "list my workspaces". |
| `projects` | `UNIQUE (workspace_id, key)` & `(workspace_id, status, created_at DESC, id DESC)` | Project key uniqueness and workspace project list pagination. |
| `workflow_stages` | `(workspace_id, workflow_id, position COLLATE "C")` | Ordered board columns. |
| `tasks` | `UNIQUE (project_id, number)` | Human-readable issue key (`FLW-42`). |
| `tasks` | `(workspace_id, project_id, stage_id, position COLLATE "C", id) WHERE deleted_at IS NULL` | Primary Kanban board query (index-only/covering fast path). |
| `tasks` | `(workspace_id, assignee_id, updated_at DESC, id DESC) WHERE deleted_at IS NULL` | "My tasks" / workload filtering. |
| `tasks` | `GIN (search_vector)` & `GIN (title gin_trgm_ops)` | Full-text + partial prefix search. |
| `comments` | `(workspace_id, task_id, created_at ASC, id ASC) WHERE deleted_at IS NULL` | Cursor-paginated task comment thread. |
| `notifications` | `(workspace_id, user_id, read_at, created_at DESC, id DESC)` | Unread count and notification inbox cursor pagination. |
| `outbox_events` | `(created_at ASC) WHERE processed_at IS NULL` | Partial index keeping relay poll tiny regardless of history size. |
| `audit_logs` | `(workspace_id, created_at DESC, id DESC)` | Cursor-paginated workspace audit log. |
| `idempotency_keys` | `UNIQUE (workspace_id, user_id, route, key)` & `(expires_at)` | Fast deduplication & expiry cleanup. |

### 7.4 Failure Cases & Mitigations

| Failure Scenario | Impact | Mitigation |
| :--- | :--- | :--- |
| **Concurrent task drag/edit** | One user's edit would overwrite another's | `version` column returns `409 Conflict` with latest task; client rolls back optimistic UI and displays sync notice. |
| **Redis unavailable** | Cache miss, rate limiter degraded, WS fan-out paused | Cache/rate-limiter fail open or degrade gracefully with circuit breaker; PostgreSQL remains source of truth; `outbox_events` accumulate safely in Postgres and flush once Redis recovers. |
| **BullMQ worker crashes mid-job** | Notification or rollup interrupted | Outbox/BullMQ at-least-once delivery retries with exponential backoff; notification inserts are idempotent on `(source_event_id, user_id)`. |
| **Abandoned S3 presigned upload** | Orphan binary in MinIO, `PENDING` row in DB | `confirmUpload` verifies `HeadObject`; scheduled cleanup worker deletes `PENDING` files older than `2h` from MinIO and DB. |
| **WebSocket disconnect / network blip** | Client misses live events while offline | Socket.IO reconnects with exponential backoff + jitter; client `onReconnect` invalidates active board/notification queries in TanStack Query. |
| **Fractional key length growth** | Long keys degrade comparison or hit precision limits | Background `rebalance_positions` BullMQ job resets stage keys cleanly under `FOR UPDATE` lock when length `> 32`. |

### 7.5 Future Scaling Path (10k -> 100k+ Users)
1. **Process Separation:** Split `apps/api` into independent HTTP/WebSocket deployment and dedicated BullMQ Worker deployment (same codebase, separate NestJS bootstrap entrypoint).
2. **Connection Pooling:** Place **PgBouncer** (transaction pooling) in front of PostgreSQL as API/worker pods scale horizontally.
3. **Read Replicas:** Route heavy `analytics` and `search` read queries to PostgreSQL read replicas (with `workspace_id` still enforced).
4. **Table Partitioning:** Partition `audit_logs`, `outbox_events`, and `notifications` by month (`RANGE (created_at)`) for instant retention drops.
5. **Search & Analytics Offload:** If tasks exceed `10M+` rows or complex aggregations slow down Postgres, project `outbox_events` into **Meilisearch/OpenSearch** (search) and **ClickHouse / Timescale** (analytics) without changing API contracts.

---

## 8. Key Architectural Decisions & Rejected Alternatives

| Decision | Choice Made | Alternative Rejected | Why Rejected |
| :--- | :--- | :--- | :--- |
| **Application Topology** | Modular Monolith (NestJS modules with strict boundaries) | Microservices from day one | Microservices add distributed tracing, network latency, deployment overhead, and cross-service transaction complexity unwarranted at 10k-user scale. Modular monolith preserves clean extraction boundaries later. |
| **Multi-Tenancy Model** | Shared PostgreSQL schema with mandatory `workspace_id` on every tenant row | Database-per-tenant or Schema-per-tenant | Schema/DB-per-tenant multiplies Prisma migrations (`1,000+` schemas), bloats connection pools, and complicates cross-workspace user sessions/invitations. |
| **Pagination** | Keyset / Cursor pagination (`cursor`, `limit + 1`) | Offset pagination (`LIMIT/OFFSET` + `COUNT(*)`) | Offset pagination degrades linearly at deep pages (`OFFSET 50000`) and produces duplicate/skipped rows during live Kanban inserts/moves. |
| **Task Concurrency** | Optimistic locking via `version` column | Last-Write-Wins (LWW) or Pessimistic DB locks | LWW silently drops edits in collaborative boards; pessimistic locks across user think-time stall connections and cause deadlocks. |
| **Card Ordering** | Fractional indexing (Base62 string `position`) | Dense integer `order` (`0, 1, 2...`) | Integer ordering requires updating `O(N)` rows on every drag-and-drop move, causing lock contention and noisy diff events. |
| **Event Delivery** | Transactional Outbox + BullMQ + Socket.IO Redis Adapter | Direct `socket.emit()` inside HTTP controller/service | Direct emit suffers from dual-write split-brain (DB rolls back after emit, or process crashes after DB commit before emit) and loses retry guarantees. |
| **File Storage Flow** | Direct browser <-> MinIO/S3 via presigned URLs | Proxying multipart file streams through NestJS API | Streaming large attachments through Node.js consumes API event-loop memory/bandwidth and threatens the `< 300 ms` p95 API latency budget. |
| **Search Engine** | PostgreSQL Full-Text Search (`tsvector` + `pg_trgm`) | Dedicated Elasticsearch / OpenSearch cluster | An extra search cluster increases Docker/ops memory footprint, sync lag, and operational burden at 10k users when indexed Postgres handles `< 1M` tasks under `50 ms`. |
| **Auth Tokens** | Short-lived JWT access token + Rotating `HttpOnly` refresh cookie | Long-lived JWT in `localStorage` or sticky server sessions only | Long-lived `localStorage` tokens are vulnerable to XSS exfiltration and cannot be immediately revoked; stateful-only sessions add DB/Redis lookups to every WS/API check. |
| **API Idempotency** | `Idempotency-Key` header backed by `idempotency_keys` table | Non-idempotent `POST` endpoints | Mobile/flaky-network retries on create actions cause duplicate tasks, duplicate comments, or duplicate workspace invites. |
