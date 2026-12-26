import { Router } from "express";
import type { CalendarEventDTO } from "@taskly/shared";
import { prisma } from "../../config/prisma.js";
import { getAccessibleProjectIds } from "../../core/access.js";
import { asyncHandler } from "../../core/async-handler.js";
import { authenticate, requireWorkspaceMember } from "../../middleware/index.js";

export const calendarRouter = Router();
calendarRouter.use(authenticate);

calendarRouter.get(
  "/:wid/calendar",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const accessibleProjectIds = await getAccessibleProjectIds(
      req.workspaceId!,
      req.user!.id,
      req.workspaceRole
    );
    const [tasks, meetings, projects] = await Promise.all([
      prisma.task.findMany({
        where: {
          workspaceId: req.workspaceId!,
          projectId: { in: accessibleProjectIds },
          dueDate: { not: null },
        },
        include: { project: { select: { name: true, color: true, key: true } } },
      }),
      prisma.meeting.findMany({
        where: {
          workspaceId: req.workspaceId!,
          OR: [{ projectId: null }, { projectId: { in: accessibleProjectIds } }],
        },
        include: { project: { select: { color: true } } },
      }),
      prisma.project.findMany({
        where: {
          workspaceId: req.workspaceId!,
          id: { in: accessibleProjectIds },
          dueDate: { not: null },
        },
      }),
    ]);

    const events: CalendarEventDTO[] = [];

    for (const t of tasks) {
      if (!t.dueDate) continue;
      events.push({
        id: `task-${t.id}`,
        kind: "TASK",
        title: `${t.code}: ${t.title}`,
        start: t.dueDate.toISOString(),
        end: null,
        color: t.status === "DONE" ? "#22C55E" : t.project.color,
        status: t.status,
        priority: t.priority,
        entityId: t.id,
        meta: t.dueTime ?? t.project.name,
      });
    }

    for (const m of meetings) {
      events.push({
        id: `meeting-${m.id}`,
        kind: "MEETING",
        title: m.title,
        start: m.startTime.toISOString(),
        end: m.endTime.toISOString(),
        color: "#6366F1",
        status: m.status,
        entityId: m.id,
        meta: m.roomCode,
      });
    }

    for (const p of projects) {
      if (!p.dueDate) continue;
      events.push({
        id: `milestone-${p.id}`,
        kind: "MILESTONE",
        title: `Milestone: ${p.name}`,
        start: p.dueDate.toISOString(),
        end: null,
        color: "#F59E0B",
        status: p.status,
        entityId: p.id,
        meta: p.key,
      });
    }

    res.json(events);
  })
);
