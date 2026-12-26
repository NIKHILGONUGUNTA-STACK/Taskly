import { Router } from "express";
import { prisma } from "../../config/prisma.js";
import { asyncHandler } from "../../core/async-handler.js";
import { userSummarySelect } from "../../core/serializers.js";
import { authenticate, requireWorkspaceMember } from "../../middleware/index.js";

export const inboxRouter = Router();
inboxRouter.use(authenticate);

inboxRouter.get(
  "/:wid/inbox",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const rawFilter =
      typeof req.query.filter === "string" ? req.query.filter.trim().toLowerCase() : "all";
    const typeMap: Record<string, string> = {
      assignment: "ASSIGNMENT",
      assignments: "ASSIGNMENT",
      review: "REVIEW",
      reviews: "REVIEW",
      mention: "MENTION",
      mentions: "MENTION",
      comment: "COMMENT",
      comments: "COMMENT",
      overdue: "OVERDUE",
      "due-soon": "OVERDUE",
      meeting: "MEETING",
      meetings: "MEETING",
      update: "UPDATE",
      updates: "UPDATE",
      system: "SYSTEM",
    };

    const where: Record<string, unknown> = {
      workspaceId: req.workspaceId!,
      recipientId: req.user!.id,
      isArchived: rawFilter === "archived",
    };
    if (rawFilter === "unread") where.isRead = false;
    else if (rawFilter === "assigned_mentions" || rawFilter === "assigned-mentions") {
      where.type = { in: ["ASSIGNMENT", "MENTION"] };
    } else if (typeMap[rawFilter]) {
      where.type = typeMap[rawFilter];
    }

    const items = await prisma.inboxItem.findMany({
      where,
      include: { actor: { select: userSummarySelect } },
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    res.json(
      items.map((i) => ({
        id: i.id,
        type: i.type,
        title: i.title,
        subtitle: i.subtitle,
        body: i.body,
        isRead: i.isRead,
        isArchived: i.isArchived,
        taskId: i.taskId,
        meetingId: i.meetingId,
        channelId: i.channelId,
        actor: i.actor,
        createdAt: i.createdAt.toISOString(),
      }))
    );
  })
);

inboxRouter.patch(
  "/:wid/inbox/:id/read",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const item = await prisma.inboxItem.updateMany({
      where: { id: req.params.id, recipientId: req.user!.id },
      data: { isRead: req.body?.isRead ?? true },
    });
    res.json({ ok: item.count > 0 });
  })
);

inboxRouter.post(
  "/:wid/inbox/read-all",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    await prisma.inboxItem.updateMany({
      where: { workspaceId: req.workspaceId!, recipientId: req.user!.id, isRead: false },
      data: { isRead: true },
    });
    res.json({ ok: true });
  })
);

inboxRouter.patch(
  "/:wid/inbox/:id/archive",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    await prisma.inboxItem.updateMany({
      where: { id: req.params.id, recipientId: req.user!.id },
      data: { isArchived: true, isRead: true },
    });
    res.json({ ok: true });
  })
);
