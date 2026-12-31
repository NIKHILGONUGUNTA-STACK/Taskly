import { Router } from "express";
import {
  addChannelMemberSchema,
  channelPreferencesSchema,
  convertMessageTaskSchema,
  createChannelCategorySchema,
  createChannelSchema,
  createMessageSchema,
  hasPermission,
  reactMessageSchema,
  updateChannelCategorySchema,
  updateChannelSchema,
  updateMessageSchema,
} from "@taskly/shared";
import { allowedOrigins } from "../../config/env.js";
import { prisma } from "../../config/prisma.js";
import {
  assertChannelAccess,
  assertProjectAccess,
  emitToTaskAudience,
} from "../../core/access.js";
import { asyncHandler } from "../../core/async-handler.js";
import { messageEmail } from "../../core/email-templates.js";
import { AppError } from "../../core/errors.js";
import { slugify } from "../../core/jwt.js";
import { sendEmail } from "../../core/mailer.js";
import { shouldSendMessageEmail } from "../../core/reminder-scheduler.js";
import { userSummarySelect } from "../../core/serializers.js";
import { dispatchWebhookEvent } from "../../core/webhooks.js";
import {
  authenticate,
  requirePermission,
  requireWorkspaceMember,
  validateBody,
} from "../../middleware/index.js";
import {
  emitToChannel,
  emitToUser,
  emitToWorkspace,
  evictUserFromChannel,
  isUserOnline,
} from "../../realtime/socket.js";

export function resolveHistoryVisibleFrom(
  historyMode?: string,
  customIso?: string | null
): Date | null {
  switch (historyMode) {
    case "ALL":
      return null;
    case "7D":
      return new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    case "30D":
      return new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    case "CUSTOM": {
      if (customIso) {
        const d = new Date(customIso);
        if (!Number.isNaN(d.getTime())) return d;
      }
      return new Date();
    }
    case "NONE":
    default:
      return new Date();
  }
}

function serializeMessage(m: {
  id: string;
  channelId: string;
  forumTitle: string | null;
  body: string;
  isEncrypted: boolean;
  encryptionAlgo: string | null;
  encryptionIv: string | null;
  senderKeyVersion: number | null;
  recipientKeyVersion: number | null;
  parentId: string | null;
  linkedTaskId: string | null;
  linkedTask: { id: string; code: string; title: string; status: string } | null;
  isSystem: boolean;
  isPinned: boolean;
  pinnedAt: Date | null;
  pinnedById: string | null;
  editedAt: Date | null;
  reactions: unknown;
  author: unknown;
  createdAt: Date;
  _count: { replies: number };
}) {
  return {
    id: m.id,
    channelId: m.channelId,
    forumTitle: m.forumTitle,
    body: m.body,
    isEncrypted: m.isEncrypted,
    encryptionAlgo: m.encryptionAlgo,
    encryptionIv: m.encryptionIv,
    senderKeyVersion: m.senderKeyVersion,
    recipientKeyVersion: m.recipientKeyVersion,
    parentId: m.parentId,
    linkedTaskId: m.linkedTaskId,
    linkedTask: m.linkedTask,
    isSystem: m.isSystem,
    isPinned: m.isPinned,
    pinnedAt: m.pinnedAt?.toISOString() ?? null,
    pinnedById: m.pinnedById,
    editedAt: m.editedAt?.toISOString() ?? null,
    reactions: (m.reactions as Record<string, string[]>) ?? {},
    author: m.author,
    createdAt: m.createdAt.toISOString(),
    replyCount: m._count.replies,
  };
}

function serializeChannel(
  c: {
    id: string;
    workspaceId: string;
    categoryId: string | null;
    name: string;
    description: string | null;
    type: string;
    kind: string;
    sortOrder: number;
    isPrivate: boolean;
    isEncrypted?: boolean;
    keyEpoch?: number;
    projectId: string | null;
    teamId: string | null;
  },
  extra?: {
    messageCount?: number;
    pinnedCount?: number;
    notifyLevel?: string;
    lastReadAt?: string | null;
    unreadCount?: number;
    lastMessageAt?: string | null;
    lastMessagePreview?: string | null;
  }
) {
  return {
    id: c.id,
    workspaceId: c.workspaceId,
    categoryId: c.categoryId,
    name: c.name,
    description: c.description,
    type: c.type,
    kind: c.kind,
    sortOrder: c.sortOrder,
    isPrivate: c.isPrivate,
    isEncrypted: true,
    keyEpoch: c.keyEpoch ?? 1,
    projectId: c.projectId,
    teamId: c.teamId,
    messageCount: extra?.messageCount ?? 0,
    pinnedCount: extra?.pinnedCount ?? 0,
    notifyLevel: extra?.notifyLevel ?? "ALL",
    lastReadAt: extra?.lastReadAt ?? null,
    unreadCount: extra?.unreadCount ?? 0,
    lastMessageAt: extra?.lastMessageAt ?? null,
    lastMessagePreview: extra?.lastMessagePreview ?? null,
  };
}

async function getMemberHistoryCutoff(channelId: string, userId: string): Promise<Date | null> {
  const cm = await prisma.channelMember.findUnique({
    where: { channelId_userId: { channelId, userId } },
    select: { historyVisibleFrom: true },
  });
  return cm?.historyVisibleFrom ?? null;
}

export const chatRouter = Router();
chatRouter.use(authenticate);

// ---- Channel Categories (Discord-style collapsible groups) ----
chatRouter.get(
  "/:wid/channel-categories",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const categories = await prisma.channelCategory.findMany({
      where: { workspaceId: req.workspaceId! },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    });
    res.json(
      categories.map((cat) => ({
        id: cat.id,
        workspaceId: cat.workspaceId,
        name: cat.name,
        sortOrder: cat.sortOrder,
      }))
    );
  })
);

chatRouter.post(
  "/:wid/channel-categories",
  requireWorkspaceMember,
  requirePermission("projects:manage"),
  validateBody(createChannelCategorySchema),
  asyncHandler(async (req, res) => {
    const existing = await prisma.channelCategory.findUnique({
      where: {
        workspaceId_name: {
          workspaceId: req.workspaceId!,
          name: req.body.name,
        },
      },
    });
    if (existing) {
      throw AppError.conflict(`Category "${req.body.name}" already exists`);
    }
    const count = await prisma.channelCategory.count({
      where: { workspaceId: req.workspaceId! },
    });
    const cat = await prisma.channelCategory.create({
      data: {
        workspaceId: req.workspaceId!,
        name: req.body.name,
        sortOrder: req.body.sortOrder ?? count,
      },
    });
    res.status(201).json({
      id: cat.id,
      workspaceId: cat.workspaceId,
      name: cat.name,
      sortOrder: cat.sortOrder,
    });
  })
);

chatRouter.patch(
  "/:wid/channel-categories/:catId",
  requireWorkspaceMember,
  requirePermission("projects:manage"),
  validateBody(updateChannelCategorySchema),
  asyncHandler(async (req, res) => {
    const cat = await prisma.channelCategory.findFirst({
      where: { id: req.params.catId, workspaceId: req.workspaceId! },
    });
    if (!cat) throw AppError.notFound("Category not found");
    const updated = await prisma.channelCategory.update({
      where: { id: cat.id },
      data: {
        name: req.body.name ?? undefined,
        sortOrder: req.body.sortOrder ?? undefined,
      },
    });
    res.json({
      id: updated.id,
      workspaceId: updated.workspaceId,
      name: updated.name,
      sortOrder: updated.sortOrder,
    });
  })
);

chatRouter.delete(
  "/:wid/channel-categories/:catId",
  requireWorkspaceMember,
  requirePermission("projects:manage"),
  asyncHandler(async (req, res) => {
    const cat = await prisma.channelCategory.findFirst({
      where: { id: req.params.catId, workspaceId: req.workspaceId! },
    });
    if (!cat) throw AppError.notFound("Category not found");
    await prisma.channelCategory.delete({ where: { id: cat.id } });
    res.json({ ok: true });
  })
);

// ---- Channels ----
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
            : [
                {
                  type: { not: "DM" as const },
                  isPrivate: true,
                  members: { some: { userId: req.user!.id } },
                },
              ]),
        ],
      },
      include: {
        _count: { select: { messages: true } },
        members: {
          where: { userId: req.user!.id },
          select: { lastReadAt: true, historyVisibleFrom: true, notifyLevel: true },
          take: 1,
        },
        messages: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { body: true, isEncrypted: true, createdAt: true },
        },
      },
      orderBy: [{ sortOrder: "asc" }, { type: "asc" }, { name: "asc" }],
    });

    const stats = await Promise.all(
      channels.map(async (c) => {
        const cm = c.members[0];
        const cutoff = cm?.historyVisibleFrom ?? null;
        const lastReadAt = cm?.lastReadAt ?? null;
        const effectiveGt =
          lastReadAt && cutoff
            ? lastReadAt > cutoff
              ? { gt: lastReadAt }
              : { gte: cutoff }
            : lastReadAt
            ? { gt: lastReadAt }
            : cutoff
            ? { gte: cutoff }
            : undefined;

        const [unreadCount, pinnedCount] = await Promise.all([
          cm?.notifyLevel === "MUTED"
            ? Promise.resolve(0)
            : prisma.message.count({
                where: {
                  channelId: c.id,
                  authorId: { not: req.user!.id },
                  isSystem: false,
                  ...(effectiveGt ? { createdAt: effectiveGt } : {}),
                },
              }),
          prisma.message.count({
            where: {
              channelId: c.id,
              isPinned: true,
              ...(cutoff ? { createdAt: { gte: cutoff } } : {}),
            },
          }),
        ]);

        const latestVisible =
          cutoff && c.messages[0] && c.messages[0].createdAt < cutoff ? null : c.messages[0];

        return { unreadCount, pinnedCount, latestVisible };
      })
    );

    res.json(
      channels.map((c, idx) =>
        serializeChannel(c, {
          messageCount: c._count.messages,
          pinnedCount: stats[idx].pinnedCount,
          notifyLevel: c.members[0]?.notifyLevel ?? "ALL",
          lastReadAt: c.members[0]?.lastReadAt?.toISOString() ?? null,
          unreadCount: stats[idx].unreadCount,
          lastMessageAt: stats[idx].latestVisible?.createdAt.toISOString() ?? null,
          lastMessagePreview: stats[idx].latestVisible
            ? stats[idx].latestVisible!.isEncrypted
              ? "Encrypted message"
              : stats[idx].latestVisible!.body.slice(0, 80)
            : null,
        })
      )
    );
  })
);

chatRouter.post(
  "/:wid/channels",
  requireWorkspaceMember,
  requirePermission("chat:send"),
  validateBody(createChannelSchema),
  asyncHandler(async (req, res) => {
    const {
      name,
      description,
      type,
      kind,
      categoryId,
      sortOrder,
      isPrivate,
      projectId,
      teamId,
      memberIds,
    } = req.body;

    if (kind === "ANNOUNCEMENT" && !hasPermission(req.workspaceRole!, "projects:manage")) {
      throw AppError.forbidden(
        "Only Owners, Admins, or Team Leads can create announcement channels"
      );
    }

    if (categoryId) {
      const cat = await prisma.channelCategory.findFirst({
        where: { id: categoryId, workspaceId: req.workspaceId! },
      });
      if (!cat) throw AppError.badRequest("Channel category not found in this workspace");
    }

    const explicitMembers = Array.from(new Set([req.user!.id, ...(memberIds ?? [])]));

    // Reuse existing 1:1 DM channel between the same two users
    if (type === "DM" && explicitMembers.length === 2) {
      const existing = await prisma.channel.findFirst({
        where: {
          workspaceId: req.workspaceId!,
          type: "DM",
          AND: explicitMembers.map((uid) => ({ members: { some: { userId: uid } } })),
        },
        include: { _count: { select: { messages: true } } },
      });
      if (existing) {
        return res.json(serializeChannel(existing, { messageCount: existing._count.messages }));
      }
    }

    // Backfill all current workspace members into brand-new open channels so member counts stay accurate
    let membersToCreate = explicitMembers;
    if (type !== "DM" && !isPrivate) {
      const wsMembers = await prisma.workspaceMember.findMany({
        where: { workspaceId: req.workspaceId! },
        select: { userId: true },
      });
      membersToCreate = Array.from(
        new Set([...explicitMembers, ...wsMembers.map((m) => m.userId)])
      );
    }

    const channel = await prisma.channel.create({
      data: {
        workspaceId: req.workspaceId!,
        categoryId: type === "DM" ? null : categoryId ?? null,
        name: slugify(name) || name.toLowerCase(),
        description: description ?? null,
        type,
        kind: type === "DM" ? "TEXT" : kind ?? "TEXT",
        sortOrder: sortOrder ?? 0,
        isPrivate: type === "DM" ? false : Boolean(isPrivate),
        isEncrypted: true,
        keyEpoch: 1,
        projectId: projectId ?? null,
        teamId: teamId ?? null,
        members: { create: membersToCreate.map((userId) => ({ userId })) },
      },
    });
    res.status(201).json(serializeChannel(channel));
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
      throw AppError.badRequest("Direct message channels cannot be edited");
    }

    if (
      (req.body.kind !== undefined || req.body.isPrivate !== undefined) &&
      !hasPermission(req.workspaceRole!, "projects:manage")
    ) {
      throw AppError.forbidden(
        "Only Owners, Admins, or Team Leads can change channel type or privacy"
      );
    }

    if (req.body.categoryId) {
      const cat = await prisma.channelCategory.findFirst({
        where: { id: req.body.categoryId, workspaceId: req.workspaceId! },
      });
      if (!cat) throw AppError.badRequest("Channel category not found");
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
        kind: req.body.kind !== undefined ? req.body.kind : undefined,
        categoryId:
          req.body.categoryId !== undefined ? req.body.categoryId : undefined,
        sortOrder:
          req.body.sortOrder !== undefined ? req.body.sortOrder : undefined,
        isPrivate:
          req.body.isPrivate !== undefined ? Boolean(req.body.isPrivate) : undefined,
      },
      include: { _count: { select: { messages: true } } },
    });

    res.json(serializeChannel(updated, { messageCount: updated._count.messages }));
  })
);

chatRouter.patch(
  "/:wid/channels/:cid/preferences",
  requireWorkspaceMember,
  validateBody(channelPreferencesSchema),
  asyncHandler(async (req, res) => {
    const channel = await assertChannelAccess(
      req.workspaceId!,
      req.params.cid,
      req.user!.id,
      req.workspaceRole
    );
    const updated = await prisma.channelMember.upsert({
      where: { channelId_userId: { channelId: channel.id, userId: req.user!.id } },
      update: { notifyLevel: req.body.notifyLevel },
      create: {
        channelId: channel.id,
        userId: req.user!.id,
        notifyLevel: req.body.notifyLevel,
      },
    });
    res.json({ ok: true, notifyLevel: updated.notifyLevel });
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
    const wsMembers = await prisma.workspaceMember.findMany({
      where: { workspaceId: req.workspaceId! },
      select: { userId: true, role: true },
    });
    const roleMap = new Map(wsMembers.map((m) => [m.userId, m.role]));

    res.json(
      rows.map((r) => ({
        id: r.id,
        channelId: r.channelId,
        userId: r.userId,
        role: roleMap.get(r.userId) ?? "MEMBER",
        historyVisibleFrom: r.historyVisibleFrom?.toISOString() ?? null,
        notifyLevel: r.notifyLevel,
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
  validateBody(addChannelMemberSchema),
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
    const { userId, historyMode, historyVisibleFrom } = req.body;
    const wsMember = await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId: req.workspaceId!, userId } },
    });
    if (!wsMember) {
      throw AppError.badRequest("User is not a member of this workspace");
    }

    const cutoff = resolveHistoryVisibleFrom(historyMode, historyVisibleFrom);
    const canManageHistory = hasPermission(req.workspaceRole!, "projects:manage");

    const row = await prisma.channelMember.upsert({
      where: { channelId_userId: { channelId: channel.id, userId } },
      update: canManageHistory ? { historyVisibleFrom: cutoff } : {},
      create: {
        channelId: channel.id,
        userId,
        lastReadAt: new Date(),
        historyVisibleFrom: cutoff,
      },
      include: { user: { select: userSummarySelect } },
    });

    // Cryptographic history boundary: rotate channel key epoch if newcomer shouldn't read older history
    if (cutoff) {
      await prisma.channel.update({
        where: { id: channel.id },
        data: { keyEpoch: { increment: 1 } },
      });
    }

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
      role: wsMember.role,
      historyVisibleFrom: row.historyVisibleFrom?.toISOString() ?? null,
      notifyLevel: row.notifyLevel,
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
    // Forward secrecy: bump keyEpoch so remaining members rotate off the old key on next message
    await prisma.channel.update({
      where: { id: channel.id },
      data: { keyEpoch: { increment: 1 } },
    });
    void evictUserFromChannel(channel.id, targetUid);
    res.json({ ok: true });
  })
);

// ---- Messages, Pagination, Pins & Search ----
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

    const cutoff = await getMemberHistoryCutoff(channel.id, req.user!.id);
    const limitRaw = Number(req.query.limit ?? 100);
    const limit = Number.isFinite(limitRaw)
      ? Math.min(Math.max(Math.trunc(limitRaw), 1), 150)
      : 100;
    const beforeRaw = typeof req.query.before === "string" ? req.query.before : "";
    const beforeDate = beforeRaw ? new Date(beforeRaw) : null;
    const hasValidBefore = beforeDate && !Number.isNaN(beforeDate.getTime());

    const createdAtFilter: { gte?: Date; lt?: Date } = {};
    if (cutoff) createdAtFilter.gte = cutoff;
    if (hasValidBefore && beforeDate) createdAtFilter.lt = beforeDate;

    // Fetch newest-first +1 to detect older pages, then reverse to chronological order
    const rows = await prisma.message.findMany({
      where: {
        channelId: channel.id,
        ...(Object.keys(createdAtFilter).length > 0 ? { createdAt: createdAtFilter } : {}),
      },
      include: {
        author: { select: userSummarySelect },
        linkedTask: { select: { id: true, code: true, title: true, status: true } },
        _count: { select: { replies: true } },
      },
      orderBy: { createdAt: "desc" },
      take: limit + 1,
    });

    const hasMore = rows.length > limit;
    const slice = hasMore ? rows.slice(0, limit) : rows;
    slice.reverse();

    res.setHeader("X-Has-More", hasMore ? "true" : "false");
    if (hasMore && slice[0]) {
      res.setHeader("X-Next-Cursor", slice[0].createdAt.toISOString());
    }
    res.json(slice.map(serializeMessage));
  })
);

chatRouter.get(
  "/:wid/channels/:cid/pins",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const channel = await assertChannelAccess(
      req.workspaceId!,
      req.params.cid,
      req.user!.id,
      req.workspaceRole
    );
    const cutoff = await getMemberHistoryCutoff(channel.id, req.user!.id);
    const pins = await prisma.message.findMany({
      where: {
        channelId: channel.id,
        isPinned: true,
        ...(cutoff ? { createdAt: { gte: cutoff } } : {}),
      },
      include: {
        author: { select: userSummarySelect },
        linkedTask: { select: { id: true, code: true, title: true, status: true } },
        _count: { select: { replies: true } },
      },
      orderBy: [{ pinnedAt: "desc" }, { createdAt: "desc" }],
    });
    res.json(pins.map(serializeMessage));
  })
);

chatRouter.get(
  "/:wid/channels/:cid/search",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const channel = await assertChannelAccess(
      req.workspaceId!,
      req.params.cid,
      req.user!.id,
      req.workspaceRole
    );
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    if (!q) return res.json([]);
    const cutoff = await getMemberHistoryCutoff(channel.id, req.user!.id);
    const hits = await prisma.message.findMany({
      where: {
        channelId: channel.id,
        isEncrypted: false,
        ...(cutoff ? { createdAt: { gte: cutoff } } : {}),
        OR: [
          { body: { contains: q, mode: "insensitive" } },
          { forumTitle: { contains: q, mode: "insensitive" } },
        ],
      },
      include: {
        author: { select: userSummarySelect },
        linkedTask: { select: { id: true, code: true, title: true, status: true } },
        _count: { select: { replies: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 30,
    });
    res.json(hits.map(serializeMessage));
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

    if (
      channel.kind === "ANNOUNCEMENT" &&
      !hasPermission(req.workspaceRole!, "projects:manage")
    ) {
      throw AppError.forbidden(
        "Only Owners, Admins, or Team Leads can post in announcement channels"
      );
    }

    const isEncrypted = Boolean(req.body.isEncrypted);
    if (isEncrypted && (!req.body.encryptionIv || !req.body.encryptionAlgo)) {
      throw AppError.badRequest("Encrypted message is missing IV or algorithm metadata");
    }

    const msg = await prisma.message.create({
      data: {
        channelId: channel.id,
        authorId: req.user!.id,
        forumTitle: req.body.forumTitle ?? null,
        body: req.body.body,
        isEncrypted,
        encryptionAlgo: isEncrypted ? req.body.encryptionAlgo ?? null : null,
        encryptionIv: isEncrypted ? req.body.encryptionIv ?? null : null,
        senderKeyVersion: isEncrypted ? req.body.senderKeyVersion ?? null : null,
        recipientKeyVersion: isEncrypted ? req.body.recipientKeyVersion ?? null : null,
        parentId: req.body.parentId ?? null,
        linkedTaskId: req.body.linkedTaskId ?? null,
      },
      include: {
        author: { select: userSummarySelect },
        linkedTask: { select: { id: true, code: true, title: true, status: true } },
        _count: { select: { replies: true } },
      },
    });

    const dto = serializeMessage(msg);
    emitToChannel(channel.id, "chat:message", dto);

    // Fetch channel notification preferences so muted users aren't spammed
    const channelPrefs = await prisma.channelMember.findMany({
      where: { channelId: channel.id },
      select: { userId: true, notifyLevel: true },
    });
    const notifyMap = new Map(channelPrefs.map((p) => [p.userId, p.notifyLevel]));

    // Notify parent message author when someone replies inside a nested thread
    if (msg.parentId) {
      const parentMsg = await prisma.message.findUnique({
        where: { id: msg.parentId },
        select: { authorId: true },
      });
      if (
        parentMsg &&
        parentMsg.authorId !== req.user!.id &&
        notifyMap.get(parentMsg.authorId) !== "MUTED"
      ) {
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
            body: msg.isEncrypted ? "Encrypted message" : msg.body.slice(0, 180),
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
      const audience = new Set(channelPrefs.map((m) => m.userId));
      if (channel.isPrivate && channel.type !== "DM") {
        const admins = await prisma.workspaceMember.findMany({
          where: { workspaceId: req.workspaceId!, role: { in: ["OWNER", "ADMIN"] } },
          select: { userId: true },
        });
        for (const a of admins) audience.add(a.userId);
      }
      for (const uid of audience) {
        if (uid !== req.user!.id && notifyMap.get(uid) !== "MUTED") {
          emitToUser(uid, "chat:activity", activityPayload);
        }
      }

      // Notify DM recipient directly in Inbox
      if (channel.type === "DM") {
        for (const uid of audience) {
          if (uid === req.user!.id || notifyMap.get(uid) === "MUTED") continue;
          const dmInbox = await prisma.inboxItem.create({
            data: {
              workspaceId: req.workspaceId!,
              recipientId: uid,
              actorId: req.user!.id,
              type: "COMMENT",
              title: `${msg.author.name} sent you a direct message`,
              subtitle: "Direct message",
              body: msg.isEncrypted ? "Encrypted message" : msg.body.slice(0, 180),
              channelId: channel.id,
            },
            include: { actor: { select: userSummarySelect } },
          });
          emitToUser(uid, "inbox:new", dmInbox);
          if (!isUserOnline(uid) && shouldSendMessageEmail(req.user!.id, uid)) {
            const recipient = await prisma.user.findUnique({
              where: { id: uid },
              select: { name: true, email: true },
            });
            if (recipient?.email) {
              const webBase = allowedOrigins[0] || "http://localhost:5173";
              void sendEmail(
                messageEmail({
                  to: recipient.email,
                  recipientName: recipient.name,
                  senderName: msg.author.name,
                  senderColor: msg.author.avatarColor,
                  contextLabel: "Direct message",
                  preview: msg.body,
                  isEncrypted: msg.isEncrypted,
                  openUrl: `${webBase}/app/chat?channel=${encodeURIComponent(channel.id)}`,
                })
              ).catch(() => {});
            }
          }
        }
      }
    } else {
      emitToWorkspace(req.workspaceId!, "chat:activity", activityPayload);
    }

    // Parse @mentions inside non-DM channels (only possible on legacy plaintext messages; E2EE bodies are opaque)
    if (channel.type !== "DM" && !msg.isEncrypted && msg.body.includes("@")) {
      const lowerBody = msg.body.toLowerCase();
      const wsMembers = await prisma.workspaceMember.findMany({
        where: { workspaceId: req.workspaceId! },
        include: { user: { select: { id: true, name: true, email: true, username: true } } },
      });
      const allowedSet = channel.isPrivate ? new Set(channelPrefs.map((m) => m.userId)) : null;

      for (const m of wsMembers) {
        if (m.user.id === req.user!.id) continue;
        if (notifyMap.get(m.user.id) === "MUTED") continue;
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
        if (!isUserOnline(m.user.id) && shouldSendMessageEmail(req.user!.id, m.user.id)) {
          const webBase = allowedOrigins[0] || "http://localhost:5173";
          void sendEmail(
            messageEmail({
              to: m.user.email,
              recipientName: m.user.name,
              senderName: msg.author.name,
              senderColor: msg.author.avatarColor,
              contextLabel: `#${channel.name}`,
              preview: msg.body,
              isMention: true,
              openUrl: `${webBase}/app/chat?channel=${encodeURIComponent(channel.id)}`,
            })
          ).catch(() => {});
        }
      }
    }

    void dispatchWebhookEvent(req.workspaceId!, "message.created", {
      channelId: channel.id,
      channelName: channel.name,
      author: msg.author.name,
      body: msg.isEncrypted ? "Encrypted message" : msg.body.slice(0, 200),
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
      data: {
        body: req.body.body,
        ...(req.body.isEncrypted !== undefined
          ? {
              isEncrypted: Boolean(req.body.isEncrypted),
              encryptionAlgo: req.body.isEncrypted ? req.body.encryptionAlgo ?? null : null,
              encryptionIv: req.body.isEncrypted ? req.body.encryptionIv ?? null : null,
              senderKeyVersion: req.body.isEncrypted ? req.body.senderKeyVersion ?? null : null,
              recipientKeyVersion: req.body.isEncrypted
                ? req.body.recipientKeyVersion ?? null
                : null,
            }
          : {}),
        editedAt: new Date(),
      },
      include: {
        author: { select: userSummarySelect },
        linkedTask: { select: { id: true, code: true, title: true, status: true } },
        _count: { select: { replies: true } },
      },
    });
    const dto = serializeMessage(updated);
    emitToChannel(updated.channelId, "chat:message:updated", dto);
    res.json(dto);
  })
);

chatRouter.post(
  "/:wid/messages/:mid/pin",
  requireWorkspaceMember,
  requirePermission("projects:manage"),
  asyncHandler(async (req, res) => {
    const msg = await prisma.message.findFirst({
      where: { id: req.params.mid, channel: { workspaceId: req.workspaceId! } },
    });
    if (!msg) throw AppError.notFound("Message not found");
    await assertChannelAccess(req.workspaceId!, msg.channelId, req.user!.id, req.workspaceRole);

    const nextPinned = !msg.isPinned;
    const updated = await prisma.message.update({
      where: { id: msg.id },
      data: {
        isPinned: nextPinned,
        pinnedAt: nextPinned ? new Date() : null,
        pinnedById: nextPinned ? req.user!.id : null,
      },
      include: {
        author: { select: userSummarySelect },
        linkedTask: { select: { id: true, code: true, title: true, status: true } },
        _count: { select: { replies: true } },
      },
    });
    const dto = serializeMessage(updated);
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
    const now = new Date();
    await prisma.channelMember.upsert({
      where: { channelId_userId: { channelId: channel.id, userId: req.user!.id } },
      update: { lastReadAt: now },
      create: { channelId: channel.id, userId: req.user!.id, lastReadAt: now },
    });
    emitToChannel(channel.id, "chat:read", {
      channelId: channel.id,
      userId: req.user!.id,
      lastReadAt: now.toISOString(),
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
    const cutoff = await getMemberHistoryCutoff(msg.channelId, req.user!.id);
    if (cutoff && msg.createdAt < cutoff) {
      throw AppError.forbidden("You do not have access to this historical message");
    }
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
        title: req.body.title || (msg.isEncrypted ? "Task from encrypted message" : msg.body.slice(0, 120)),
        description: msg.isEncrypted
          ? `Created from encrypted message in #${msg.channel.name}.`
          : `Created from #${msg.channel.name}:\n\n${msg.body}`,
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

    emitToChannel(msg.channelId, "chat:message:updated", serializeMessage(updatedMsg));
    void emitToTaskAudience(req.workspaceId!, task, "task:created", task);
    res.status(201).json(task);
  })
);
