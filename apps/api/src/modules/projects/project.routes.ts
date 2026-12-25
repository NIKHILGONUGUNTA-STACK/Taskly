import { Router } from "express";
import {
  createFolderSchema,
  createProjectSchema,
  createSectionSchema,
  updateFolderSchema,
  updateProjectSchema,
} from "@taskly/shared";
import { prisma } from "../../config/prisma.js";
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
    const projects = await prisma.project.findMany({
      where: { workspaceId: req.workspaceId! },
      include: {
        lead: { select: userSummarySelect },
        team: { select: { id: true, name: true, color: true } },
        folder: { select: { id: true, name: true, color: true } },
        sections: { orderBy: { position: "asc" } },
        tasks: { select: { status: true, dueDate: true } },
        channels: { select: { id: true }, take: 1 },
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
    const project = await prisma.project.create({
      data: {
        workspaceId: req.workspaceId!,
        name: data.name,
        key: data.key,
        description: data.description ?? null,
        color: data.color,
        status: data.status,
        isPinned: data.isPinned ?? false,
        isPrivate: data.isPrivate ?? false,
        folderId: data.folderId ?? null,
        teamId: data.teamId ?? null,
        leadId: data.leadId ?? req.user!.id,
        startDate: parseOptionalDate(data.startDate),
        dueDate: parseOptionalDate(data.dueDate),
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

    // Auto-create linked project chat channel!
    const channel = await prisma.channel.create({
      data: {
        workspaceId: req.workspaceId!,
        projectId: project.id,
        teamId: project.teamId,
        name: slugify(data.name) || data.key.toLowerCase(),
        description: `Project discussion for ${data.name}`,
        type: "PROJECT",
        members: { create: { userId: req.user!.id } },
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
    const existing = await prisma.project.findFirst({
      where: { id: req.params.pid, workspaceId: req.workspaceId! },
    });
    if (!existing) throw AppError.notFound("Project not found");
    const updated = await prisma.project.update({
      where: { id: existing.id },
      data: {
        ...req.body,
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
    const existing = await prisma.project.findFirst({
      where: { id: req.params.pid, workspaceId: req.workspaceId! },
    });
    if (!existing) throw AppError.notFound("Project not found");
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
