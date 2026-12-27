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
import { assertChannelAccess, assertProjectAccess } from "../../core/access.js";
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
import { emitToChannel, emitToUser, emitToWorkspace, evictUserFromChannel } from "../../realtime/socket.js";

export const chatRouter = Router();
chatRouter.use(authenticate);

chatRouter.get(
  "/:wid/channels",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const isAdminOrOwner = req.workspaceRole === "OWNER" || req.workspaceRole === "ADMIN";
    const channels = await prisma.channel.findMany({
      where: {
        workspaceId: req.workspaceId!,
        OR: [
          { type: { not: "DM" }, isPrivate: false },
          { type: "DM", members: { some: { userId: req.user!.id } } },
          ...(isAdminOrOwner
            ? [{ type: { not: "DM" as const }, isPrivate: true }]
            : [{ type: { not: "DM" as const }, isPrivate: true, members: { some: { userId: req.user!.id } } }]),
        ],
      },
      include: {
        _count: { select: { messages: true } },
        members: {
          where: { userId: req.user!.id },
          select: { lastReadAt: true },
          take: 1,
        },
        messages: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { body: true, createdAt: true },
        },
      },
      orderBy: [{ type: "asc" }, { name: "asc" }],
    });

    const unreadCounts = await Promise.all(
      channels.map(async (c) => {
        const lastReadAt = c.members[0]?.lastReadAt;
        return prisma.message.count({
          where: {
            channelId: c.id,
            authorId: { not: req.user!.id },
            isSystem: false,
            ...(lastReadAt ? { createdAt: { gt: lastReadAt } } : {}),
          },
        });
      })
    );

    res.json(
      channels.map((c, idx) => ({
        id: c.id,
        workspaceId: c.workspaceId,
        name: c.name,
        description: c.description,
        type: c.type,
        isPrivate: c.isPrivate,
        projectId: c.projectId,
        teamId: c.teamId,
        messageCount: c._count.messages,
        unreadCount: unreadCounts[idx],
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
    const { name, description, type, isPrivate, projectId, teamId, memberIds } = req.body;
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
          isPrivate: existing.isPrivate,
          projectId: existing.projectId,
          teamId: existing.teamId,
          messageCount: existing._count.messages,
          unreadCount: 0,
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
        isPrivate: type === "DM" ? false : Boolean(isPrivate),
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
      isPrivate: channel.isPrivate,
      projectId: channel.projectId,
      teamId: channel.teamId,
      messageCount: 0,
      unreadCount: 0,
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
    const channel = await assertChannelAccess(
      req.workspaceId!,
      req.params.cid,
      req.user!.id,
      req.workspaceRole
    );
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
        isPrivate:
          req.body.isPrivate !== undefined ? Boolean(req.body.isPrivate) : undefined,
      },
      include: { _count: { select: { messages: true } } },
    });

    res.json({
      id: updated.id,
      workspaceId: updated.workspaceId,
      name: updated.name,
      description: updated.description,
      type: updated.type,
      isPrivate: updated.isPrivate,
      projectId: updated.projectId,
      teamId: updated.teamId,
      messageCount: updated._count.messages,
      unreadCount: 0,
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
    const channel = await assertChannelAccess(
      req.workspaceId!,
      req.params.cid,
      req.user!.id,
      req.workspaceRole
    );
    if (channel.type === "DM") {
      throw AppError.badRequest("Direct message channels cannot be deleted");
    }
    await prisma.channel.delete({ where: { id: channel.id } });
    res.json({ ok: true });
  })
);

// ---- Channel Members ----
chatRouter.get(
  "/:wid/channels/:cid/members",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const channel = await assertChannelAccess(
      req.workspaceId!,
      req.params.cid,
      req.user!.id,
      req.workspaceRole
    );
    const rows = await prisma.channelMember.findMany({
      where: { channelId: channel.id },
      include: { user: { select: userSummarySelect } },
      orderBy: { user: { name: "asc" } },
    });
    res.json(
      rows.map((r) => ({
        id: r.id,
        channelId: r.channelId,
        userId: r.userId,
        lastReadAt: r.lastReadAt?.toISOString() ?? null,
        user: r.user,
      }))
    );
  })
);

chatRouter.post(
  "/:wid/channels/:cid/members",
  requireWorkspaceMember,
  requirePermission("chat:send"),
  asyncHandler(async (req, res) => {
    const channel = await assertChannelAccess(
      req.workspaceId!,
      req.params.cid,
      req.user!.id,
      req.workspaceRole
    );
    if (channel.type === "DM") {
      throw AppError.badRequest("Cannot add members to a direct message");
    }
    const userId = typeof req.body?.userId === "string" ? req.body.userId : req.user!.id;
    const wsMember = await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId: req.workspaceId!, userId } },
    });
    if (!wsMember) {
      throw AppError.badRequest("User is not a member of this workspace");
    }
    const row = await prisma.channelMember.upsert({
      where: { channelId_userId: { channelId: channel.id, userId } },
      update: {},
      create: { channelId: channel.id, userId, lastReadAt: new Date() },
      include: { user: { select: userSummarySelect } },
    });
    if (userId !== req.user!.id) {
      const item = await prisma.inboxItem.create({
        data: {
          workspaceId: req.workspaceId!,
          recipientId: userId,
          actorId: req.user!.id,
          type: "SYSTEM",
          title: `${req.user!.name} added you to #${channel.name}`,
          subtitle: channel.isPrivate ? "Private channel" : "Channel",
          body: channel.description ?? null,
          channelId: channel.id,
        },
        include: { actor: { select: userSummarySelect } },
      });
      emitToUser(userId, "inbox:new", item);
      emitToUser(userId, "chat:activity", { channelId: channel.id, authorId: req.user!.id });
    }
    res.status(201).json({
      id: row.id,
      channelId: row.channelId,
      userId: row.userId,
      lastReadAt: row.lastReadAt?.toISOString() ?? null,
      user: row.user,
    });
  })
);

chatRouter.delete(
  "/:wid/channels/:cid/members/:uid",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const channel = await assertChannelAccess(
      req.workspaceId!,
      req.params.cid,
      req.user!.id,
      req.workspaceRole
    );
    if (channel.type === "DM") {
      throw AppError.badRequest("Cannot leave a direct message");
    }
    const targetUid = req.params.uid;
    if (targetUid !== req.user!.id && !hasPermission(req.workspaceRole!, "projects:manage")) {
      throw AppError.forbidden("Only Team Leads, Admins, or Owners can remove other members");
    }
    await prisma.channelMember.deleteMany({
      where: { channelId: channel.id, userId: targetUid },
    });
    void evictUserFromChannel(channel.id, targetUid);
    res.json({ ok: true });
  })
);

chatRouter.get(
  "/:wid/channels/:cid/messages",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const channel = await assertChannelAccess(
      req.workspaceId!,
      req.params.cid,
      req.user!.id,
      req.workspaceRole
    );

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
    const channel = await assertChannelAccess(
      req.workspaceId!,
      req.params.cid,
      req.user!.id,
      req.workspaceRole
    );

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

    // Notify parent message author when someone replies inside a nested thread
    if (msg.parentId) {
      const parentMsg = await prisma.message.findUnique({
        where: { id: msg.parentId },
        select: { authorId: true, body: true },
      });
      if (parentMsg && parentMsg.authorId !== req.user!.id) {
        const replyInbox = await prisma.inboxItem.create({
          data: {
            workspaceId: req.workspaceId!,
            recipientId: parentMsg.authorId,
            actorId: req.user!.id,
            type: "COMMENT",
            title:
              channel.type === "DM"
                ? `${msg.author.name} replied in your direct message`
                : `${msg.author.name} replied to your comment in #${channel.name}`,
            subtitle: channel.type === "DM" ? "Direct message" : `#${channel.name}`,
            body: msg.body.slice(0, 180),
            channelId: channel.id,
          },
          include: { actor: { select: userSummarySelect } },
        });
        emitToUser(parentMsg.authorId, "inbox:new", replyInbox);
      }
    }

    // Emit lightweight activity signal for live sidebar unread bumps outside this room
    const activityPayload = { channelId: channel.id, authorId: req.user!.id };
    if (channel.type === "DM" || channel.isPrivate) {
      const chMembers = await prisma.channelMember.findMany({
        where: { channelId: channel.id },
        select: { userId: true },
      });
      const audience = new Set(chMembers.map((m) => m.userId));
      if (channel.isPrivate && channel.type !== "DM") {
        const admins = await prisma.workspaceMember.findMany({
          where: { workspaceId: req.workspaceId!, role: { in: ["OWNER", "ADMIN"] } },
          select: { userId: true },
        });
        for (const a of admins) audience.add(a.userId);
      }
      for (const uid of audience) {
        if (uid !== req.user!.id) emitToUser(uid, "chat:activity", activityPayload);
      }

      // Notify DM recipient directly in Inbox
      if (channel.type === "DM") {
        for (const uid of audience) {
          if (uid === req.user!.id) continue;
          const dmInbox = await prisma.inboxItem.create({
            data: {
              workspaceId: req.workspaceId!,
              recipientId: uid,
              actorId: req.user!.id,
              type: "COMMENT",
              title: `${msg.author.name} sent you a direct message`,
              subtitle: "Direct message",
              body: msg.body.slice(0, 180),
              channelId: channel.id,
            },
            include: { actor: { select: userSummarySelect } },
          });
          emitToUser(uid, "inbox:new", dmInbox);
        }
      }
    } else {
      emitToWorkspace(req.workspaceId!, "chat:activity", activityPayload);
    }

    // Parse @mentions inside non-DM channels and create Inbox items for mentioned members
    if (channel.type !== "DM" && msg.body.includes("@")) {
      const lowerBody = msg.body.toLowerCase();
      const wsMembers = await prisma.workspaceMember.findMany({
        where: { workspaceId: req.workspaceId! },
        include: { user: { select: { id: true, name: true, email: true, username: true } } },
      });
      const allowedSet = channel.isPrivate
        ? new Set(
            (
              await prisma.channelMember.findMany({
                where: { channelId: channel.id },
                select: { userId: true },
              })
            ).map((m) => m.userId)
          )
        : null;

      for (const m of wsMembers) {
        if (m.user.id === req.user!.id) continue;
        if (
          allowedSet &&
          !allowedSet.has(m.user.id) &&
          m.role !== "OWNER" &&
          m.role !== "ADMIN"
        ) {
          continue;
        }
        const username = m.user.username?.trim().toLowerCase() || "";
        const firstName = m.user.name.trim().split(/\s+/)[0]?.toLowerCase() || "";
        const fullName = m.user.name.trim().toLowerCase();
        const emailPrefix = m.user.email.split("@")[0]?.toLowerCase() || "";
        const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const candidates = [username, fullName, firstName, emailPrefix].filter(
          (c) => c.length >= 2
        );
        const mentioned = candidates.some((c) =>
          new RegExp(`(^|\\s)@${escapeRe(c)}(\\b|$)`, "i").test(lowerBody)
        );
        if (!mentioned) continue;

        const mentionItem = await prisma.inboxItem.create({
          data: {
            workspaceId: req.workspaceId!,
            recipientId: m.user.id,
            actorId: req.user!.id,
            type: "MENTION",
            title: `${msg.author.name} mentioned you in #${channel.name}`,
            subtitle: `#${channel.name}`,
            body: msg.body.slice(0, 180),
            channelId: channel.id,
          },
          include: { actor: { select: userSummarySelect } },
        });
        emitToUser(m.user.id, "inbox:new", mentionItem);
      }
    }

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
    await assertChannelAccess(req.workspaceId!, msg.channelId, req.user!.id, req.workspaceRole);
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
    await assertChannelAccess(req.workspaceId!, msg.channelId, req.user!.id, req.workspaceRole);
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
    await assertChannelAccess(req.workspaceId!, msg.channelId, req.user!.id, req.workspaceRole);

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
  "/:wid/channels/:cid/read",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const channel = await assertChannelAccess(
      req.workspaceId!,
      req.params.cid,
      req.user!.id,
      req.workspaceRole
    );
    await prisma.channelMember.upsert({
      where: { channelId_userId: { channelId: channel.id, userId: req.user!.id } },
      update: { lastReadAt: new Date() },
      create: { channelId: channel.id, userId: req.user!.id, lastReadAt: new Date() },
    });
    res.json({ ok: true });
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
    await assertChannelAccess(req.workspaceId!, msg.channelId, req.user!.id, req.workspaceRole);
    await assertProjectAccess(req.workspaceId!, req.body.projectId, req.user!.id, req.workspaceRole);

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
