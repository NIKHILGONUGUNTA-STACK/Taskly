# Taskly v2 — Unified Individual & Team Workspace

Taskly is a full-stack productivity and team collaboration platform built for individuals, students, and engineering/product teams — uniting **tasks, hierarchical project folders, calendar, split-pane inbox, analytics, real-time team chat, WebRTC meetings, daily standup updates, RBAC (Owner / Admin / Team Lead / Member / Viewer), and integrations/webhooks** inside one clean blue-accented workspace.

> The original August 2025 Firebase prototype is preserved on the `main` branch. Version 2 lives on `feat/v2-workspace` with Firebase completely removed.

## Tech Stack

- **Monorepo**: `pnpm` workspaces (`apps/web`, `apps/api`, `packages/shared`)
- **Frontend (`apps/web`)**: React 18, TypeScript, Vite, Tailwind CSS, **shadcn/ui** (Radix UI primitives), **`react-icons`**, TanStack Query, React Router, Recharts, `@dnd-kit`, Socket.IO Client
- **Backend (`apps/api`)**: Node.js 22, Express, TypeScript, Prisma ORM, **PostgreSQL**, Socket.IO, custom **JWT auth** (access tokens + rotating SHA-256 hashed refresh tokens in HttpOnly cookies), Zod, Helmet, Rate Limiting, Multer file uploads
- **Shared (`packages/shared`)**: Single-source TypeScript types, enums, Zod DTO schemas, and the RBAC permission matrix
- **Docs**: Complete architecture, ERD, auth sequence, API contracts, and WebSocket events in [docs/SYSTEM_DESIGN.md](docs/SYSTEM_DESIGN.md)

## Quick Start

### 1. Prerequisites
- Node.js >= 20, `pnpm` >= 10
- PostgreSQL 16+ (or Docker Desktop to launch via `docker compose`)

### 2. Configure environment
```bash
cp .env.example apps/api/.env
# Optional: create apps/web/.env with VITE_API_URL & VITE_WS_URL
```

### 3. Start PostgreSQL (via Docker)
```bash
pnpm docker:up
```

### 4. Install dependencies, push schema & seed demo workspace
```bash
pnpm install
pnpm db:generate
pnpm db:push
pnpm db:seed
```

### 5. Run API + Web in dev mode
```bash
pnpm dev
```
- Web app: `http://localhost:5173`
- API server: `http://localhost:4000/api/v1/health`

## Seeded Demo Accounts (Password: `Taskly@123`)

| Role | Email | Purpose |
| :--- | :--- | :--- |
| **Owner** | `nikhil@taskly.dev` | Full workspace control, integrations, API keys |
| **Team Lead (TL)** | `ananya@taskly.dev` | Assigns tasks, reviews submissions, runs standups & meetings |
| **Admin** | `rohan@taskly.dev` | Manages members, roles, folders & webhooks |
| **Member** | `maya@taskly.dev` | Updates assigned tasks, submits for review, posts daily updates |
| **Viewer** | `sam@taskly.dev` | Read-only stakeholder view |

## Documentation

- [docs/SYSTEM_DESIGN.md](docs/SYSTEM_DESIGN.md) — Architecture, Mermaid diagrams, ERD, RBAC matrix, JWT rotation flow, REST/WebSocket specifications, and scaling path.
- [docs/PRODUCT_ARCHITECTURE_AND_ROADMAP.md](docs/PRODUCT_ARCHITECTURE_AND_ROADMAP.md) — 14-area gap audit, 6-layer interconnected product flow (supporting both Individual & Team modes), and the complete Phase 0 → Phase 6 build roadmap.
