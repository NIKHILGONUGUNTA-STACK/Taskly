import { Router } from "express";
import {
  convertMessageTaskSchema,
  createChannelSchema,
  createMessageSchema,
  hasPermission,
  reactMessageSchema,
  updateChannelSchema,
  updateMessageSchema,
} from "@taskly/shared";
import { prisma } from "../../config/prisma.js";
import { asyncHandler } from "../../core/async-handler.js";
import { AppError } from "../../core/errors.js";
import { slugify } from "../../core/jwt.js";
import { userSummarySelect } from "../../core/serializers.js";
import { dispatchWebhookEvent } from "../../core/webhooks.js";
import {
  authenticate,
  requirePermission,
  requireWorkspaceMember,
  validateBody,
} from "../../middleware/index.js";
import { emitToChannel, emitToWorkspace } from "../../realtime/socket.js";

export const chatRouter = Router();
chatRouter.use(authenticate);

chatRouter.get(
  "/:wid/channels",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const channels = await prisma.channel.findMany({
      where: {
        workspaceId: req.workspaceId!,
        OR: [
          { type: { not: "DM" } },
          { members: { some: { userId: req.user!.id } } },
        ],
      },
      include: {
        _count: { select: { messages: true } },
        messages: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { body: true, createdAt: true },
        },
      },
      orderBy: [{ type: "asc" }, { name: "asc" }],
    });
    res.json(
      channels.map((c) => ({
        id: c.id,
        workspaceId: c.workspaceId,
        name: c.name,
        description: c.description,
        type: c.type,
        projectId: c.projectId,
        teamId: c.teamId,
        messageCount: c._count.messages,
        lastMessageAt: c.messages[0]?.createdAt.toISOString() ?? null,
        lastMessagePreview: c.messages[0]?.body.slice(0, 80) ?? null,
      }))
    );
  })
);

chatRouter.post(
  "/:wid/channels",
  requireWorkspaceMember,
  requirePermission("chat:send"),
  validateBody(createChannelSchema),
  asyncHandler(async (req, res) => {
    const { name, description, type, projectId, teamId, memberIds } = req.body;
    const members = Array.from(new Set([req.user!.id, ...(memberIds ?? [])]));

    // Reuse existing 1:1 DM channel between the same two users
    if (type === "DM" && members.length === 2) {
      const existing = await prisma.channel.findFirst({
        where: {
          workspaceId: req.workspaceId!,
          type: "DM",
          AND: members.map((uid) => ({ members: { some: { userId: uid } } })),
        },
        include: { _count: { select: { messages: true } } },
      });
      if (existing) {
        return res.json({
          id: existing.id,
          workspaceId: existing.workspaceId,
          name: existing.name,
          description: existing.description,
          type: existing.type,
          projectId: existing.projectId,
          teamId: existing.teamId,
          messageCount: existing._count.messages,
          lastMessageAt: null,
          lastMessagePreview: null,
        });
      }
    }

    const channel = await prisma.channel.create({
      data: {
        workspaceId: req.workspaceId!,
        name: slugify(name) || name.toLowerCase(),
        description: description ?? null,
        type,
        projectId: projectId ?? null,
        teamId: teamId ?? null,
        members: { create: members.map((userId) => ({ userId })) },
      },
    });
    res.status(201).json({
      id: channel.id,
      workspaceId: channel.workspaceId,
      name: channel.name,
      description: channel.description,
      type: channel.type,
      projectId: channel.projectId,
      teamId: channel.teamId,
      messageCount: 0,
      lastMessageAt: null,
      lastMessagePreview: null,
    });
  })
);

chatRouter.patch(
  "/:wid/channels/:cid",
  requireWorkspaceMember,
  requirePermission("chat:send"),
  validateBody(updateChannelSchema),
  asyncHandler(async (req, res) => {
    const channel = await prisma.channel.findFirst({
      where: { id: req.params.cid, workspaceId: req.workspaceId! },
    });
    if (!channel) throw AppError.notFound("Channel not found");
    if (channel.type === "DM") {
      throw AppError.badRequest("Direct message channels cannot be renamed");
    }

    const updated = await prisma.channel.update({
      where: { id: channel.id },
      data: {
        name:
          req.body.name !== undefined
            ? slugify(req.body.name) || req.body.name.toLowerCase()
            : undefined,
        description:
          req.body.description !== undefined ? req.body.description : undefined,
      },
      include: { _count: { select: { messages: true } } },
    });

    res.json({
      id: updated.id,
      workspaceId: updated.workspaceId,
      name: updated.name,
      description: updated.description,
      type: updated.type,
      projectId: updated.projectId,
      teamId: updated.teamId,
      messageCount: updated._count.messages,
      lastMessageAt: null,
      lastMessagePreview: null,
    });
  })
);

chatRouter.delete(
  "/:wid/channels/:cid",
  requireWorkspaceMember,
  requirePermission("projects:manage"),
  asyncHandler(async (req, res) => {
    const channel = await prisma.channel.findFirst({
      where: { id: req.params.cid, workspaceId: req.workspaceId! },
    });
    if (!channel) throw AppError.notFound("Channel not found");
    if (channel.type === "DM") {
      throw AppError.badRequest("Direct message channels cannot be deleted");
    }
    await prisma.channel.delete({ where: { id: channel.id } });
    res.json({ ok: true });
  })
);

chatRouter.get(
  "/:wid/channels/:cid/messages",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const channel = await prisma.channel.findFirst({
      where: { id: req.params.cid, workspaceId: req.workspaceId! },
    });
    if (!channel) throw AppError.notFound("Channel not found");
    if (channel.type === "DM") {
      const dmMember = await prisma.channelMember.findUnique({
        where: { channelId_userId: { channelId: channel.id, userId: req.user!.id } },
      });
      if (!dmMember) throw AppError.forbidden("You do not have access to this direct message");
    }

    const messages = await prisma.message.findMany({
      where: { channelId: channel.id },
      include: {
        author: { select: userSummarySelect },
        linkedTask: { select: { id: true, code: true, title: true, status: true } },
        _count: { select: { replies: true } },
      },
      orderBy: { createdAt: "asc" },
      take: 150,
    });

    res.json(
      messages.map((m) => ({
        id: m.id,
        channelId: m.channelId,
        body: m.body,
        parentId: m.parentId,
        linkedTaskId: m.linkedTaskId,
        linkedTask: m.linkedTask,
        isSystem: m.isSystem,
        reactions: (m.reactions as Record<string, string[]>) ?? {},
        author: m.author,
        createdAt: m.createdAt.toISOString(),
        replyCount: m._count.replies,
      }))
    );
  })
);

chatRouter.post(
  "/:wid/channels/:cid/messages",
  requireWorkspaceMember,
  requirePermission("chat:send"),
  validateBody(createMessageSchema),
  asyncHandler(async (req, res) => {
    const channel = await prisma.channel.findFirst({
      where: { id: req.params.cid, workspaceId: req.workspaceId! },
    });
    if (!channel) throw AppError.notFound("Channel not found");
    if (channel.type === "DM") {
      const dmMember = await prisma.channelMember.findUnique({
        where: { channelId_userId: { channelId: channel.id, userId: req.user!.id } },
      });
      if (!dmMember) throw AppError.forbidden("You do not have access to this direct message");
    }

    const msg = await prisma.message.create({
      data: {
        channelId: channel.id,
        authorId: req.user!.id,
        body: req.body.body,
        parentId: req.body.parentId ?? null,
        linkedTaskId: req.body.linkedTaskId ?? null,
      },
      include: {
        author: { select: userSummarySelect },
        linkedTask: { select: { id: true, code: true, title: true, status: true } },
        _count: { select: { replies: true } },
      },
    });

    const dto = {
      id: msg.id,
      channelId: msg.channelId,
      body: msg.body,
      parentId: msg.parentId,
      linkedTaskId: msg.linkedTaskId,
      linkedTask: msg.linkedTask,
      isSystem: msg.isSystem,
      reactions: (msg.reactions as Record<string, string[]>) ?? {},
      author: msg.author,
      createdAt: msg.createdAt.toISOString(),
      replyCount: msg._count.replies,
    };

    emitToChannel(channel.id, "chat:message", dto);
    void dispatchWebhookEvent(req.workspaceId!, "message.created", {
      channelId: channel.id,
      channelName: channel.name,
      author: msg.author.name,
      body: msg.body.slice(0, 200),
    });

    res.status(201).json(dto);
  })
);

chatRouter.patch(
  "/:wid/messages/:mid",
  requireWorkspaceMember,
  requirePermission("chat:send"),
  validateBody(updateMessageSchema),
  asyncHandler(async (req, res) => {
    const msg = await prisma.message.findFirst({
      where: { id: req.params.mid, channel: { workspaceId: req.workspaceId! } },
    });
    if (!msg) throw AppError.notFound("Message not found");
    if (msg.authorId !== req.user!.id) {
      throw AppError.forbidden("You can only edit your own messages");
    }
    const updated = await prisma.message.update({
      where: { id: msg.id },
      data: { body: req.body.body },
      include: {
        author: { select: userSummarySelect },
        linkedTask: { select: { id: true, code: true, title: true, status: true } },
        _count: { select: { replies: true } },
      },
    });
    const dto = {
      id: updated.id,
      channelId: updated.channelId,
      body: updated.body,
      parentId: updated.parentId,
      linkedTaskId: updated.linkedTaskId,
      linkedTask: updated.linkedTask,
      isSystem: updated.isSystem,
      reactions: (updated.reactions as Record<string, string[]>) ?? {},
      author: updated.author,
      createdAt: updated.createdAt.toISOString(),
      replyCount: updated._count.replies,
    };
    emitToChannel(updated.channelId, "chat:message:updated", dto);
    res.json(dto);
  })
);

chatRouter.delete(
  "/:wid/messages/:mid",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const msg = await prisma.message.findFirst({
      where: { id: req.params.mid, channel: { workspaceId: req.workspaceId! } },
    });
    if (!msg) throw AppError.notFound("Message not found");
    const canDeleteAny = hasPermission(req.workspaceRole!, "tasks:delete_any");
    if (msg.authorId !== req.user!.id && !canDeleteAny) {
      throw AppError.forbidden("You can only delete your own messages");
    }
    await prisma.message.delete({ where: { id: msg.id } });
    emitToChannel(msg.channelId, "chat:message:deleted", {
      id: msg.id,
      channelId: msg.channelId,
    });
    res.json({ ok: true });
  })
);

chatRouter.post(
  "/:wid/messages/:mid/react",
  requireWorkspaceMember,
  requirePermission("chat:send"),
  validateBody(reactMessageSchema),
  asyncHandler(async (req, res) => {
    const msg = await prisma.message.findFirst({
      where: { id: req.params.mid, channel: { workspaceId: req.workspaceId! } },
    });
    if (!msg) throw AppError.notFound("Message not found");

    const reactions = { ...((msg.reactions as Record<string, string[]>) ?? {}) };
    const emoji = req.body.emoji;
    const list = new Set(reactions[emoji] ?? []);
    if (list.has(req.user!.id)) list.delete(req.user!.id);
    else list.add(req.user!.id);
    if (list.size === 0) delete reactions[emoji];
    else reactions[emoji] = Array.from(list);

    await prisma.message.update({ where: { id: msg.id }, data: { reactions } });
    emitToChannel(msg.channelId, "chat:reaction", { messageId: msg.id, reactions });
    res.json({ messageId: msg.id, reactions });
  })
);

chatRouter.post(
  "/:wid/messages/:mid/convert-task",
  requireWorkspaceMember,
  requirePermission("tasks:create"),
  validateBody(convertMessageTaskSchema),
  asyncHandler(async (req, res) => {
    const msg = await prisma.message.findFirst({
      where: { id: req.params.mid, channel: { workspaceId: req.workspaceId! } },
      include: { channel: true },
    });
    if (!msg) throw AppError.notFound("Message not found");

    const project = await prisma.$transaction(async (tx) => {
      const p = await tx.project.findFirst({
        where: { id: req.body.projectId, workspaceId: req.workspaceId! },
      });
      if (!p) throw AppError.notFound("Project not found");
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
        code,
        title: req.body.title || msg.body.slice(0, 120),
        description: `Created from #${msg.channel.name}:\n\n${msg.body}`,
        status: "TODO",
        priority: req.body.priority,
        assigneeId: req.body.assigneeId ?? msg.authorId,
        assignedById: req.user!.id,
        tags: ["from-chat"],
      },
    });

    const updatedMsg = await prisma.message.update({
      where: { id: msg.id },
      data: { linkedTaskId: task.id },
      include: {
        author: { select: userSummarySelect },
        linkedTask: { select: { id: true, code: true, title: true, status: true } },
        _count: { select: { replies: true } },
      },
    });

    emitToChannel(msg.channelId, "chat:message:updated", {
      id: updatedMsg.id,
      channelId: updatedMsg.channelId,
      body: updatedMsg.body,
      parentId: updatedMsg.parentId,
      linkedTaskId: updatedMsg.linkedTaskId,
      linkedTask: updatedMsg.linkedTask,
      isSystem: updatedMsg.isSystem,
      reactions: (updatedMsg.reactions as Record<string, string[]>) ?? {},
      author: updatedMsg.author,
      createdAt: updatedMsg.createdAt.toISOString(),
      replyCount: updatedMsg._count.replies,
    });
    emitToWorkspace(req.workspaceId!, "task:created", task);
    res.status(201).json(task);
  })
);
