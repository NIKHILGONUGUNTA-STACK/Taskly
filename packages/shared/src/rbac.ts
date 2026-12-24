import type { WorkspaceRole } from "./enums.js";

export type Permission =
  | "workspace:delete"
  | "workspace:update"
  | "members:manage"
  | "members:invite"
  | "integrations:manage"
  | "teams:manage"
  | "folders:manage"
  | "projects:manage"
  | "tasks:assign_any"
  | "tasks:review"
  | "tasks:create"
  | "tasks:edit_own"
  | "tasks:delete_any"
  | "updates:post"
  | "chat:send"
  | "meetings:create"
  | "meetings:join"
  | "workspace:read";

export const ROLE_RANK: Record<WorkspaceRole, number> = {
  VIEWER: 1,
  MEMBER: 2,
  TEAM_LEAD: 3,
  ADMIN: 4,
  OWNER: 5,
};

export const ROLE_PERMISSIONS: Record<WorkspaceRole, ReadonlyArray<Permission>> = {
  OWNER: [
    "workspace:delete",
    "workspace:update",
    "members:manage",
    "members:invite",
    "integrations:manage",
    "teams:manage",
    "folders:manage",
    "projects:manage",
    "tasks:assign_any",
    "tasks:review",
    "tasks:create",
    "tasks:edit_own",
    "tasks:delete_any",
    "updates:post",
    "chat:send",
    "meetings:create",
    "meetings:join",
    "workspace:read",
  ],
  ADMIN: [
    "workspace:update",
    "members:manage",
    "members:invite",
    "integrations:manage",
    "teams:manage",
    "folders:manage",
    "projects:manage",
    "tasks:assign_any",
    "tasks:review",
    "tasks:create",
    "tasks:edit_own",
    "tasks:delete_any",
    "updates:post",
    "chat:send",
    "meetings:create",
    "meetings:join",
    "workspace:read",
  ],
  TEAM_LEAD: [
    "members:invite",
    "teams:manage",
    "folders:manage",
    "projects:manage",
    "tasks:assign_any",
    "tasks:review",
    "tasks:create",
    "tasks:edit_own",
    "tasks:delete_any",
    "updates:post",
    "chat:send",
    "meetings:create",
    "meetings:join",
    "workspace:read",
  ],
  MEMBER: [
    "tasks:create",
    "tasks:edit_own",
    "updates:post",
    "chat:send",
    "meetings:create",
    "meetings:join",
    "workspace:read",
  ],
  VIEWER: ["workspace:read"],
};

export function hasPermission(role: WorkspaceRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function hasMinRole(role: WorkspaceRole, minRole: WorkspaceRole): boolean {
  return ROLE_RANK[role] >= ROLE_RANK[minRole];
}

export const ROLE_LABELS: Record<WorkspaceRole, string> = {
  OWNER: "Owner",
  ADMIN: "Admin",
  TEAM_LEAD: "Team Lead (TL)",
  MEMBER: "Member",
  VIEWER: "Viewer",
};
