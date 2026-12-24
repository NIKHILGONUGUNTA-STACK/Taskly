# Taskly v2 — System Design & Architecture

## 1. Architectural Decision: Why Node.js + TypeScript over Spring Boot?

| Criterion | Node.js + Express + Prisma (Chosen) | Spring Boot |
| :--- | :--- | :--- |
| **Shared contracts** | Single TypeScript language — Zod schemas, types & RBAC matrix live in `packages/shared` and power both React and API | Separate Java DTOs + manual OpenAPI sync |
| **Real-time fabric** | First-class Socket.IO for chat, live board sync, presence, inbox push & WebRTC signaling | Requires extra STOMP/Netty setup |
| **Local DX & tooling** | Node 22 + pnpm ready out of the box; single monorepo install & build | Requires JDK + Maven/Gradle toolchain |
| **Clean architecture** | Modular monolith (`routes → controller → service → repository → prisma`), identical layering discipline | Strong layering |
| **Horizontal scale path** | Drop-in Redis adapter for Socket.IO + stateless JWT access tokens + S3/R2 storage provider | Strong scaling |

> All Firebase dependencies (Auth, Firestore, Hosting, Cloud Functions) have been completely removed.

---

## 2. High-Level Architecture

```mermaid
flowchart TB
  subgraph Client["apps/web — React 18 + Vite + shadcn/ui + react-icons"]
    UI["Pages & Feature Modules"]
    RQ["TanStack Query (REST cache)"]
    WSClient["Socket.IO Client (Live Sync / Chat / WebRTC)"]
    SharedC["@taskly/shared (Zod + RBAC)"]
  end

  subgraph API["apps/api — Node.js 22 + Express + TypeScript"]
    MW["Helmet / CORS / RateLimit / Auth / RBAC Middleware"]
    Mod["Domain Modules\n(auth, workspaces, teams, folders, projects,\ntasks, updates, calendar, inbox, chat,\nmeetings, analytics, integrations, search)"]
    WSS["Socket.IO Server\n(JWT Handshake + Workspace/Channel/Meeting Rooms)"]
    WH["Outbound Webhook Dispatcher\n(HMAC-SHA256 + Delivery Logs)"]
    Storage["Storage Provider\n(Local disk -> S3/R2 interface)"]
    SharedS["@taskly/shared"]
  end

  subgraph Data["Persistence Layer"]
    PG[("PostgreSQL 16+\n(via Prisma ORM)")]
    Disk[("Uploads Volume / S3")]
    Redis[("Optional Redis\n(Socket.IO adapter / queues)")]
  end

  UI --> RQ --> MW --> Mod --> PG
  UI --> WSClient <--> WSS --> PG
  Mod --> WSS
  Mod --> WH
  Mod --> Storage --> Disk
  WSS -. "scale profile" .-> Redis
```

---

## 3. Monorepo Layout

```text
Taskly/
├── apps/
│   ├── api/                 # Modular monolith backend (Express + Prisma + Socket.IO)
│   │   ├── prisma/
│   │   │   ├── schema.prisma
│   │   │   └── seed.ts
│   │   └── src/
│   │       ├── config/      # Env validation (Zod), Prisma client, logger
│   │       ├── core/        # Errors, asyncHandler, JWT utils, crypto, storage provider
│   │       ├── middleware/  # authenticate, requireWorkspace, requireRole, validate, errorHandler
│   │       ├── modules/     # auth, workspaces, teams, folders, projects, tasks, updates,
│   │       │                # calendar, inbox, chat, meetings, analytics, integrations, search
│   │       ├── realtime/    # Socket.IO server, room auth, chat + presence + WebRTC signaling
│   │       └── server.ts
│   └── web/                 # React 18 + Vite + Tailwind + shadcn/ui + react-icons
│       └── src/
│           ├── components/
│           │   ├── ui/      # shadcn/ui primitives (100% react-icons, zero lucide-react)
│           │   ├── layout/  # AppShell, Sidebar, Topbar, WorkspaceSwitcher, CommandPalette
│           │   ├── tasks/   # TaskCard, TaskDrawer, QuickTaskModal, KanbanBoard, ListView
│           │   └── shared/  # TasklyLogo, StatusBadge, PriorityBadge, AvatarStack, EmptyState
│           ├── features/    # auth, landing, dashboard, inbox, projects, calendar,
│           │                # updates, chat, meetings, teams, analytics, integrations, settings
│           ├── lib/         # api client (auto JWT refresh), socket, utils, auth-context
│           └── App.tsx
├── packages/
│   └── shared/              # Shared enums, DTO types, Zod schemas, RBAC permission matrix
├── docs/
│   └── SYSTEM_DESIGN.md
├── docker-compose.yml
└── pnpm-workspace.yaml
```

---

## 4. Custom JWT Authentication & Session Security

```mermaid
sequenceDiagram
  participant C as React Client
  participant A as Express API
  participant DB as PostgreSQL

  C->>A: POST /api/v1/auth/login (email, password)
  A->>DB: Find user & verify bcrypt hash
  A->>DB: Create RefreshToken (SHA-256 hash, familyId, expiresAt)
  A-->>C: Set-Cookie: taskly_refresh (HttpOnly, SameSite=Lax) + JSON { accessToken, user, workspaces }

  C->>A: GET /api/v1/workspaces/:id/dashboard (Authorization: Bearer accessToken)
  A-->>C: 200 OK (verified via HS256 JWT, 15m TTL)

  Note over C,A: Access token expires after 15m
  C->>A: POST /api/v1/auth/refresh (HttpOnly cookie)
  A->>DB: Look up hashed refresh token; verify not revoked or expired
  alt Valid token
    A->>DB: Revoke old token (replacedById) & issue new token in same family
    A-->>C: New HttpOnly cookie + fresh accessToken
  else Reuse detected (revoked token presented)
    A->>DB: Revoke ENTIRE token family (compromise containment)
    A-->>C: 401 Unauthorized (force re-login)
  end
```

**Security controls:**
- Passwords hashed with `bcryptjs` (cost 12).
- Short-lived access tokens (`15m`, HS256, `iss`/`sub`/`jti`/`email` claims) held in memory (with safe session restore via refresh cookie on page reload).
- Opaque cryptographically random refresh tokens (`48 bytes`), stored **only as SHA-256 hashes** in `RefreshToken` table with `familyId` reuse detection.
- Workspace API keys for integrations use prefix `tsk_live_...` and are stored **only as SHA-256 hashes**.
- Outbound webhooks signed with `X-Taskly-Signature: t=...,v1=HMAC-SHA256(secret, t + "." + body)`.
- Strict server-side Zod validation, Helmet headers, CORS allowlist, auth rate limiting, parameterized Prisma queries, and attachment MIME/size validation.

---

## 5. Role-Based Access Control (RBAC) Matrix

Roles are scoped **per Workspace** (`WorkspaceMember.role`) so one user can be `OWNER` of their personal workspace, `TEAM_LEAD` in an engineering team, and `VIEWER` in a client workspace.

| Capability | OWNER | ADMIN | TEAM_LEAD | MEMBER | VIEWER |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Manage workspace settings / delete | ✅ | ❌ | ❌ | ❌ | ❌ |
| Manage members & roles | ✅ | ✅ | ❌ | ❌ | ❌ |
| Manage integrations, webhooks & API keys | ✅ | ✅ | ❌ | ❌ | ❌ |
| Create/edit teams & folders | ✅ | ✅ | ✅ | ❌ | ❌ |
| Create/edit projects | ✅ | ✅ | ✅ | ❌ | ❌ |
| **Assign / reassign any task** | ✅ | ✅ | ✅ | ❌ | ❌ |
| **Approve / request changes (`IN_REVIEW`)** | ✅ | ✅ | ✅ | ❌ | ❌ |
| Create tasks & edit own/assigned tasks | ✅ | ✅ | ✅ | ✅ | ❌ |
| Post daily standup updates | ✅ | ✅ | ✅ | ✅ | ❌ |
| Comment, react, chat, join meetings | ✅ | ✅ | ✅ | ✅ | ❌ |
| View workspace, calendar, inbox, analytics | ✅ | ✅ | ✅ | ✅ | ✅ |

---

## 6. Relational Data Model (PostgreSQL ERD)

```mermaid
erDiagram
  User ||--o{ RefreshToken : has
  User ||--o{ WorkspaceMember : joins
  Workspace ||--o{ WorkspaceMember : contains
  Workspace ||--o{ Invite : issues
  Workspace ||--o{ Team : organizes
  Team ||--o{ TeamMember : contains
  Workspace ||--o{ Folder : groups
  Folder ||--o{ Project : contains
  Workspace ||--o{ Project : owns
  Project ||--o{ Section : has
  Project ||--o{ Task : contains
  Section ||--o{ Task : holds
  Task ||--o{ Subtask : breaks_down
  Task ||--o{ Comment : discusses
  Task ||--o{ Attachment : attaches
  Task ||--o{ ActivityLog : audits
  Workspace ||--o{ DailyUpdate : tracks
  Workspace ||--o{ Channel : hosts
  Channel ||--o{ Message : contains
  Workspace ||--o{ Meeting : schedules
  Meeting ||--o{ MeetingParticipant : includes
  Meeting ||--o{ MeetingActionItem : outputs
  User ||--o{ InboxItem : receives
  Workspace ||--o{ Integration : connects
  Workspace ||--o{ WebhookEndpoint : dispatches
  WebhookEndpoint ||--o{ WebhookDelivery : logs
  Workspace ||--o{ ApiKey : authenticates
```

---

## 7. Deep Cross-Module Workflows

1. **Personal + Team Unified Space**: On signup, every user automatically receives a `PERSONAL` workspace (solo mode). Creating or joining a `TEAM` workspace switches context across all modules without logging out.
2. **TL Task Assignment → Review Loop**:
   - `TEAM_LEAD` assigns a task → sets `assignedById` & `assigneeId` → generates `ASSIGNMENT` `InboxItem` + Socket.IO push + `ActivityLog` entry + optional system message in the project's linked chat channel + outbound webhook `task.assigned`.
   - `MEMBER` clicks **Submit for Review** → sets `status = IN_REVIEW` → notifies `reviewerId` / TL in `Inbox` (`REVIEW`).
   - `TEAM_LEAD` clicks **Approve** (`DONE`) or **Request Changes** (`IN_PROGRESS` + required note) → notifies assignee immediately.
3. **Day-to-Day Standups / Updates**:
   - Structured check-in (`yesterday`, `today`, `blockers`, `mood`, linked tasks) → aggregated into the Team Updates feed, TL Dashboard, and Analytics standup completion rate.
4. **Meetings → Tasks**:
   - Scheduling a meeting adds it to the unified **Calendar**, creates `MEETING` `InboxItem`s for participants, and offers a real-time **Meeting Room** (WebRTC SDP/ICE signaling over Socket.IO, live agenda, collaborative notes).
   - Every **Action Item** supports **1-click Convert to Task**, directly linking `MeetingActionItem.taskId` → `Task.id` inside the chosen project and notifying the assignee!
5. **Chat → Tasks**:
   - Real-time channels (`#general`, auto-linked `#project-*` channels, team channels, DMs) support typing indicators, presence, reactions, reply threads, and **1-click "Create Task from Message"** or `#task` reference chips.
6. **Split-Pane Inbox**:
   - Unified actionable stream (`ALL`, `UNREAD`, `MENTION`, `ASSIGNMENT`, `REVIEW`, `OVERDUE`, `COMMENT`, `MEETING`) with inline reply, mark done, approve/reject review, and jump-to-task actions.
7. **Integrations & Outbound Webhook Engine**:
   - Connectors for GitHub, Slack, Google Calendar, Jira, Linear, Microsoft Teams, plus Custom Webhooks and Workspace API keys.
   - Inbound webhook route `POST /api/v1/webhooks/inbound/:provider/:workspaceId` verifies connector tokens and records events into the workspace activity/inbox stream.
   - Outbound webhook dispatcher sends HMAC-SHA256 signed JSON payloads on domain events with full delivery history and a **Test Ping** action.

---

## 8. REST API Surface (`/api/v1`)

| Domain | Endpoints |
| :--- | :--- |
| **Auth** | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me`, `PATCH /auth/me`, `POST /auth/change-password` |
| **Workspaces** | `GET /workspaces`, `POST /workspaces`, `GET /workspaces/:wid`, `PATCH /workspaces/:wid`, `POST /workspaces/:wid/invites`, `POST /invites/:code/accept` |
| **Members & Teams** | `GET /workspaces/:wid/members`, `PATCH /workspaces/:wid/members/:mid/role`, `DELETE /workspaces/:wid/members/:mid`, `GET/POST /workspaces/:wid/teams`, `POST/DELETE /workspaces/:wid/teams/:tid/members` |
| **Folders & Projects** | `GET/POST/PATCH/DELETE /workspaces/:wid/folders`, `GET/POST/PATCH/DELETE /workspaces/:wid/projects`, `GET/POST /workspaces/:wid/projects/:pid/sections` |
| **Tasks** | `GET/POST /workspaces/:wid/tasks`, `GET/PATCH/DELETE /workspaces/:wid/tasks/:tid`, `POST /tasks/:tid/submit-review`, `POST /tasks/:tid/review`, `POST /tasks/:tid/move`, `POST/PATCH/DELETE /tasks/:tid/subtasks`, `POST /tasks/:tid/comments`, `POST /tasks/:tid/attachments`, `GET /attachments/:aid/download` |
| **Daily Updates** | `GET/POST /workspaces/:wid/updates`, `GET /workspaces/:wid/updates/summary` |
| **Calendar** | `GET /workspaces/:wid/calendar?from=&to=` (aggregates tasks + milestones + meetings) |
| **Inbox** | `GET /workspaces/:wid/inbox`, `PATCH /inbox/:id/read`, `POST /workspaces/:wid/inbox/read-all`, `PATCH /inbox/:id/archive` |
| **Chat** | `GET/POST /workspaces/:wid/channels`, `GET /channels/:cid/messages`, `POST /channels/:cid/messages`, `POST /messages/:mid/react`, `POST /messages/:mid/convert-task` |
| **Meetings** | `GET/POST /workspaces/:wid/meetings`, `GET/PATCH/DELETE /meetings/:mid`, `POST /meetings/:mid/action-items`, `POST /meetings/:mid/action-items/:aid/convert-task` |
| **Analytics** | `GET /workspaces/:wid/analytics/dashboard`, `GET /workspaces/:wid/analytics/detailed` |
| **Integrations** | `GET/POST/PATCH /workspaces/:wid/integrations`, `GET/POST/DELETE /workspaces/:wid/webhooks`, `POST /webhooks/:id/test`, `GET/POST/DELETE /workspaces/:wid/api-keys`, `POST /webhooks/inbound/:provider/:wid` |
| **Search & Health** | `GET /workspaces/:wid/search?q=`, `GET /health` |

---

## 9. Real-Time Socket.IO Events

Authenticated during handshake via JWT (`socket.handshake.auth.token`).

- **Rooms**: `workspace:{wid}`, `user:{uid}`, `channel:{cid}`, `meeting:{mid}`
- **Presence**: `presence:online`, `presence:update`
- **Chat**: `chat:join`, `chat:leave`, `chat:typing`, `chat:message`, `chat:reaction`
- **Tasks & Inbox**: `task:created`, `task:updated`, `task:deleted`, `inbox:new`, `update:created`
- **Meetings & WebRTC signaling**: `meeting:join`, `meeting:leave`, `meeting:participants`, `webrtc:offer`, `webrtc:answer`, `webrtc:ice`, `meeting:notes:update`, `meeting:action-item`

---

## 10. Production Scaling Path

1. **Realtime scaling**: Enable `docker compose --profile scale up` (Redis 7) and attach `@socket.io/redis-adapter`.
2. **File storage**: Replace `LocalStorageProvider` with `S3StorageProvider` (AWS S3 / Cloudflare R2 / MinIO) via presigned URLs.
3. **Background jobs**: Move webhook retries, overdue reminders, and email digests into BullMQ workers backed by Redis.
4. **Media scale**: Add a STUN/TURN server (`coturn`) or SFU (`LiveKit` / `mediasoup`) for >6-person video calls.
5. **Observability**: Add OpenTelemetry tracing, structured JSON logs (Pino), and Prometheus metrics.
