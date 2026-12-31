import { Router } from "express";
import { createDailyUpdateSchema } from "@taskly/shared";
import { prisma } from "../../config/prisma.js";
import { getAccessibleProjectIds, getTaskVisibilityWhere } from "../../core/access.js";
import { asyncHandler } from "../../core/async-handler.js";
import { userSummarySelect } from "../../core/serializers.js";
import { dispatchWebhookEvent } from "../../core/webhooks.js";
import {
  authenticate,
  requirePermission,
  requireWorkspaceMember,
  validateBody,
} from "../../middleware/index.js";
import { emitToWorkspace } from "../../realtime/socket.js";

export const updateRouter = Router();
updateRouter.use(authenticate);

updateRouter.get(
  "/:wid/updates",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const date = typeof req.query.date === "string" ? req.query.date : undefined;
    const updates = await prisma.dailyUpdate.findMany({
      where: {
        workspaceId: req.workspaceId!,
        ...(date ? { date } : {}),
      },
      include: { author: { select: userSummarySelect } },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: 60,
    });

    const accessibleProjectIds = await getAccessibleProjectIds(
      req.workspaceId!,
      req.user!.id,
      req.workspaceRole
    );
    const allTaskIds = Array.from(new Set(updates.flatMap((u) => u.linkedTaskIds)));
    const linkedTasksMap = new Map(
      (
        await prisma.task.findMany({
          where: {
            id: { in: allTaskIds },
            workspaceId: req.workspaceId!,
            projectId: { in: accessibleProjectIds },
            ...getTaskVisibilityWhere(req.user!.id, req.workspaceRole),
          },
          select: { id: true, code: true, title: true, status: true },
        })
      ).map((t) => [t.id, t])
    );

    res.json(
      updates.map((u) => ({
        id: u.id,
        workspaceId: u.workspaceId,
        author: u.author,
        date: u.date,
        yesterday: u.yesterday,
        today: u.today,
        blockers: u.blockers,
        mood: u.mood,
        linkedTaskIds: u.linkedTaskIds,
        linkedTasks: u.linkedTaskIds
          .map((id) => linkedTasksMap.get(id))
          .filter((x): x is NonNullable<typeof x> => Boolean(x)),
        createdAt: u.createdAt.toISOString(),
      }))
    );
  })
);

updateRouter.post(
  "/:wid/updates",
  requireWorkspaceMember,
  requirePermission("updates:post"),
  validateBody(createDailyUpdateSchema),
  asyncHandler(async (req, res) => {
    const date = req.body.date || new Date().toISOString().slice(0, 10);
    const update = await prisma.dailyUpdate.upsert({
      where: {
        workspaceId_authorId_date: {
          workspaceId: req.workspaceId!,
          authorId: req.user!.id,
          date,
        },
      },
      update: {
        yesterday: req.body.yesterday,
        today: req.body.today,
        blockers: req.body.blockers ?? null,
        mood: req.body.mood,
        linkedTaskIds: req.body.linkedTaskIds,
      },
      create: {
        workspaceId: req.workspaceId!,
        authorId: req.user!.id,
        date,
        yesterday: req.body.yesterday,
        today: req.body.today,
        blockers: req.body.blockers ?? null,
        mood: req.body.mood,
        linkedTaskIds: req.body.linkedTaskIds,
      },
      include: { author: { select: userSummarySelect } },
    });

    const dto = {
      id: update.id,
      workspaceId: update.workspaceId,
      author: update.author,
      date: update.date,
      yesterday: update.yesterday,
      today: update.today,
      blockers: update.blockers,
      mood: update.mood,
      linkedTaskIds: update.linkedTaskIds,
      linkedTasks: [],
      createdAt: update.createdAt.toISOString(),
    };

    emitToWorkspace(req.workspaceId!, "update:created", dto);
    void dispatchWebhookEvent(req.workspaceId!, "update.posted", {
      id: update.id,
      author: update.author.name,
      date: update.date,
      mood: update.mood,
    });
    res.status(201).json(dto);
  })
);
