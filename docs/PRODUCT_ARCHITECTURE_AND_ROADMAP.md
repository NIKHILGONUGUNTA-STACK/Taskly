# Taskly — Complete Product Architecture, 6-Layer Flow & Phased Build Roadmap

Taskly is a unified productivity and collaboration workspace designed so **individuals (solo users & students)** and **teams (startups, engineering & product orgs)** run inside **one connected platform**.

- **Original August 2025 Firebase prototype**: preserved untouched on `main`.
- **Upgraded v2 foundation**: lives on `feat/v2-workspace` (React + shadcn/ui + `react-icons` + Node.js + Express + Prisma + PostgreSQL + custom JWT + Socket.IO).
- **Technical design reference**: see [SYSTEM_DESIGN.md](./SYSTEM_DESIGN.md).

---

## 1. Capability Gap Audit (Target Architecture vs. Current v2 Baseline)

This matrix maps all 14 core capability areas honestly against what is **already implemented on `feat/v2-workspace`** versus **what remains to reach complete product maturity**.

| Area | Priority | Current v2 Baseline (Done) | Missing / Remaining Capabilities |
| :--- | :---: | :--- | :--- |
| **Identity** | Critical | Email/password register & login, bcrypt (cost 12), HS256 JWT access tokens (`15m`), rotating SHA-256 hashed refresh tokens in HttpOnly cookies with reuse detection, profile edit, password change | OAuth (Google / GitHub SSO), email verification, forgot-password / account recovery flow, active session management UI (revoke devices) |
| **Workspace** | Critical | Auto-provisioned `PERSONAL` workspace on signup, create/switch `TEAM` workspaces, invite codes & join flow, workspace rename/description | Ownership transfer, workspace archive/delete UI, workspace logo upload, onboarding wizard (Solo vs Team presets) |
| **Authorization** | Critical | Workspace RBAC matrix (`OWNER`, `ADMIN`, `TEAM_LEAD`, `MEMBER`, `VIEWER`) enforced server-side & in UI | Project-level / private-project ACLs, resource-level sharing (guest links, viewer-restricted channels), team-scoped assignment permissions |
| **Task Lifecycle** | Critical | Auto-keyed codes (`DS-1`), statuses (`BACKLOG` → `DONE` / `BLOCKED`), priorities, Kanban DnD, subtasks, TL assign & `IN_REVIEW` approve/reject loop | Strict state-transition validation rules (configurable per project), task **dependencies** (`blocks` / `blocked_by`), recurring tasks, custom statuses & custom fields, task templates |
| **Collaboration** | High | Comments, file attachments (Multer + pluggable storage), activity log, project-linked real-time chat channels, reactions, typing indicators, chat→task conversion | `@mentions` autocomplete + parsing into inbox notifications, threaded message replies UI, rich-text/Markdown editor, emoji picker, direct messages (1:1 DM creation UI), collaborative docs/wiki |
| **Notifications** | High | Real-time Socket.IO `inbox:new`, unified split-pane Inbox (`ALL`, `UNREAD`, `REVIEW`, `ASSIGNMENT`, `OVERDUE`, `COMMENT`, `MEETING`), archive & mark-all-read | Transactional **email** notifications (SMTP/Resend), scheduled due-date **reminders** worker, per-user notification **preferences** (in-app vs email vs quiet hours), digest summaries, browser push |
| **Project Planning** | High | Hierarchical `Folder → Project → Section`, project lead/team links, progress %, due dates, auto-created project channel | **Milestones**, **Objectives / OKRs** (goals linked to projects/tasks), **Project Health** manual + computed RAG (`ON_TRACK` / `AT_RISK` / `OFF_TRACK`), sprint/cycle planning, nested subfolders UI |
| **Views** | High | Project Kanban Board (DnD), Project List View, My Tasks scopes (`Mine`, `All`, `Today`, `Overdue`), Month Calendar | **Timeline / Gantt** view (with dependency arrows), Week & Day Calendar views, drag-to-reschedule on Calendar, Table/Spreadsheet inline-edit view, personal Today focus view / Pomodoro |
| **Search** | High | `Ctrl+K` global command palette searching tasks, projects, members, meetings, and chat messages | Multi-facet **filters** (status, priority, assignee, tag, due window, project), **saved views / custom filter presets**, keyboard navigation inside command palette, recent items & quick actions |
| **Meetings** | High | Schedule meetings with agenda & participants, Calendar & Inbox sync, Socket.IO room & WebRTC signaling relay, live collaborative notes, action items → 1-click Task conversion | Full browser **WebRTC audio/video/screen-share UI** (`RTCPeerConnection` + STUN/TURN config), RSVP responses, recurring meetings, meeting templates, post-meeting summary broadcast to linked chat |
| **Automation** | High | Internal event hooks wired for outbound webhooks and Inbox items | User-configurable **Automation Rules engine** (`Trigger → Condition → Action`), **recurring tasks** scheduler (daily/weekly/monthly/cron), auto-overdue escalation worker, SLA alerts |
| **Reporting** | High | Dashboard velocity chart, Project Statistic ring, detailed status breakdown, 7-day standup chart, workload per member, on-time %, project health bars | Date-range & project/team filters, burndown/burnup sprint charts, **individual focus & streak reports**, CSV/PDF export, scheduled executive email reports |
| **Integrations** | Later | Connector catalog (GitHub, Slack, Google Calendar, Jira, Linear, MS Teams, Custom Webhook), HMAC-SHA256 outbound webhooks + delivery logs, inbound webhook endpoint, hashed API keys | Live OAuth handshakes for GitHub/Google/Slack, automatic PR→task status sync parser, two-way Google Calendar iCal/API sync, retry queue with exponential backoff |
| **Administration** | High | Member list, role dropdowns, invite code generation, API keys, webhooks | Workspace-level **Audit Log viewer** (filterable by actor/action/date + export), member deactivation/removal UI, security policies (password rules, session TTL), storage quota & usage panel |

---

## 2. Complete Taskly Product Flow — 6 Interconnected Layers

Taskly operates on **one unified relational graph** supporting **two seamless modes** with the exact same architecture:
- **Individual Mode (`PERSONAL` workspace)**: Auto-created on signup. You own everything privately — zero team clutter required. Tasks, folders, calendar, daily notes/updates, reminders, focus mode, and personal productivity analytics all work solo out of the box.
- **Team Mode (`TEAM` workspace)**: Create or join via invite code. Unlocks Teams, RBAC roles (`OWNER` / `ADMIN` / `TEAM_LEAD` / `MEMBER` / `VIEWER`), TL task assignment & review approval, team standups, shared chat channels, live meetings, and workload/admin visibility.

```mermaid
flowchart TB
  L1["Layer 1: Identity & Workspace Management\n(Who are you? Personal vs Team workspace?)"]
  L2["Layer 2: Organization & Team Management\n(Who works together? Roles, Teams & Access?)"]
  L3["Layer 3: Work & Project Management\n(Folders, Projects, Milestones, Tasks, Dependencies)"]
  L4["Layer 4: Collaboration & Communication\n(Inbox, Chat, @Mentions, Comments, Meetings, Standups)"]
  L5["Layer 5: Scheduling & Automation\n(Calendar, Timeline, Reminders, Rules, Recurring Tasks)"]
  L6["Layer 6: Analytics, Visibility & Governance\n(Dashboards, Velocity, Workload, Health, Audit Logs)"]

  L1 --> L2 --> L3 --> L4 --> L5 --> L6
  L4 -. "convert message / action item to task" .-> L3
  L5 -. "auto-update status / remind / escalate" .-> L4
  L6 -. "rebalance workload / flag overdue risk" .-> L3
```

### Layer 1 — Identity & Workspace Management
*Question answered: Who are you? Which personal or team workspace are you inside?*
- Register/Login (JWT + rotating refresh tokens, later OAuth + account recovery).
- Automatic provisioning of a private **Personal Workspace** (Individual mode works immediately).
- Create or join **Team Workspaces** via invite codes; switch instantaneously from the top-left switcher without re-authenticating.

### Layer 2 — Organization & Team Management
*Question answered: Who works together? What can each person access?*
- Define Teams (e.g. Core Engineering, Design, Growth) with designated Team Leads (TLs).
- Enforce workspace-level RBAC (`OWNER`, `ADMIN`, `TEAM_LEAD`, `MEMBER`, `VIEWER`) plus future project-level ACLs (public vs private projects).
- Manage member lifecycle (invite, assign role, deactivate, remove, transfer ownership) and track every privileged action in Audit Logs.

### Layer 3 — Work & Project Management
*Question answered: What needs to be done? Who owns it? When is it due?*
- Hierarchy: `Workspace → Folder → Project → Milestone / Objective → Section → Task → Subtask`.
- Strict Task Lifecycle with TL assignment and review loop:
  - `BACKLOG → TODO → IN_PROGRESS → IN_REVIEW → DONE` (plus `BLOCKED` and dependency links).
- Multiple views over the **same** live tasks: **List**, **Kanban Board**, **My Tasks**, **Calendar**, **Timeline/Gantt**, and **Saved Filter Views**.
- Individual users use this exact layer privately without TL review gates blocking solo completion.

### Layer 4 — Collaboration & Communication
*Question answered: How do people coordinate and resolve work together?*
- Split-pane **Action Inbox** unifying assignments, TL reviews, `@mentions`, comments, overdue alerts, and meeting invites.
- Real-time **Chat** (`#general`, auto-linked `#project-*`, team channels, 1:1 DMs) with **1-click Message → Task** creation.
- **Task Threads** (comments, `@mentions`, file attachments, activity history).
- **Daily Updates (Standups)** linking completed/active tasks and surfacing blockers.
- **Meetings** with agenda, attendees, live notes, and **1-click Action Item → Task** conversion.

### Layer 5 — Scheduling & Automation
*Question answered: When does work happen? What runs automatically?*
- Unified **Calendar** and **Timeline/Gantt** aggregating task due dates, milestones, and meetings.
- **Reminders & Notification Preferences** (in-app, scheduled email digests, quiet hours).
- **Automation Rules Engine** (`Trigger → Condition → Action`), e.g.:
  - *When* a PR merges or all subtasks complete → *Move* task to `IN_REVIEW` and *Notify* TL.
  - *When* task stays `BLOCKED` > 24h → *Alert* channel & Team Lead.
  - *Every* Monday 9 AM → *Create* recurring sprint-triage task.
- Background job scheduler (BullMQ + Redis or Postgres-backed cron worker).

### Layer 6 — Analytics, Visibility & Governance
*Question answered: What is happening? What is delayed? What needs attention?*
- **Dashboard Pulse**: Task progress velocity, completion donut, featured project health, today's focus list, standup check-in count.
- **Detailed Reporting**: Workload per member, overdue risk, on-time delivery %, burndown/burnup, individual focus streaks, CSV/PDF export.
- **Administration & Audit**: Filterable workspace audit log, security settings, API keys, webhooks & delivery logs.

---

## 3. End-to-End Connected User Journeys

### A. Individual (Solo / Student) Flow
1. Sign up → lands inside auto-created **Personal Space** (`OWNER` role).
2. Creates Folders (e.g. *University*, *Side Projects*, *Personal*).
3. Adds tasks with due dates, subtasks, tags, and attachments — marks tasks `DONE` directly (no review gate required).
4. Views **Today** + **Calendar** + **Timeline** to time-block the week.
5. Sets **reminders** & **recurring tasks** (e.g. weekly review every Sunday).
6. Checks personal **Analytics** (completion trend, overdue count, weekly streak).
7. Later creates a **Team Workspace** anytime for a group project or startup without losing personal data.

### B. Team / Organization Flow (with TL Workflow)
1. **Owner** creates a Team Workspace, configures teams & roles (`ADMIN`, `TEAM_LEAD`, `MEMBER`, `VIEWER`).
2. **Team Lead** creates a Folder → Project (auto-creates linked `#project` chat channel), defines Milestones & Objectives, and assigns tasks with priorities & due dates.
3. **Member** receives live Socket.IO + Inbox notification (`ASSIGNMENT`), works in Kanban/List view, checks off subtasks, attaches files, discusses in task comments or `#project` chat, and posts a **Daily Update**.
4. **Member** clicks **Submit for Review** → status becomes `IN_REVIEW` → TL receives Inbox item (`REVIEW`).
5. **Team Lead** reviews inline from Inbox or Task Drawer → **Approve** (`DONE`) or **Request Changes** (`IN_PROGRESS` + note).
6. **Team Sync Meeting** runs with agenda & live notes → Action Items convert in 1 click into tracked Project Tasks.
7. **Automation Rules** handle recurring standup reminders, overdue escalations, and outbound webhook pings.
8. **Admin / Owner** monitors **Analytics**, **Project Health**, and **Audit Logs** to keep delivery on track.

---

## 4. Phase-by-Phase Build Roadmap

We will execute strictly phase by phase, verifying typechecks, DB migrations, API contracts, and live UI at the end of every phase.

### Phase 0 — Foundation & Migration *(Completed on `feat/v2-workspace`)*
- Remove Firebase, legacy vanilla scripts, empty stubs, and broken assets.
- Establish `pnpm` monorepo (`packages/shared`, `apps/api`, `apps/web`), PostgreSQL Prisma schema, custom JWT + rotating refresh tokens, RBAC matrix, Socket.IO real-time server, core UI shell with shadcn/ui + `react-icons`, restored original landing page, and baseline modules.

### Phase 1 — Production Hardening of Layers 1 & 2 (Identity, Workspaces, RBAC, Admin)
**Goal**: Complete Critical gaps in Identity, Workspace, Authorization, and Administration.
- Configure live PostgreSQL `.env`, push schema, seed & run full end-to-end API + UI smoke tests.
- Add **forgot/reset password** (token table + email adapter interface) and **email verification**.
- Add **OAuth SSO** (Google + GitHub login/link behind env flags).
- Add **Active Sessions UI** (list & revoke refresh token families / devices).
- Add **Workspace Onboarding Wizard** (choose Solo vs Team template on first signup) + workspace settings (ownership transfer, archive/delete).
- Add **Project-level ACLs** (Public vs Private projects, explicit project members).
- Build **Administration & Audit Log viewer** (`GET /workspaces/:wid/audit-logs` with actor/action/date filters & CSV export) + member deactivation/removal UI.

### Phase 2 — Deep Work & Project Planning (Layer 3 + Views + Search)
**Goal**: Make task execution and planning genuinely Linear/ClickUp-grade for both solo and team users.
- Add **Task Dependencies** (`TaskDependency` join table: `BLOCKS` / `BLOCKED_BY` with cycle check) + visual warnings.
- Enforce **strict status-transition validation** (solo workspaces allow direct `TODO → DONE`; team projects support optional required `IN_REVIEW`).
- Add **Milestones & Objectives (OKRs)** (`Milestone`, `Objective`, `KeyResult`) linked to projects and tasks, plus **Project Health** (`ON_TRACK` / `AT_RISK` / `OFF_TRACK` + auto score).
- Add **Custom Fields / Task Templates** & **nested Subfolders**.
- Build **Timeline / Gantt view** (horizontal bars, milestones, dependency indicators) + **Week/Day Calendar views** with drag-to-reschedule.
- Upgrade **Global Search & Saved Views**: multi-facet filters (status, priority, assignee, tags, due range, project) + `SavedView` persistence per user/workspace.
- Add **Solo Mode Focus Timer** (Pomodoro / Today focus queue).

### Phase 3 — Rich Collaboration & Notifications (Layer 4)
**Goal**: Close all Collaboration, Meeting, and Notification gaps.
- Add **`@mentions`** parser + autocomplete dropdown in task comments, chat, and daily updates → generates `MENTION` Inbox items.
- Add **threaded replies UI** in Chat, **1:1 Direct Message creation**, unread badges per channel, and **Markdown** rendering.
- Build full **WebRTC Meeting Room UI** (`RTCPeerConnection` mesh for small rooms with mic/cam/screen-share toggle + configurable STUN/TURN) + RSVP buttons + post-meeting summary posted to linked channel.
- Add **Notification Preferences** (`NotificationPreference` model: per-event in-app vs email vs quiet hours) + **Email & Reminder dispatcher** (Nodemailer/SMTP/Resend adapter + scheduled due-date reminder runner).
- Add route-level code-splitting in Vite (`React.lazy`) to trim the production bundle below 500 kB per chunk.

### Phase 4 — Scheduling & Automation Engine (Layer 5)
**Goal**: Turn Taskly from a passive tracker into an active workflow engine.
- Add **Recurring Tasks** (`RecurrenceRule`: daily, weekdays, weekly, monthly, custom cron) materialized automatically by a scheduler worker.
- Build **Automation Rules Engine** (`AutomationRule` + `AutomationRun` log table):
  - Triggers: `task.created`, `task.status_changed`, `task.overdue`, `subtasks.completed`, `update.missing`, `meeting.ended`.
  - Conditions: priority, tag, project, role, status.
  - Actions: assign user/TL, change status, add tag, send Inbox notification, post to Chat channel, fire webhook.
- Add visual **Automation Builder UI** inside Projects & Workspace Settings with run history & enable/disable toggles.
- Add **BullMQ + Redis** (optional scale profile) or Postgres-backed job worker for reliable retries and scheduled overdue escalations.

### Phase 5 — Reporting, Visibility & Export (Layer 6)
**Goal**: Give individuals, Team Leads, and Owners crisp decision-making visibility.
- Add **date-range, team, and project filters** across Analytics.
- Add **Sprint Burndown / Burnup** charts, cycle-time metrics (time in `IN_PROGRESS` / `IN_REVIEW`), and **Individual Productivity & Focus Streaks** report.
- Add **CSV / JSON / printable PDF export** for tasks, analytics summaries, and audit logs.
- Add optional **scheduled weekly digest email** for Owners, Team Leads, and Solo users.

### Phase 6 — Deep External Integrations *(Later)*
**Goal**: Complete live bidirectional ecosystem connectors.
- **GitHub OAuth + PR sync**: parse PR branch/title task keys (`API-12`) to auto-link PRs and transition task status on merge.
- **Google Calendar OAuth**: two-way meeting & due-date sync + iCal feed URL.
- **Slack / MS Teams OAuth**: slash commands (`/taskly create ...`), interactive approve buttons, standup channel digests.
- **Jira / Linear importer**: one-time CSV/API project migration wizard.
- **Webhook retry queue** with exponential backoff, signature verification docs, and rate-limited public REST API powered by existing hashed API keys.

---

## 5. Recommended Next Step

Before starting **Phase 1**:
1. Configure `apps/api/.env` with your PostgreSQL 18 credentials and push/seed the database (`pnpm db:push && pnpm db:seed`).
2. Confirm whether you want to proceed **strictly in order (Phase 1 → Phase 2 → ...)** or prioritize any specific phase first (e.g., Phase 1 Auth/Admin + Phase 2 Dependencies/Timeline/Saved Views).
