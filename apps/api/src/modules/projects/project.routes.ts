import { Router } from "express";
import {
  addProjectMemberSchema,
  createDocSchema,
  createFolderSchema,
  createMilestoneSchema,
  createProjectSchema,
  createSectionSchema,
  updateDocSchema,
  updateFolderSchema,
  updateMilestoneSchema,
  updateProjectSchema,
} from "@taskly/shared";
import { prisma } from "../../config/prisma.js";
import { assertProjectAccess, getTaskVisibilityWhere } from "../../core/access.js";
import { asyncHandler } from "../../core/async-handler.js";
import { AppError } from "../../core/errors.js";
import { parseOptionalDate, slugify } from "../../core/jwt.js";
import { isTaskOverdue, userSummarySelect } from "../../core/serializers.js";
import { dispatchWebhookEvent } from "../../core/webhooks.js";
import {
  authenticate,
  requirePermission,
  requireWorkspaceMember,
  validateBody,
} from "../../middleware/index.js";
import { evictUserFromChannel } from "../../realtime/socket.js";
import { resolveHistoryVisibleFrom } from "../chat/chat.routes.js";

export const PROJECT_COLOR_PALETTE = [
  "#0b6ef6",
  "#10b981",
  "#f59e0b",
  "#ef4444",
  "#8b5cf6",
  "#ec4899",
  "#06b6d4",
  "#f97316",
  "#14b8a6",
  "#6366f1",
  "#84cc16",
  "#0f172a",
] as const;

export const projectRouter = Router();
projectRouter.use(authenticate);

// ---- Folders ----
projectRouter.get(
  "/:wid/folders",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const folders = await prisma.folder.findMany({
      where: { workspaceId: req.workspaceId! },
      include: { _count: { select: { projects: true } } },
      orderBy: { name: "asc" },
    });
    res.json(
      folders.map((f) => ({
        id: f.id,
        workspaceId: f.workspaceId,
        name: f.name,
        color: f.color,
        parentId: f.parentId,
        projectCount: f._count.projects,
      }))
    );
  })
);

projectRouter.post(
  "/:wid/folders",
  requireWorkspaceMember,
  requirePermission("folders:manage"),
  validateBody(createFolderSchema),
  asyncHandler(async (req, res) => {
    const f = await prisma.folder.create({
      data: {
        workspaceId: req.workspaceId!,
        name: req.body.name,
        color: req.body.color,
        parentId: req.body.parentId ?? null,
      },
      include: { _count: { select: { projects: true } } },
    });
    res.status(201).json({
      id: f.id,
      workspaceId: f.workspaceId,
      name: f.name,
      color: f.color,
      parentId: f.parentId,
      projectCount: f._count.projects,
    });
  })
);

projectRouter.patch(
  "/:wid/folders/:fid",
  requireWorkspaceMember,
  requirePermission("folders:manage"),
  validateBody(updateFolderSchema),
  asyncHandler(async (req, res) => {
    const f = await prisma.folder.update({
      where: { id: req.params.fid },
      data: req.body,
    });
    res.json(f);
  })
);

projectRouter.delete(
  "/:wid/folders/:fid",
  requireWorkspaceMember,
  requirePermission("folders:manage"),
  asyncHandler(async (req, res) => {
    await prisma.folder.delete({ where: { id: req.params.fid } });
    res.json({ ok: true });
  })
);

// ---- Projects ----
projectRouter.get(
  "/:wid/projects",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const isAdminOrOwner = req.workspaceRole === "OWNER" || req.workspaceRole === "ADMIN";
    const projects = await prisma.project.findMany({
      where: {
        workspaceId: req.workspaceId!,
        ...(isAdminOrOwner
          ? {}
          : {
              OR: [
                { isPrivate: false },
                { leadId: req.user!.id },
                { members: { some: { userId: req.user!.id } } },
              ],
            }),
      },
      include: {
        lead: { select: userSummarySelect },
        team: { select: { id: true, name: true, color: true } },
        folder: { select: { id: true, name: true, color: true } },
        sections: { orderBy: { position: "asc" } },
        tasks: {
          where: getTaskVisibilityWhere(req.user!.id, req.workspaceRole),
          select: { status: true, dueDate: true },
        },
        channels: { select: { id: true }, take: 1 },
        _count: { select: { members: true } },
      },
      orderBy: [{ isPinned: "desc" }, { createdAt: "desc" }],
    });

    res.json(
      projects.map((p) => {
        const taskCount = p.tasks.length;
        const completedCount = p.tasks.filter((t) => t.status === "DONE").length;
        const overdueCount = p.tasks.filter((t) => isTaskOverdue(t)).length;
        return {
          id: p.id,
          workspaceId: p.workspaceId,
          folderId: p.folderId,
          teamId: p.teamId,
          leadId: p.leadId,
          name: p.name,
          key: p.key,
          description: p.description,
          color: p.color,
          status: p.status,
          isPinned: p.isPinned,
          isPrivate: p.isPrivate,
          githubRepo: p.githubRepo,
          githubAutoComplete: p.githubAutoComplete,
          githubPostToChannel: p.githubPostToChannel,
          startDate: p.startDate?.toISOString() ?? null,
          dueDate: p.dueDate?.toISOString() ?? null,
          progress: taskCount ? Math.round((completedCount / taskCount) * 100) : 0,
          taskCount,
          completedCount,
          overdueCount,
          lead: p.lead,
          team: p.team,
          folder: p.folder,
          sections: p.sections,
          linkedChannelId: p.channels[0]?.id ?? null,
          memberCount: p._count.members,
        };
      })
    );
  })
);

projectRouter.post(
  "/:wid/projects",
  requireWorkspaceMember,
  requirePermission("projects:manage"),
  validateBody(createProjectSchema),
  asyncHandler(async (req, res) => {
    const data = req.body;
    const existingColors = await prisma.project.findMany({
      where: { workspaceId: req.workspaceId!, status: { not: "ARCHIVED" } },
      select: { color: true },
    });
    const usedColorSet = new Set(existingColors.map((p) => p.color.toLowerCase()));
    let assignedColor = data.color?.trim() || PROJECT_COLOR_PALETTE[0];
    if (usedColorSet.has(assignedColor.toLowerCase())) {
      const nextFree = PROJECT_COLOR_PALETTE.find(
        (c) => !usedColorSet.has(c.toLowerCase())
      );
      if (nextFree) assignedColor = nextFree;
    }

    const project = await prisma.project.create({
      data: {
        workspaceId: req.workspaceId!,
        name: data.name,
        key: data.key,
        description: data.description ?? null,
        color: assignedColor,
        status: data.status,
        isPinned: data.isPinned ?? false,
        isPrivate: data.isPrivate ?? false,
        githubRepo: data.githubRepo?.trim() ? data.githubRepo.trim().toLowerCase() : null,
        githubAutoComplete: data.githubAutoComplete ?? false,
        githubPostToChannel: data.githubPostToChannel ?? true,
        folderId: data.folderId ?? null,
        teamId: data.teamId ?? null,
        leadId: data.leadId ?? req.user!.id,
        startDate: parseOptionalDate(data.startDate),
        dueDate: parseOptionalDate(data.dueDate),
        members: {
          create: [{ userId: req.user!.id, role: "LEAD" }],
        },
        sections: {
          create: [
            { name: "Backlog", position: 0 },
            { name: "To Do", position: 1 },
            { name: "In Progress", position: 2 },
            { name: "In Review", position: 3 },
            { name: "Done", position: 4 },
          ],
        },
      },
      include: {
        lead: { select: userSummarySelect },
        team: { select: { id: true, name: true, color: true } },
        folder: { select: { id: true, name: true, color: true } },
        sections: { orderBy: { position: "asc" } },
      },
    });

    // Auto-create linked project chat channel (backfill workspace members for non-private spaces)
    let channelMemberIds = [req.user!.id];
    if (!data.isPrivate) {
      const wsMembers = await prisma.workspaceMember.findMany({
        where: { workspaceId: req.workspaceId! },
        select: { userId: true },
      });
      channelMemberIds = Array.from(
        new Set([req.user!.id, ...wsMembers.map((m) => m.userId)])
      );
    }

    const channel = await prisma.channel.create({
      data: {
        workspaceId: req.workspaceId!,
        projectId: project.id,
        teamId: project.teamId,
        name: slugify(data.name) || data.key.toLowerCase(),
        description: `Project discussion for ${data.name}`,
        type: "PROJECT",
        isPrivate: data.isPrivate ?? false,
        members: { create: channelMemberIds.map((userId) => ({ userId })) },
        messages: {
          create: {
            authorId: req.user!.id,
            body: `Project ${data.name} (${data.key}) created. Discuss specs, reviews, and updates here.`,
            isSystem: true,
          },
        },
      },
    });

    await prisma.activityLog.create({
      data: {
        workspaceId: req.workspaceId!,
        actorId: req.user!.id,
        action: "project.created",
        summary: `${req.user!.name} created project ${project.name} (${project.key})`,
      },
    });

    void dispatchWebhookEvent(req.workspaceId!, "project.created", {
      id: project.id,
      key: project.key,
      name: project.name,
    });

    res.status(201).json({
      ...project,
      startDate: project.startDate?.toISOString() ?? null,
      dueDate: project.dueDate?.toISOString() ?? null,
      progress: 0,
      taskCount: 0,
      completedCount: 0,
      overdueCount: 0,
      linkedChannelId: channel.id,
    });
  })
);

projectRouter.patch(
  "/:wid/projects/:pid",
  requireWorkspaceMember,
  requirePermission("projects:manage"),
  validateBody(updateProjectSchema),
  asyncHandler(async (req, res) => {
    const existing = await assertProjectAccess(
      req.workspaceId!,
      req.params.pid,
      req.user!.id,
      req.workspaceRole
    );
    if (
      req.body.color &&
      req.body.color.toLowerCase() !== existing.color.toLowerCase()
    ) {
      const conflict = await prisma.project.findFirst({
        where: {
          workspaceId: req.workspaceId!,
          id: { not: existing.id },
          status: { not: "ARCHIVED" },
          color: { equals: req.body.color, mode: "insensitive" },
        },
        select: { id: true, name: true },
      });
      if (conflict) {
        throw AppError.conflict(
          `That icon color is already used by "${conflict.name}". Choose a different color.`
        );
      }
    }
    const updated = await prisma.project.update({
      where: { id: existing.id },
      data: {
        ...req.body,
        githubRepo:
          req.body.githubRepo !== undefined
            ? req.body.githubRepo?.trim()
              ? req.body.githubRepo.trim().toLowerCase()
              : null
            : undefined,
        startDate:
          req.body.startDate !== undefined
            ? parseOptionalDate(req.body.startDate)
            : undefined,
        dueDate:
          req.body.dueDate !== undefined
            ? parseOptionalDate(req.body.dueDate)
            : undefined,
      },
    });
    if (req.body.isPrivate !== undefined && req.body.isPrivate !== existing.isPrivate) {
      await prisma.channel.updateMany({
        where: { projectId: existing.id, workspaceId: req.workspaceId! },
        data: { isPrivate: Boolean(req.body.isPrivate) },
      });
    }
    if (req.body.status === "ARCHIVED" && existing.status !== "ARCHIVED") {
      await prisma.activityLog.create({
        data: {
          workspaceId: req.workspaceId!,
          actorId: req.user!.id,
          action: "project.archived",
          summary: `${req.user!.name} archived project ${updated.name}`,
        },
      });
    } else if (req.body.status === "ACTIVE" && existing.status === "ARCHIVED") {
      await prisma.activityLog.create({
        data: {
          workspaceId: req.workspaceId!,
          actorId: req.user!.id,
          action: "project.restored",
          summary: `${req.user!.name} restored project ${updated.name}`,
        },
      });
    }
    res.json(updated);
  })
);

projectRouter.delete(
  "/:wid/projects/:pid",
  requireWorkspaceMember,
  requirePermission("projects:manage"),
  asyncHandler(async (req, res) => {
    const existing = await assertProjectAccess(
      req.workspaceId!,
      req.params.pid,
      req.user!.id,
      req.workspaceRole
    );
    await prisma.project.delete({ where: { id: existing.id } });
    await prisma.activityLog.create({
      data: {
        workspaceId: req.workspaceId!,
        actorId: req.user!.id,
        action: "project.deleted",
        summary: `${req.user!.name} deleted project ${existing.name}`,
      },
    });
    res.json({ ok: true });
  })
);

projectRouter.post(
  "/:wid/projects/:pid/sections",
  requireWorkspaceMember,
  requirePermission("projects:manage"),
  validateBody(createSectionSchema),
  asyncHandler(async (req, res) => {
    const count = await prisma.section.count({ where: { projectId: req.params.pid } });
    const sec = await prisma.section.create({
      data: {
        projectId: req.params.pid,
        name: req.body.name,
        color: req.body.color ?? null,
        position: req.body.position ?? count,
      },
    });
    res.status(201).json(sec);
  })
);

// ---- Space Members & Private ACLs ----
projectRouter.get(
  "/:wid/projects/:pid/members",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const project = await assertProjectAccess(
      req.workspaceId!,
      req.params.pid,
      req.user!.id,
      req.workspaceRole
    );

    const rows = await prisma.projectMember.findMany({
      where: { projectId: project.id },
      include: { user: { select: userSummarySelect } },
      orderBy: { createdAt: "asc" },
    });

    res.json(
      rows.map((r) => ({
        id: r.id,
        projectId: r.projectId,
        userId: r.userId,
        role: r.role,
        user: r.user,
        createdAt: r.createdAt.toISOString(),
      }))
    );
  })
);

projectRouter.post(
  "/:wid/projects/:pid/members",
  requireWorkspaceMember,
  requirePermission("projects:manage"),
  validateBody(addProjectMemberSchema),
  asyncHandler(async (req, res) => {
    const project = await assertProjectAccess(
      req.workspaceId!,
      req.params.pid,
      req.user!.id,
      req.workspaceRole
    );

    const wsMember = await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId: req.workspaceId!, userId: req.body.userId } },
    });
    if (!wsMember) throw AppError.badRequest("User is not a member of this workspace");

    const row = await prisma.projectMember.upsert({
      where: { projectId_userId: { projectId: project.id, userId: req.body.userId } },
      update: { role: req.body.role },
      create: { projectId: project.id, userId: req.body.userId, role: req.body.role },
      include: { user: { select: userSummarySelect } },
    });

    // Also add member to linked channel (default: no past history unless inviter opts in)
    const linked = await prisma.channel.findFirst({ where: { projectId: project.id } });
    if (linked) {
      const cutoff = resolveHistoryVisibleFrom(
        req.body.historyMode,
        req.body.historyVisibleFrom
      );
      await prisma.channelMember.upsert({
        where: { channelId_userId: { channelId: linked.id, userId: req.body.userId } },
        update: { historyVisibleFrom: cutoff },
        create: {
          channelId: linked.id,
          userId: req.body.userId,
          lastReadAt: new Date(),
          historyVisibleFrom: cutoff,
        },
      });
    }

    res.status(201).json({
      id: row.id,
      projectId: row.projectId,
      userId: row.userId,
      role: row.role,
      user: row.user,
      createdAt: row.createdAt.toISOString(),
    });
  })
);

projectRouter.delete(
  "/:wid/projects/:pid/members/:uid",
  requireWorkspaceMember,
  requirePermission("projects:manage"),
  asyncHandler(async (req, res) => {
    const project = await assertProjectAccess(
      req.workspaceId!,
      req.params.pid,
      req.user!.id,
      req.workspaceRole
    );

    await prisma.projectMember.deleteMany({
      where: { projectId: project.id, userId: req.params.uid },
    });

    const linkedChannels = await prisma.channel.findMany({
      where: { projectId: project.id, workspaceId: req.workspaceId! },
      select: { id: true, isPrivate: true },
    });
    for (const ch of linkedChannels) {
      if (project.isPrivate || ch.isPrivate) {
        await prisma.channelMember.deleteMany({
          where: { channelId: ch.id, userId: req.params.uid },
        });
        void evictUserFromChannel(ch.id, req.params.uid);
      }
    }
    res.json({ ok: true });
  })
);

async function ensureSpaceAccess(
  workspaceId: string,
  projectId: string,
  userId: string,
  role: string
) {
  return assertProjectAccess(workspaceId, projectId, userId, role);
}

// ---- Space Docs & Notes ----
projectRouter.get(
  "/:wid/projects/:pid/docs",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const project = await ensureSpaceAccess(
      req.workspaceId!,
      req.params.pid,
      req.user!.id,
      req.workspaceRole!
    );
    const docs = await prisma.projectDoc.findMany({
      where: { projectId: project.id },
      include: { author: { select: userSummarySelect } },
      orderBy: [{ isPinned: "desc" }, { updatedAt: "desc" }],
    });
    res.json(
      docs.map((d) => ({
        id: d.id,
        projectId: d.projectId,
        title: d.title,
        content: d.content,
        isPinned: d.isPinned,
        author: d.author,
        createdAt: d.createdAt.toISOString(),
        updatedAt: d.updatedAt.toISOString(),
      }))
    );
  })
);

projectRouter.post(
  "/:wid/projects/:pid/docs",
  requireWorkspaceMember,
  requirePermission("tasks:create"),
  validateBody(createDocSchema),
  asyncHandler(async (req, res) => {
    const project = await ensureSpaceAccess(
      req.workspaceId!,
      req.params.pid,
      req.user!.id,
      req.workspaceRole!
    );
    const doc = await prisma.projectDoc.create({
      data: {
        projectId: project.id,
        authorId: req.user!.id,
        title: req.body.title,
        content: req.body.content ?? "",
        isPinned: req.body.isPinned ?? false,
      },
      include: { author: { select: userSummarySelect } },
    });
    res.status(201).json({
      id: doc.id,
      projectId: doc.projectId,
      title: doc.title,
      content: doc.content,
      isPinned: doc.isPinned,
      author: doc.author,
      createdAt: doc.createdAt.toISOString(),
      updatedAt: doc.updatedAt.toISOString(),
    });
  })
);

projectRouter.patch(
  "/:wid/projects/:pid/docs/:did",
  requireWorkspaceMember,
  requirePermission("tasks:edit_own"),
  validateBody(updateDocSchema),
  asyncHandler(async (req, res) => {
    const project = await ensureSpaceAccess(
      req.workspaceId!,
      req.params.pid,
      req.user!.id,
      req.workspaceRole!
    );
    const existing = await prisma.projectDoc.findFirst({
      where: { id: req.params.did, projectId: project.id },
    });
    if (!existing) throw AppError.notFound("Doc not found");
    const doc = await prisma.projectDoc.update({
      where: { id: existing.id },
      data: req.body,
      include: { author: { select: userSummarySelect } },
    });
    res.json({
      id: doc.id,
      projectId: doc.projectId,
      title: doc.title,
      content: doc.content,
      isPinned: doc.isPinned,
      author: doc.author,
      createdAt: doc.createdAt.toISOString(),
      updatedAt: doc.updatedAt.toISOString(),
    });
  })
);

projectRouter.delete(
  "/:wid/projects/:pid/docs/:did",
  requireWorkspaceMember,
  requirePermission("tasks:edit_own"),
  asyncHandler(async (req, res) => {
    const project = await ensureSpaceAccess(
      req.workspaceId!,
      req.params.pid,
      req.user!.id,
      req.workspaceRole!
    );
    await prisma.projectDoc.deleteMany({
      where: { id: req.params.did, projectId: project.id },
    });
    res.json({ ok: true });
  })
);

// ---- Space Milestones ----
projectRouter.get(
  "/:wid/projects/:pid/milestones",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const project = await ensureSpaceAccess(
      req.workspaceId!,
      req.params.pid,
      req.user!.id,
      req.workspaceRole!
    );
    const list = await prisma.milestone.findMany({
      where: { projectId: project.id },
      include: {
        tasks: {
          where: getTaskVisibilityWhere(req.user!.id, req.workspaceRole),
          select: { status: true },
        },
      },
      orderBy: [{ status: "desc" }, { dueDate: "asc" }, { createdAt: "desc" }],
    });
    res.json(
      list.map((m) => {
        const taskCount = m.tasks.length;
        const completedCount = m.tasks.filter((t) => t.status === "DONE").length;
        return {
          id: m.id,
          projectId: m.projectId,
          title: m.title,
          description: m.description,
          dueDate: m.dueDate?.toISOString() ?? null,
          status: m.status,
          taskCount,
          completedCount,
          progress: taskCount ? Math.round((completedCount / taskCount) * 100) : 0,
          createdAt: m.createdAt.toISOString(),
        };
      })
    );
  })
);

projectRouter.post(
  "/:wid/projects/:pid/milestones",
  requireWorkspaceMember,
  requirePermission("projects:manage"),
  validateBody(createMilestoneSchema),
  asyncHandler(async (req, res) => {
    const project = await ensureSpaceAccess(
      req.workspaceId!,
      req.params.pid,
      req.user!.id,
      req.workspaceRole!
    );
    const m = await prisma.milestone.create({
      data: {
        projectId: project.id,
        title: req.body.title,
        description: req.body.description ?? null,
        dueDate: parseOptionalDate(req.body.dueDate),
      },
    });
    res.status(201).json({
      id: m.id,
      projectId: m.projectId,
      title: m.title,
      description: m.description,
      dueDate: m.dueDate?.toISOString() ?? null,
      status: m.status,
      taskCount: 0,
      completedCount: 0,
      progress: 0,
      createdAt: m.createdAt.toISOString(),
    });
  })
);

projectRouter.patch(
  "/:wid/projects/:pid/milestones/:mid",
  requireWorkspaceMember,
  requirePermission("projects:manage"),
  validateBody(updateMilestoneSchema),
  asyncHandler(async (req, res) => {
    const project = await ensureSpaceAccess(
      req.workspaceId!,
      req.params.pid,
      req.user!.id,
      req.workspaceRole!
    );
    const existing = await prisma.milestone.findFirst({
      where: { id: req.params.mid, projectId: project.id },
    });
    if (!existing) throw AppError.notFound("Milestone not found");
    const m = await prisma.milestone.update({
      where: { id: existing.id },
      data: {
        ...req.body,
        dueDate:
          req.body.dueDate !== undefined
            ? parseOptionalDate(req.body.dueDate)
            : undefined,
      },
      include: {
        tasks: {
          where: getTaskVisibilityWhere(req.user!.id, req.workspaceRole),
          select: { status: true },
        },
      },
    });
    const taskCount = m.tasks.length;
    const completedCount = m.tasks.filter((t) => t.status === "DONE").length;
    res.json({
      id: m.id,
      projectId: m.projectId,
      title: m.title,
      description: m.description,
      dueDate: m.dueDate?.toISOString() ?? null,
      status: m.status,
      taskCount,
      completedCount,
      progress: taskCount ? Math.round((completedCount / taskCount) * 100) : 0,
      createdAt: m.createdAt.toISOString(),
    });
  })
);

projectRouter.delete(
  "/:wid/projects/:pid/milestones/:mid",
  requireWorkspaceMember,
  requirePermission("projects:manage"),
  asyncHandler(async (req, res) => {
    const project = await ensureSpaceAccess(
      req.workspaceId!,
      req.params.pid,
      req.user!.id,
      req.workspaceRole!
    );
    await prisma.milestone.deleteMany({
      where: { id: req.params.mid, projectId: project.id },
    });
    res.json({ ok: true });
  })
);
