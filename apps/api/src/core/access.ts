import { prisma } from "../config/prisma.js";
import { AppError } from "./errors.js";
import { emitToUser, emitToWorkspace } from "../realtime/socket.js";

export function isWorkspaceAdmin(role?: string | null): boolean {
  return role === "OWNER" || role === "ADMIN";
}

/** Owners, Admins, and Team Leads can view all workspace tasks; Members/Viewers only see their own. */
export function canViewAllTasks(role?: string | null): boolean {
  return role === "OWNER" || role === "ADMIN" || role === "TEAM_LEAD";
}

export function getTaskVisibilityWhere(userId: string, role?: string | null) {
  if (canViewAllTasks(role)) return {};
  return {
    OR: [
      { assigneeId: userId },
      { assignedById: userId },
      { reviewerId: userId },
    ],
  };
}

export function assertTaskVisibility(
  task: {
    assigneeId: string | null;
    assignedById: string | null;
    reviewerId?: string | null;
  },
  userId: string,
  role?: string | null
) {
  if (canViewAllTasks(role)) return;
  if (
    task.assigneeId === userId ||
    task.assignedById === userId ||
    task.reviewerId === userId
  ) {
    return;
  }
  throw AppError.forbidden("You can only view or modify tasks assigned to you");
}

export function getProjectAccessWhere(
  workspaceId: string,
  userId: string,
  role?: string | null
) {
  if (isWorkspaceAdmin(role)) {
    return { workspaceId };
  }
  return {
    workspaceId,
    OR: [
      { isPrivate: false },
      { leadId: userId },
      { members: { some: { userId } } },
    ],
  };
}

export async function getAccessibleProjectIds(
  workspaceId: string,
  userId: string,
  role?: string | null
): Promise<string[]> {
  const rows = await prisma.project.findMany({
    where: getProjectAccessWhere(workspaceId, userId, role),
    select: { id: true },
  });
  return rows.map((r) => r.id);
}

export async function getAccessibleChannelIds(
  workspaceId: string,
  userId: string,
  role?: string | null
): Promise<string[]> {
  const admin = isWorkspaceAdmin(role);
  const rows = await prisma.channel.findMany({
    where: {
      workspaceId,
      OR: [
        { type: { not: "DM" }, isPrivate: false },
        { type: "DM", members: { some: { userId } } },
        ...(admin
          ? [{ type: { not: "DM" as const }, isPrivate: true }]
          : [
              {
                type: { not: "DM" as const },
                isPrivate: true,
                members: { some: { userId } },
              },
            ]),
      ],
    },
    select: { id: true },
  });
  return rows.map((r) => r.id);
}

export async function assertProjectAccess(
  workspaceId: string,
  projectId: string,
  userId: string,
  role?: string | null
) {
  const project = await prisma.project.findFirst({
    where: { id: projectId, workspaceId },
  });
  if (!project) throw AppError.notFound("Space not found");
  if (project.isPrivate && !isWorkspaceAdmin(role) && project.leadId !== userId) {
    const member = await prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId } },
    });
    if (!member) {
      throw AppError.forbidden("You do not have access to this private space");
    }
  }
  return project;
}

export async function assertChannelAccess(
  workspaceId: string,
  channelId: string,
  userId: string,
  role?: string | null
) {
  const channel = await prisma.channel.findFirst({
    where: { id: channelId, workspaceId },
  });
  if (!channel) throw AppError.notFound("Channel not found");
  if (channel.type === "DM" || (channel.isPrivate && !isWorkspaceAdmin(role))) {
    const chMember = await prisma.channelMember.findUnique({
      where: { channelId_userId: { channelId: channel.id, userId } },
    });
    if (!chMember) {
      throw AppError.forbidden("You do not have access to this channel");
    }
  }
  return channel;
}

/**
 * Emit a realtime event to the workspace room if the project is public,
 * or only to authorized users (Owners, Admins, project lead, ProjectMembers)
 * if the project is private.
 */
export async function emitToProjectAudience(
  workspaceId: string,
  projectId: string,
  event: string,
  payload: unknown
) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      isPrivate: true,
      leadId: true,
      members: { select: { userId: true } },
    },
  });
  if (!project || !project.isPrivate) {
    emitToWorkspace(workspaceId, event, payload);
    return;
  }

  const admins = await prisma.workspaceMember.findMany({
    where: { workspaceId, role: { in: ["OWNER", "ADMIN"] } },
    select: { userId: true },
  });
  const audience = new Set<string>();
  for (const a of admins) audience.add(a.userId);
  if (project.leadId) audience.add(project.leadId);
  for (const m of project.members) audience.add(m.userId);
  for (const uid of audience) {
    emitToUser(uid, event, payload);
  }
}

/**
 * Emit a realtime task event ONLY to workspace Owners/Admins/Team Leads
 * plus the task's assignee, creator, and reviewer (never broadcasts to other members).
 */
export async function emitToTaskAudience(
  workspaceId: string,
  task: {
    assigneeId?: string | null;
    assignedById?: string | null;
    reviewerId?: string | null;
  },
  event: string,
  payload: unknown
) {
  const leads = await prisma.workspaceMember.findMany({
    where: {
      workspaceId,
      role: { in: ["OWNER", "ADMIN", "TEAM_LEAD"] },
    },
    select: { userId: true },
  });
  const audience = new Set<string>();
  for (const l of leads) audience.add(l.userId);
  if (task.assigneeId) audience.add(task.assigneeId);
  if (task.assignedById) audience.add(task.assignedById);
  if (task.reviewerId) audience.add(task.reviewerId);
  for (const uid of audience) {
    emitToUser(uid, event, payload);
  }
}
