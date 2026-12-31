import path from "path";
import { Router } from "express";
import multer from "multer";
import {
  createCommentSchema,
  createDependencySchema,
  createSubtaskSchema,
  createTaskLinkSchema,
  createTaskSchema,
  hasPermission,
  moveTaskSchema,
  reviewTaskSchema,
  submitReviewSchema,
  TASK_STATUSES,
  updateSubtaskSchema,
  updateTaskSchema,
} from "@taskly/shared";
import { allowedOrigins, env } from "../../config/env.js";
import { taskAssignedEmail } from "../../core/email-templates.js";
import { sendEmail } from "../../core/mailer.js";
import { prisma } from "../../config/prisma.js";
import {
  assertProjectAccess,
  assertTaskVisibility,
  canViewAllTasks,
  emitToTaskAudience,
  getAccessibleProjectIds,
  getTaskVisibilityWhere,
} from "../../core/access.js";
import { asyncHandler } from "../../core/async-handler.js";
import { AppError } from "../../core/errors.js";
import { parseOptionalDate } from "../../core/jwt.js";
import {
  serializeTask,
  taskInclude,
  userSummarySelect,
} from "../../core/serializers.js";
import { storageProvider } from "../../core/storage.js";
import { dispatchWebhookEvent } from "../../core/webhooks.js";
import {
  authenticate,
  requirePermission,
  requireWorkspaceMember,
  validateBody,
} from "../../middleware/index.js";
import { emitToUser } from "../../realtime/socket.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024 },
});

export const taskRouter = Router();
taskRouter.use(authenticate);

// List tasks in workspace with rich filters
taskRouter.get(
  "/:wid/tasks",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const { projectId, assigneeId, status, priority, search, scope } = req.query;
    const where: Record<string, unknown> = { workspaceId: req.workspaceId! };
    const andClauses: Record<string, unknown>[] = [];
    if (typeof projectId === "string" && projectId) where.projectId = projectId;
    if (typeof assigneeId === "string" && assigneeId) {
      if (canViewAllTasks(req.workspaceRole) || assigneeId === req.user!.id) {
        where.assigneeId = assigneeId;
      } else {
        // Non-leads cannot query another member's tasks via assigneeId filter
        return res.json([]);
      }
    }
    if (typeof status === "string" && status) where.status = status;
    if (typeof priority === "string" && priority) where.priority = priority;
    if (scope === "mine") where.assigneeId = req.user!.id;
    if (scope === "today") {
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      const end = new Date();
      end.setHours(23, 59, 59, 999);
      where.dueDate = { gte: start, lte: end };
    }
    if (scope === "overdue") {
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      where.dueDate = { lt: start };
      where.status = { not: "DONE" };
    }
    if (typeof search === "string" && search.trim()) {
      andClauses.push({
        OR: [
          { title: { contains: search.trim(), mode: "insensitive" } },
          { code: { contains: search.trim(), mode: "insensitive" } },
          { description: { contains: search.trim(), mode: "insensitive" } },
        ],
      });
    }

    // Strict member isolation: only Owners, Admins, and Team Leads see everyone's tasks
    const visWhere = getTaskVisibilityWhere(req.user!.id, req.workspaceRole);
    if (Object.keys(visWhere).length > 0) {
      andClauses.push(visWhere);
    }
    if (andClauses.length > 0) {
      where.AND = andClauses;
    }

    const isAdminOrOwner = req.workspaceRole === "OWNER" || req.workspaceRole === "ADMIN";
    if (!isAdminOrOwner) {
      where.project = {
        OR: [
          { isPrivate: false },
          { leadId: req.user!.id },
          { members: { some: { userId: req.user!.id } } },
        ],
      };
    }

    const tasks = await prisma.task.findMany({
      where,
      include: taskInclude,
      orderBy: [{ position: "asc" }, { createdAt: "desc" }],
    });
    res.json(tasks.map(serializeTask));
  })
);

// Create task (enforces RBAC: only TL/Admin/Owner can assign to other users)
taskRouter.post(
  "/:wid/tasks",
  requireWorkspaceMember,
  requirePermission("tasks:create"),
  validateBody(createTaskSchema),
  asyncHandler(async (req, res) => {
    const data = req.body;
    const canAssignAny = hasPermission(req.workspaceRole!, "tasks:assign_any");
    const targetAssignee = data.assigneeId ?? req.user!.id;

    if (targetAssignee !== req.user!.id && !canAssignAny) {
      throw AppError.forbidden("Only Team Leads, Admins, or Owners can assign tasks to other members");
    }

    await assertProjectAccess(
      req.workspaceId!,
      data.projectId,
      req.user!.id,
      req.workspaceRole
    );

    const project = await prisma.$transaction(async (tx) => {
      const p = await tx.project.findFirst({
        where: { id: data.projectId, workspaceId: req.workspaceId! },
      });
      if (!p) throw AppError.notFound("Project not found in this workspace");
      return tx.project.update({
        where: { id: p.id },
        data: { taskSeq: { increment: 1 } },
      });
    });

    const code = `${project.key}-${project.taskSeq}`;
    const task = await prisma.task.create({
      data: {
        workspaceId: req.workspaceId!,
        projectId: project.id,
        sectionId: data.sectionId ?? null,
        code,
        title: data.title,
        description: data.description ?? null,
        status: data.status,
        priority: data.priority,
        assigneeId: targetAssignee,
        assignedById: req.user!.id,
        reviewerId: data.reviewerId ?? project.leadId ?? null,
        startDate: parseOptionalDate(data.startDate),
        dueDate: parseOptionalDate(data.dueDate),
        dueTime: data.dueTime ?? null,
        estimateHours: data.estimateHours ?? null,
        tags: data.tags ?? [],
        completedAt: data.status === "DONE" ? new Date() : null,
      },
      include: taskInclude,
    });

    await prisma.activityLog.create({
      data: {
        workspaceId: req.workspaceId!,
        taskId: task.id,
        actorId: req.user!.id,
        action: targetAssignee !== req.user!.id ? "task.assigned" : "task.created",
        summary:
          targetAssignee !== req.user!.id && task.assignee
            ? `${req.user!.name} assigned ${code} to ${task.assignee.name}`
            : `${req.user!.name} created ${code}`,
      },
    });

    if (targetAssignee && targetAssignee !== req.user!.id) {
      const item = await prisma.inboxItem.create({
        data: {
          workspaceId: req.workspaceId!,
          recipientId: targetAssignee,
          actorId: req.user!.id,
          type: "ASSIGNMENT",
          title: `${req.user!.name} assigned ${code} to you`,
          subtitle: project.name,
          body: task.title,
          taskId: task.id,
        },
        include: { actor: { select: userSummarySelect } },
      });
      emitToUser(targetAssignee, "inbox:new", item);
      if (task.assignee?.email) {
        const webBase = allowedOrigins[0] || "http://localhost:5173";
        const taskUrl = `${webBase}/app/tasks?project=${encodeURIComponent(
          task.projectId
        )}&task=${encodeURIComponent(task.id)}`;
        const dueDateLabel = task.dueDate
          ? task.dueDate.toISOString().slice(0, 10) + (task.dueTime ? ` · ${task.dueTime}` : "")
          : null;
        void sendEmail(
          taskAssignedEmail({
            to: task.assignee.email,
            recipientName: task.assignee.name,
            assignerName: req.user!.name,
            taskCode: code,
            taskTitle: task.title,
            projectName: project.name,
            priority: task.priority,
            dueDateLabel,
            taskUrl,
          })
        ).catch(() => {});
      }
    }

    const dto = serializeTask(task);
    await emitToTaskAudience(req.workspaceId!, task, "task:created", dto);
    void dispatchWebhookEvent(
      req.workspaceId!,
      targetAssignee !== req.user!.id ? "task.assigned" : "task.created",
      dto as unknown as Record<string, unknown>
    );

    res.status(201).json(dto);
  })
);

// Task detail with subtasks, comments, attachments, activity logs
taskRouter.get(
  "/:wid/tasks/:tid",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const task = await prisma.task.findFirst({
      where: { id: req.params.tid, workspaceId: req.workspaceId! },
      include: {
        ...taskInclude,
        subtasks: { orderBy: { position: "asc" } },
        comments: {
          include: { author: { select: userSummarySelect } },
          orderBy: { createdAt: "asc" },
        },
        attachments: {
          include: { uploadedBy: { select: userSummarySelect } },
          orderBy: { createdAt: "desc" },
        },
        links: { orderBy: { createdAt: "desc" } },
        blockedBy: {
          include: {
            dependsOn: { select: { id: true, code: true, title: true, status: true } },
          },
          orderBy: { createdAt: "asc" },
        },
        blocking: {
          include: {
            task: { select: { id: true, code: true, title: true, status: true } },
          },
          orderBy: { createdAt: "asc" },
        },
        activities: {
          include: { actor: { select: userSummarySelect } },
          orderBy: { createdAt: "desc" },
          take: 40,
        },
      },
    });
    if (!task) throw AppError.notFound("Task not found");
    await assertProjectAccess(
      req.workspaceId!,
      task.projectId,
      req.user!.id,
      req.workspaceRole
    );
    assertTaskVisibility(task, req.user!.id, req.workspaceRole);

    const base = serializeTask(task);
    res.json({
      ...base,
      subtasks: task.subtasks.map((s) => ({
        id: s.id,
        taskId: s.taskId,
        title: s.title,
        isCompleted: s.isCompleted,
        position: s.position,
      })),
      comments: task.comments.map((c) => ({
        id: c.id,
        taskId: c.taskId,
        body: c.body,
        author: c.author,
        createdAt: c.createdAt.toISOString(),
      })),
      attachments: task.attachments.map((a) => ({
        id: a.id,
        taskId: a.taskId,
        fileName: a.fileName,
        mimeType: a.mimeType,
        sizeBytes: a.sizeBytes,
        uploadedBy: a.uploadedBy,
        createdAt: a.createdAt.toISOString(),
      })),
      links: task.links.map((l) => ({
        id: l.id,
        taskId: l.taskId,
        title: l.title,
        url: l.url,
        createdAt: l.createdAt.toISOString(),
      })),
      blockedBy: task.blockedBy.map((d) => ({
        id: d.id,
        taskId: d.dependsOn.id,
        code: d.dependsOn.code,
        title: d.dependsOn.title,
        status: d.dependsOn.status,
      })),
      blocking: task.blocking.map((d) => ({
        id: d.id,
        taskId: d.task.id,
        code: d.task.code,
        title: d.task.title,
        status: d.task.status,
      })),
      activities: task.activities.map((a) => ({
        id: a.id,
        action: a.action,
        summary: a.summary,
        metadata: (a.metadata as Record<string, unknown> | null) ?? null,
        actor: a.actor,
        createdAt: a.createdAt.toISOString(),
      })),
    });
  })
);

// Update task
taskRouter.patch(
  "/:wid/tasks/:tid",
  requireWorkspaceMember,
  validateBody(updateTaskSchema),
  asyncHandler(async (req, res) => {
    const existing = await prisma.task.findFirst({
      where: { id: req.params.tid, workspaceId: req.workspaceId! },
    });
    if (!existing) throw AppError.notFound("Task not found");
    await assertProjectAccess(
      req.workspaceId!,
      existing.projectId,
      req.user!.id,
      req.workspaceRole
    );
    assertTaskVisibility(existing, req.user!.id, req.workspaceRole);

    const canAssignAny = hasPermission(req.workspaceRole!, "tasks:assign_any");
    const isOwnTask =
      existing.assigneeId === req.user!.id || existing.assignedById === req.user!.id;
    if (!canAssignAny && !(hasPermission(req.workspaceRole!, "tasks:edit_own") && isOwnTask)) {
      throw AppError.forbidden("You can only edit tasks assigned to you");
    }

    if (
      req.body.assigneeId !== undefined &&
      req.body.assigneeId !== existing.assigneeId &&
      !canAssignAny
    ) {
      throw AppError.forbidden("Only Team Leads, Admins, or Owners can reassign tasks");
    }

    let movedSpaceData: { projectId: string; code: string; sectionId: null } | undefined;
    let movedTargetName: string | null = null;
    if (req.body.projectId && req.body.projectId !== existing.projectId) {
      await assertProjectAccess(
        req.workspaceId!,
        req.body.projectId,
        req.user!.id,
        req.workspaceRole
      );
      const targetProj = await prisma.$transaction(async (tx) => {
        const p = await tx.project.findFirst({
          where: { id: req.body.projectId, workspaceId: req.workspaceId! },
        });
        if (!p) throw AppError.notFound("Target space not found");
        return tx.project.update({
          where: { id: p.id },
          data: { taskSeq: { increment: 1 } },
        });
      });
      movedTargetName = targetProj.name;
      movedSpaceData = {
        projectId: targetProj.id,
        code: `${targetProj.key}-${targetProj.taskSeq}`,
        sectionId: null,
      };
    }

    const updated = await prisma.task.update({
      where: { id: existing.id },
      data: {
        ...req.body,
        ...(movedSpaceData ?? {}),
        startDate:
          req.body.startDate !== undefined
            ? parseOptionalDate(req.body.startDate)
            : undefined,
        dueDate:
          req.body.dueDate !== undefined
            ? parseOptionalDate(req.body.dueDate)
            : undefined,
        completedAt:
          req.body.status === "DONE"
            ? existing.completedAt ?? new Date()
            : req.body.status
            ? null
            : undefined,
        assignedById:
          req.body.assigneeId && req.body.assigneeId !== existing.assigneeId
            ? req.user!.id
            : undefined,
      },
      include: taskInclude,
    });

    if (movedTargetName) {
      await prisma.activityLog.create({
        data: {
          workspaceId: req.workspaceId!,
          taskId: updated.id,
          actorId: req.user!.id,
          action: "task.moved_space",
          summary: `${req.user!.name} moved ${updated.code} to ${movedTargetName}`,
        },
      });
    }

    if (req.body.status && req.body.status !== existing.status) {
      await prisma.activityLog.create({
        data: {
          workspaceId: req.workspaceId!,
          taskId: updated.id,
          actorId: req.user!.id,
          action: "task.status_changed",
          summary: `${req.user!.name} moved ${updated.code} from ${existing.status} to ${req.body.status}`,
        },
      });
      void dispatchWebhookEvent(req.workspaceId!, "task.status_changed", {
        taskId: updated.id,
        code: updated.code,
        from: existing.status,
        to: req.body.status,
      });
    }

    if (
      req.body.assigneeId &&
      req.body.assigneeId !== existing.assigneeId &&
      req.body.assigneeId !== req.user!.id
    ) {
      const item = await prisma.inboxItem.create({
        data: {
          workspaceId: req.workspaceId!,
          recipientId: req.body.assigneeId,
          actorId: req.user!.id,
          type: "ASSIGNMENT",
          title: `${req.user!.name} assigned ${updated.code} to you`,
          subtitle: updated.project.name,
          body: updated.title,
          taskId: updated.id,
        },
        include: { actor: { select: userSummarySelect } },
      });
      emitToUser(req.body.assigneeId, "inbox:new", item);
      void dispatchWebhookEvent(req.workspaceId!, "task.assigned", {
        taskId: updated.id,
        code: updated.code,
        assigneeId: req.body.assigneeId,
      });
    }

    const dto = serializeTask(updated);
    await emitToTaskAudience(req.workspaceId!, updated, "task:updated", dto);
    res.json(dto);
  })
);

// Move task (Kanban drag-and-drop)
taskRouter.post(
  "/:wid/tasks/:tid/move",
  requireWorkspaceMember,
  requirePermission("tasks:edit_own"),
  validateBody(moveTaskSchema),
  asyncHandler(async (req, res) => {
    const existing = await prisma.task.findFirst({
      where: { id: req.params.tid, workspaceId: req.workspaceId! },
    });
    if (!existing) throw AppError.notFound("Task not found");
    await assertProjectAccess(
      req.workspaceId!,
      existing.projectId,
      req.user!.id,
      req.workspaceRole
    );
    assertTaskVisibility(existing, req.user!.id, req.workspaceRole);

    const nextStatus = req.body.status ?? existing.status;
    const updated = await prisma.task.update({
      where: { id: existing.id },
      data: {
        status: nextStatus,
        sectionId: req.body.sectionId !== undefined ? req.body.sectionId : existing.sectionId,
        position: req.body.position,
        completedAt:
          nextStatus === "DONE" ? existing.completedAt ?? new Date() : null,
      },
      include: taskInclude,
    });

    const dto = serializeTask(updated);
    await emitToTaskAudience(req.workspaceId!, updated, "task:updated", dto);
    res.json(dto);
  })
);

// Member submits task for TL review
taskRouter.post(
  "/:wid/tasks/:tid/submit-review",
  requireWorkspaceMember,
  requirePermission("tasks:edit_own"),
  validateBody(submitReviewSchema),
  asyncHandler(async (req, res) => {
    const existing = await prisma.task.findFirst({
      where: { id: req.params.tid, workspaceId: req.workspaceId! },
      include: { project: true },
    });
    if (!existing) throw AppError.notFound("Task not found");
    assertTaskVisibility(existing, req.user!.id, req.workspaceRole);

    // Pick reviewer: explicit -> task reviewer -> project lead -> any TEAM_LEAD/OWNER
    let reviewerId = req.body.reviewerId ?? existing.reviewerId ?? existing.project.leadId;
    if (!reviewerId || reviewerId === req.user!.id) {
      const lead = await prisma.workspaceMember.findFirst({
        where: {
          workspaceId: req.workspaceId!,
          role: { in: ["TEAM_LEAD", "ADMIN", "OWNER"] },
          userId: { not: req.user!.id },
        },
      });
      reviewerId = lead?.userId ?? req.user!.id;
    }

    const updated = await prisma.task.update({
      where: { id: existing.id },
      data: {
        status: "IN_REVIEW",
        reviewerId,
        reviewNote: req.body.note ?? null,
      },
      include: taskInclude,
    });

    await prisma.activityLog.create({
      data: {
        workspaceId: req.workspaceId!,
        taskId: updated.id,
        actorId: req.user!.id,
        action: "task.review_requested",
        summary: `${req.user!.name} submitted ${updated.code} for Team Lead review`,
      },
    });

    if (reviewerId && reviewerId !== req.user!.id) {
      const item = await prisma.inboxItem.create({
        data: {
          workspaceId: req.workspaceId!,
          recipientId: reviewerId,
          actorId: req.user!.id,
          type: "REVIEW",
          title: `${updated.code} ready for review`,
          subtitle: existing.project.name,
          body: req.body.note || updated.title,
          taskId: updated.id,
        },
        include: { actor: { select: userSummarySelect } },
      });
      emitToUser(reviewerId, "inbox:new", item);
    }

    const dto = serializeTask(updated);
    await emitToTaskAudience(req.workspaceId!, updated, "task:updated", dto);
    void dispatchWebhookEvent(req.workspaceId!, "task.review_requested", {
      taskId: updated.id,
      code: updated.code,
      reviewerId,
    });
    res.json(dto);
  })
);

// TL approves or requests changes
taskRouter.post(
  "/:wid/tasks/:tid/review",
  requireWorkspaceMember,
  requirePermission("tasks:review"),
  validateBody(reviewTaskSchema),
  asyncHandler(async (req, res) => {
    const existing = await prisma.task.findFirst({
      where: { id: req.params.tid, workspaceId: req.workspaceId! },
      include: { project: true },
    });
    if (!existing) throw AppError.notFound("Task not found");

    const approved = req.body.decision === "APPROVE";
    const updated = await prisma.task.update({
      where: { id: existing.id },
      data: {
        status: approved ? "DONE" : "IN_PROGRESS",
        completedAt: approved ? new Date() : null,
        reviewNote: req.body.comment ?? (approved ? "Approved by Team Lead" : "Changes requested"),
      },
      include: taskInclude,
    });

    if (req.body.comment) {
      await prisma.comment.create({
        data: {
          taskId: updated.id,
          authorId: req.user!.id,
          body: approved
            ? `✅ Approved: ${req.body.comment}`
            : `🔁 Changes requested: ${req.body.comment}`,
        },
      });
    }

    await prisma.activityLog.create({
      data: {
        workspaceId: req.workspaceId!,
        taskId: updated.id,
        actorId: req.user!.id,
        action: approved ? "task.approved" : "task.changes_requested",
        summary: approved
          ? `${req.user!.name} approved ${updated.code}`
          : `${req.user!.name} requested changes on ${updated.code}`,
      },
    });

    if (existing.assigneeId && existing.assigneeId !== req.user!.id) {
      const item = await prisma.inboxItem.create({
        data: {
          workspaceId: req.workspaceId!,
          recipientId: existing.assigneeId,
          actorId: req.user!.id,
          type: "REVIEW",
          title: approved
            ? `${req.user!.name} approved ${updated.code}`
            : `${req.user!.name} requested changes on ${updated.code}`,
          subtitle: existing.project.name,
          body: req.body.comment || updated.title,
          taskId: updated.id,
        },
        include: { actor: { select: userSummarySelect } },
      });
      emitToUser(existing.assigneeId, "inbox:new", item);
    }

    const dto = serializeTask(updated);
    await emitToTaskAudience(req.workspaceId!, updated, "task:updated", dto);
    if (approved) {
      void dispatchWebhookEvent(req.workspaceId!, "task.approved", {
        taskId: updated.id,
        code: updated.code,
      });
    }
    res.json(dto);
  })
);

taskRouter.delete(
  "/:wid/tasks/:tid",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const existing = await prisma.task.findFirst({
      where: { id: req.params.tid, workspaceId: req.workspaceId! },
    });
    if (!existing) throw AppError.notFound("Task not found");
    await assertProjectAccess(
      req.workspaceId!,
      existing.projectId,
      req.user!.id,
      req.workspaceRole
    );
    const canDeleteAny = hasPermission(req.workspaceRole!, "tasks:delete_any");
    if (!canDeleteAny && existing.assignedById !== req.user!.id) {
      throw AppError.forbidden("Only task creator or Team Lead/Admin/Owner can delete");
    }
    await prisma.task.delete({ where: { id: existing.id } });
    await emitToTaskAudience(req.workspaceId!, existing, "task:deleted", {
      id: existing.id,
    });
    void dispatchWebhookEvent(req.workspaceId!, "task.deleted", {
      id: existing.id,
      code: existing.code,
    });
    res.json({ ok: true });
  })
);

// ---- Subtasks ----
taskRouter.post(
  "/:wid/tasks/:tid/subtasks",
  requireWorkspaceMember,
  requirePermission("tasks:edit_own"),
  validateBody(createSubtaskSchema),
  asyncHandler(async (req, res) => {
    const task = await prisma.task.findFirst({
      where: { id: req.params.tid, workspaceId: req.workspaceId! },
    });
    if (!task) throw AppError.notFound("Task not found");
    assertTaskVisibility(task, req.user!.id, req.workspaceRole);
    const count = await prisma.subtask.count({ where: { taskId: req.params.tid } });
    const sub = await prisma.subtask.create({
      data: {
        taskId: req.params.tid,
        title: req.body.title,
        position: count,
      },
    });
    res.status(201).json(sub);
  })
);

taskRouter.patch(
  "/:wid/tasks/:tid/subtasks/:sid",
  requireWorkspaceMember,
  requirePermission("tasks:edit_own"),
  validateBody(updateSubtaskSchema),
  asyncHandler(async (req, res) => {
    const task = await prisma.task.findFirst({
      where: { id: req.params.tid, workspaceId: req.workspaceId! },
    });
    if (!task) throw AppError.notFound("Task not found");
    assertTaskVisibility(task, req.user!.id, req.workspaceRole);

    const existingSub = await prisma.subtask.findFirst({
      where: { id: req.params.sid, taskId: task.id },
    });
    if (!existingSub) throw AppError.notFound("Checklist item not found");

    const sub = await prisma.subtask.update({
      where: { id: existingSub.id },
      data: req.body,
    });

    // When all checklist items are checked, auto-move to Review (never auto-complete to Done)
    let taskMovedToReview = false;
    if (req.body.isCompleted === true && task.status !== "DONE" && task.status !== "IN_REVIEW") {
      const [totalCount, incompleteCount] = await Promise.all([
        prisma.subtask.count({ where: { taskId: task.id } }),
        prisma.subtask.count({ where: { taskId: task.id, isCompleted: false } }),
      ]);
      if (totalCount > 0 && incompleteCount === 0) {
        const updatedTask = await prisma.task.update({
          where: { id: task.id },
          data: { status: "IN_REVIEW" },
          include: taskInclude,
        });
        await prisma.activityLog.create({
          data: {
            workspaceId: req.workspaceId!,
            taskId: task.id,
            actorId: req.user!.id,
            action: "task.checklist_review",
            summary: `${req.user!.name} completed all checklist items on ${task.code} — moved to Review`,
          },
        });
        await emitToTaskAudience(
          req.workspaceId!,
          updatedTask,
          "task:updated",
          serializeTask(updatedTask)
        );
        taskMovedToReview = true;
      }
    }

    res.json({ ...sub, taskMovedToReview });
  })
);

taskRouter.delete(
  "/:wid/tasks/:tid/subtasks/:sid",
  requireWorkspaceMember,
  requirePermission("tasks:edit_own"),
  asyncHandler(async (req, res) => {
    await prisma.subtask.delete({ where: { id: req.params.sid } });
    res.json({ ok: true });
  })
);

// ---- Comments ----
taskRouter.post(
  "/:wid/tasks/:tid/comments",
  requireWorkspaceMember,
  requirePermission("chat:send"),
  validateBody(createCommentSchema),
  asyncHandler(async (req, res) => {
    const task = await prisma.task.findFirst({
      where: { id: req.params.tid, workspaceId: req.workspaceId! },
      include: { project: true },
    });
    if (!task) throw AppError.notFound("Task not found");
    assertTaskVisibility(task, req.user!.id, req.workspaceRole);

    const comment = await prisma.comment.create({
      data: {
        taskId: task.id,
        authorId: req.user!.id,
        body: req.body.body,
      },
      include: { author: { select: userSummarySelect } },
    });

    await prisma.activityLog.create({
      data: {
        workspaceId: req.workspaceId!,
        taskId: task.id,
        actorId: req.user!.id,
        action: "task.commented",
        summary: `${req.user!.name} commented on ${task.code}`,
      },
    });

    const recipient = task.assigneeId && task.assigneeId !== req.user!.id
      ? task.assigneeId
      : task.assignedById && task.assignedById !== req.user!.id
      ? task.assignedById
      : null;

    if (recipient) {
      const item = await prisma.inboxItem.create({
        data: {
          workspaceId: req.workspaceId!,
          recipientId: recipient,
          actorId: req.user!.id,
          type: "COMMENT",
          title: `${req.user!.name} commented on ${task.code}`,
          subtitle: task.project.name,
          body: req.body.body.slice(0, 200),
          taskId: task.id,
        },
        include: { actor: { select: userSummarySelect } },
      });
      emitToUser(recipient, "inbox:new", item);
    }

    res.status(201).json({
      id: comment.id,
      taskId: comment.taskId,
      body: comment.body,
      author: comment.author,
      createdAt: comment.createdAt.toISOString(),
    });
  })
);

// ---- File Attachments ----
taskRouter.post(
  "/:wid/tasks/:tid/attachments",
  requireWorkspaceMember,
  requirePermission("tasks:edit_own"),
  upload.single("file"),
  asyncHandler(async (req, res) => {
    const file = req.file;
    if (!file) throw AppError.badRequest("No file provided");
    const task = await prisma.task.findFirst({
      where: { id: req.params.tid, workspaceId: req.workspaceId! },
    });
    if (!task) throw AppError.notFound("Task not found");
    assertTaskVisibility(task, req.user!.id, req.workspaceRole);

    const storageKey = await storageProvider.save(file.buffer, file.originalname);
    const att = await prisma.attachment.create({
      data: {
        taskId: task.id,
        uploadedById: req.user!.id,
        fileName: path.basename(file.originalname),
        storageKey,
        mimeType: file.mimetype,
        sizeBytes: file.size,
      },
      include: { uploadedBy: { select: userSummarySelect } },
    });

    res.status(201).json({
      id: att.id,
      taskId: att.taskId,
      fileName: att.fileName,
      mimeType: att.mimeType,
      sizeBytes: att.sizeBytes,
      uploadedBy: att.uploadedBy,
      createdAt: att.createdAt.toISOString(),
    });
  })
);

taskRouter.get(
  "/:wid/attachments/:aid/download",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const att = await prisma.attachment.findFirst({
      where: { id: req.params.aid, task: { workspaceId: req.workspaceId! } },
      include: {
        task: { select: { assigneeId: true, assignedById: true, reviewerId: true } },
      },
    });
    if (!att) throw AppError.notFound("Attachment not found");
    assertTaskVisibility(att.task, req.user!.id, req.workspaceRole);
    res.download(storageProvider.getPath(att.storageKey), att.fileName);
  })
);

// ---- Structured Task Links ----
taskRouter.post(
  "/:wid/tasks/:tid/links",
  requireWorkspaceMember,
  requirePermission("tasks:edit_own"),
  validateBody(createTaskLinkSchema),
  asyncHandler(async (req, res) => {
    const task = await prisma.task.findFirst({
      where: { id: req.params.tid, workspaceId: req.workspaceId! },
    });
    if (!task) throw AppError.notFound("Task not found");
    assertTaskVisibility(task, req.user!.id, req.workspaceRole);

    const rawUrl = String(req.body.url).trim();
    let defaultTitle = rawUrl;
    try {
      defaultTitle = new URL(rawUrl).hostname.replace(/^www\./, "");
    } catch {
      // keep raw URL
    }

    const link = await prisma.taskLink.create({
      data: {
        taskId: task.id,
        url: rawUrl,
        title: req.body.title?.trim() || defaultTitle,
      },
    });
    await prisma.activityLog.create({
      data: {
        workspaceId: req.workspaceId!,
        taskId: task.id,
        actorId: req.user!.id,
        action: "task.link_added",
        summary: `${req.user!.name} attached link "${link.title}" to ${task.code}`,
      },
    });
    res.status(201).json({
      id: link.id,
      taskId: link.taskId,
      title: link.title,
      url: link.url,
      createdAt: link.createdAt.toISOString(),
    });
  })
);

taskRouter.delete(
  "/:wid/tasks/:tid/links/:lid",
  requireWorkspaceMember,
  requirePermission("tasks:edit_own"),
  asyncHandler(async (req, res) => {
    const existing = await prisma.taskLink.findFirst({
      where: { id: req.params.lid, taskId: req.params.tid, task: { workspaceId: req.workspaceId! } },
      include: {
        task: { select: { assigneeId: true, assignedById: true, reviewerId: true } },
      },
    });
    if (!existing) throw AppError.notFound("Link not found");
    assertTaskVisibility(existing.task, req.user!.id, req.workspaceRole);
    await prisma.taskLink.delete({ where: { id: existing.id } });
    res.json({ ok: true });
  })
);

// ---- Task Dependencies (Blocked by / Blocks) ----
taskRouter.post(
  "/:wid/tasks/:tid/dependencies",
  requireWorkspaceMember,
  requirePermission("tasks:edit_own"),
  validateBody(createDependencySchema),
  asyncHandler(async (req, res) => {
    const taskId = req.params.tid;
    const dependsOnTaskId = req.body.dependsOnTaskId;
    if (taskId === dependsOnTaskId) {
      throw AppError.badRequest("A task cannot depend on itself");
    }

    const [task, blocker] = await Promise.all([
      prisma.task.findFirst({ where: { id: taskId, workspaceId: req.workspaceId! } }),
      prisma.task.findFirst({ where: { id: dependsOnTaskId, workspaceId: req.workspaceId! } }),
    ]);
    if (!task || !blocker) throw AppError.notFound("Task not found in this workspace");
    await Promise.all([
      assertProjectAccess(req.workspaceId!, task.projectId, req.user!.id, req.workspaceRole),
      assertProjectAccess(req.workspaceId!, blocker.projectId, req.user!.id, req.workspaceRole),
    ]);
    assertTaskVisibility(task, req.user!.id, req.workspaceRole);
    assertTaskVisibility(blocker, req.user!.id, req.workspaceRole);

    const dep = await prisma.taskDependency.upsert({
      where: { taskId_dependsOnTaskId: { taskId, dependsOnTaskId } },
      update: {},
      create: { taskId, dependsOnTaskId },
      include: { dependsOn: { select: { id: true, code: true, title: true, status: true } } },
    });

    await prisma.activityLog.create({
      data: {
        workspaceId: req.workspaceId!,
        taskId,
        actorId: req.user!.id,
        action: "task.dependency_added",
        summary: `${req.user!.name} marked ${task.code} blocked by ${blocker.code}`,
      },
    });
    await emitToTaskAudience(req.workspaceId!, task, "task:updated", { id: taskId });

    res.status(201).json({
      id: dep.id,
      taskId: dep.dependsOn.id,
      code: dep.dependsOn.code,
      title: dep.dependsOn.title,
      status: dep.dependsOn.status,
    });
  })
);

taskRouter.delete(
  "/:wid/tasks/:tid/dependencies/:did",
  requireWorkspaceMember,
  requirePermission("tasks:edit_own"),
  asyncHandler(async (req, res) => {
    const existing = await prisma.taskDependency.findFirst({
      where: { id: req.params.did, taskId: req.params.tid, task: { workspaceId: req.workspaceId! } },
      include: {
        task: {
          select: {
            projectId: true,
            assigneeId: true,
            assignedById: true,
            reviewerId: true,
          },
        },
      },
    });
    if (!existing) throw AppError.notFound("Dependency not found");
    await assertProjectAccess(
      req.workspaceId!,
      existing.task.projectId,
      req.user!.id,
      req.workspaceRole
    );
    assertTaskVisibility(existing.task, req.user!.id, req.workspaceRole);
    await prisma.taskDependency.delete({ where: { id: existing.id } });
    await emitToTaskAudience(
      req.workspaceId!,
      existing.task,
      "task:updated",
      { id: req.params.tid }
    );
    res.json({ ok: true });
  })
);

// ---- Bulk Task Actions (Move status / Delete) ----
taskRouter.post(
  "/:wid/tasks/bulk",
  requireWorkspaceMember,
  requirePermission("tasks:edit_own"),
  asyncHandler(async (req, res) => {
    const taskIds = Array.isArray(req.body?.taskIds)
      ? req.body.taskIds.filter((x: unknown): x is string => typeof x === "string")
      : [];
    const action = req.body?.action;
    if (!taskIds.length) throw AppError.badRequest("No tasks selected");

    const accessibleProjectIds = await getAccessibleProjectIds(
      req.workspaceId!,
      req.user!.id,
      req.workspaceRole
    );
    const targets = await prisma.task.findMany({
      where: {
        id: { in: taskIds },
        workspaceId: req.workspaceId!,
        projectId: { in: accessibleProjectIds },
        ...getTaskVisibilityWhere(req.user!.id, req.workspaceRole),
      },
      select: {
        id: true,
        code: true,
        projectId: true,
        assigneeId: true,
        assignedById: true,
        reviewerId: true,
      },
    });
    if (!targets.length) throw AppError.notFound("No accessible tasks found");
    const targetIds = targets.map((t) => t.id);

    if (action === "delete") {
      if (!hasPermission(req.workspaceRole!, "tasks:delete_any")) {
        throw AppError.forbidden("Only Team Leads, Admins, or Owners can bulk delete tasks");
      }
      const deleted = await prisma.task.deleteMany({
        where: { id: { in: targetIds }, workspaceId: req.workspaceId! },
      });
      await prisma.activityLog.create({
        data: {
          workspaceId: req.workspaceId!,
          actorId: req.user!.id,
          action: "task.bulk_deleted",
          summary: `${req.user!.name} deleted ${deleted.count} task(s)`,
        },
      });
      for (const t of targets) {
        await emitToTaskAudience(req.workspaceId!, t, "task:deleted", { id: t.id });
      }
      return res.json({ ok: true, count: deleted.count });
    }

    if (action === "status" && typeof req.body?.status === "string") {
      const nextStatus = req.body.status;
      if (!(TASK_STATUSES as readonly string[]).includes(nextStatus)) {
        throw AppError.badRequest("Invalid task status");
      }
      if (nextStatus === "DONE" && !hasPermission(req.workspaceRole!, "tasks:review")) {
        throw AppError.forbidden("Only Team Leads, Admins, or Owners can bulk mark tasks as Done");
      }
      const updated = await prisma.task.updateMany({
        where: { id: { in: targetIds }, workspaceId: req.workspaceId! },
        data: {
          status: nextStatus as (typeof TASK_STATUSES)[number],
          completedAt: nextStatus === "DONE" ? new Date() : null,
        },
      });
      await prisma.activityLog.create({
        data: {
          workspaceId: req.workspaceId!,
          actorId: req.user!.id,
          action: "task.bulk_status",
          summary: `${req.user!.name} moved ${updated.count} task(s) to ${nextStatus}`,
        },
      });
      for (const t of targets) {
        await emitToTaskAudience(req.workspaceId!, t, "task:updated", { id: t.id });
      }
      return res.json({ ok: true, count: updated.count });
    }

    throw AppError.badRequest("Unsupported bulk action");
  })
);
