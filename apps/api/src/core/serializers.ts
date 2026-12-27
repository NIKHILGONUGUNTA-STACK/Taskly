import type { Prisma } from "@prisma/client";

export const userSummarySelect = {
  id: true,
  name: true,
  email: true,
  username: true,
  jobTitle: true,
  bio: true,
  githubUsername: true,
  invitePrivacy: true,
  avatarUrl: true,
  avatarColor: true,
  timezone: true,
  emailVerifiedAt: true,
  authProvider: true,
} satisfies Prisma.UserSelect;

export const taskInclude = {
  project: { select: { id: true, name: true, key: true, color: true } },
  assignee: { select: userSummarySelect },
  assignedBy: { select: userSummarySelect },
  reviewer: { select: userSummarySelect },
  _count: { select: { subtasks: true, comments: true, attachments: true, links: true } },
  subtasks: { select: { isCompleted: true } },
  blockedBy: { select: { dependsOn: { select: { status: true } } } },
} satisfies Prisma.TaskInclude;

export type TaskWithIncludes = Prisma.TaskGetPayload<{ include: typeof taskInclude }>;

export function serializeTask(t: TaskWithIncludes) {
  return {
    id: t.id,
    code: t.code,
    workspaceId: t.workspaceId,
    projectId: t.projectId,
    sectionId: t.sectionId,
    milestoneId: t.milestoneId,
    title: t.title,
    description: t.description,
    status: t.status,
    priority: t.priority,
    position: t.position,
    startDate: t.startDate?.toISOString() ?? null,
    dueDate: t.dueDate?.toISOString() ?? null,
    dueTime: t.dueTime,
    estimateHours: t.estimateHours,
    tags: t.tags,
    reviewNote: t.reviewNote,
    completedAt: t.completedAt?.toISOString() ?? null,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
    project: t.project,
    assignee: t.assignee,
    assignedBy: t.assignedBy,
    reviewer: t.reviewer,
    subtaskCount: t._count.subtasks,
    subtaskDoneCount: t.subtasks.filter((s) => s.isCompleted).length,
    commentCount: t._count.comments,
    attachmentCount: t._count.attachments,
    linkCount: t._count.links,
    blockedCount: t.blockedBy.filter((d) => d.dependsOn.status !== "DONE").length,
  };
}

export function isTaskOverdue(t: { status: string; dueDate: Date | null }): boolean {
  if (!t.dueDate || t.status === "DONE") return false;
  const endOfDue = new Date(t.dueDate);
  endOfDue.setHours(23, 59, 59, 999);
  return endOfDue.getTime() < Date.now();
}
