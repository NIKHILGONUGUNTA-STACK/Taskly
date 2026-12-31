import { Router } from "express";
import { TASK_PRIORITIES, TASK_STATUSES } from "@taskly/shared";
import { prisma } from "../../config/prisma.js";
import { getAccessibleProjectIds, getTaskVisibilityWhere } from "../../core/access.js";
import { asyncHandler } from "../../core/async-handler.js";
import {
  isTaskOverdue,
  serializeTask,
  taskInclude,
  userSummarySelect,
} from "../../core/serializers.js";
import { authenticate, requireWorkspaceMember } from "../../middleware/index.js";

export const analyticsRouter = Router();
analyticsRouter.use(authenticate);

analyticsRouter.get(
  "/:wid/analytics/dashboard",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const wid = req.workspaceId!;
    const accessibleProjectIds = await getAccessibleProjectIds(
      wid,
      req.user!.id,
      req.workspaceRole
    );
    const todayStr = new Date().toISOString().slice(0, 10);
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);

    const [tasks, projects, membersCount, meetings, updatesToday, recentUpdates, unreadInbox] =
      await Promise.all([
        prisma.task.findMany({
          where: {
            workspaceId: wid,
            projectId: { in: accessibleProjectIds },
            ...getTaskVisibilityWhere(req.user!.id, req.workspaceRole),
          },
          include: taskInclude,
          orderBy: { updatedAt: "desc" },
        }),
        prisma.project.findMany({
          where: { workspaceId: wid, id: { in: accessibleProjectIds } },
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
          },
          orderBy: { updatedAt: "desc" },
        }),
        prisma.workspaceMember.count({ where: { workspaceId: wid } }),
        prisma.meeting.findMany({
          where: {
            workspaceId: wid,
            startTime: { gte: startOfToday },
            OR: [{ projectId: null }, { projectId: { in: accessibleProjectIds } }],
          },
          include: {
            project: { select: { id: true, name: true, key: true, color: true } },
            team: { select: { id: true, name: true, color: true } },
            organizer: { select: userSummarySelect },
            participants: { include: { user: { select: userSummarySelect } } },
            actionItems: {
              include: {
                assignee: { select: userSummarySelect },
                task: { select: { id: true, code: true } },
              },
            },
          },
          orderBy: { startTime: "asc" },
          take: 4,
        }),
        prisma.dailyUpdate.count({ where: { workspaceId: wid, date: todayStr } }),
        prisma.dailyUpdate.findMany({
          where: { workspaceId: wid },
          include: { author: { select: userSummarySelect } },
          orderBy: { createdAt: "desc" },
          take: 4,
        }),
        prisma.inboxItem.count({
          where: { workspaceId: wid, recipientId: req.user!.id, isRead: false, isArchived: false },
        }),
      ]);

    const total = tasks.length;
    const completed = tasks.filter((t) => t.status === "DONE").length;
    const inProgress = tasks.filter((t) => t.status === "IN_PROGRESS").length;
    const inReview = tasks.filter((t) => t.status === "IN_REVIEW").length;
    const overdue = tasks.filter((t) => isTaskOverdue(t)).length;

    // 6-day rolling completion bars computed strictly from real completedAt timestamps
    const weeklyProgress = [];
    for (let i = 5; i >= 0; i--) {
      const day = new Date();
      day.setDate(day.getDate() - i);
      const label = day.toLocaleDateString("en-US", { day: "2-digit", month: "short" });
      const dayStart = new Date(day);
      dayStart.setHours(0, 0, 0, 0);
      const dayEnd = new Date(day);
      dayEnd.setHours(23, 59, 59, 999);
      const doneCount = tasks.filter(
        (t) =>
          t.completedAt &&
          t.completedAt.getTime() >= dayStart.getTime() &&
          t.completedAt.getTime() <= dayEnd.getTime()
      ).length;
      const pct = total ? Math.round((doneCount / total) * 100) : 0;
      weeklyProgress.push({
        label,
        completed: doneCount,
        total,
        percent: pct,
      });
    }

    // Real week-over-week completion delta from completedAt timestamps
    const nowMs = Date.now();
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    const thisWeekDone = tasks.filter(
      (t) => t.completedAt && nowMs - t.completedAt.getTime() <= sevenDaysMs
    ).length;
    const prevWeekDone = tasks.filter(
      (t) =>
        t.completedAt &&
        nowMs - t.completedAt.getTime() > sevenDaysMs &&
        nowMs - t.completedAt.getTime() <= sevenDaysMs * 2
    ).length;
    const weeklyDeltaPercent =
      prevWeekDone > 0
        ? Math.round(((thisWeekDone - prevWeekDone) / prevWeekDone) * 100)
        : thisWeekDone > 0
        ? 100
        : 0;

    const featuredRaw = projects[0] ?? null;
    const featuredProject = featuredRaw
      ? {
          id: featuredRaw.id,
          workspaceId: featuredRaw.workspaceId,
          folderId: featuredRaw.folderId,
          teamId: featuredRaw.teamId,
          leadId: featuredRaw.leadId,
          name: featuredRaw.name,
          key: featuredRaw.key,
          description: featuredRaw.description,
          color: featuredRaw.color,
          status: featuredRaw.status,
          startDate: featuredRaw.startDate?.toISOString() ?? null,
          dueDate: featuredRaw.dueDate?.toISOString() ?? null,
          progress: featuredRaw.tasks.length
            ? Math.round(
                (featuredRaw.tasks.filter((t) => t.status === "DONE").length /
                  featuredRaw.tasks.length) *
                  100
              )
            : 0,
          taskCount: featuredRaw.tasks.length,
          completedCount: featuredRaw.tasks.filter((t) => t.status === "DONE").length,
          overdueCount: featuredRaw.tasks.filter((t) => isTaskOverdue(t)).length,
          lead: featuredRaw.lead,
          team: featuredRaw.team,
          folder: featuredRaw.folder,
          sections: featuredRaw.sections,
          linkedChannelId: featuredRaw.channels[0]?.id ?? null,
        }
      : null;

    const todaysTasks = tasks
      .filter((t) => {
        if (!t.dueDate) return false;
        return t.dueDate.getTime() <= endOfToday.getTime() && t.status !== "DONE";
      })
      .slice(0, 5)
      .map(serializeTask);

    const summaryTasks = tasks
      .filter((t) => t.status !== "BACKLOG")
      .slice(0, 3)
      .map(serializeTask);

    const meetingsToday = meetings.filter(
      (m) => m.startTime.getTime() <= endOfToday.getTime()
    ).length;

    res.json({
      totals: {
        tasks: total,
        completed,
        inProgress,
        inReview,
        overdue,
        projects: projects.length,
        members: membersCount,
        meetingsToday,
        updatesToday,
        unreadInbox,
      },
      completionRate: total ? Math.round((completed / total) * 100) : 0,
      inProgressRate: total ? Math.round(((inProgress + inReview) / total) * 100) : 0,
      weeklyDeltaPercent,
      weeklyProgress,
      featuredProject,
      todaysTasks,
      summaryTasks,
      recentUpdates: recentUpdates.map((u) => ({
        id: u.id,
        workspaceId: u.workspaceId,
        author: u.author,
        date: u.date,
        yesterday: u.yesterday,
        today: u.today,
        blockers: u.blockers,
        mood: u.mood,
        linkedTaskIds: u.linkedTaskIds,
        linkedTasks: [],
        createdAt: u.createdAt.toISOString(),
      })),
      upcomingMeetings: meetings.map((m) => ({
        id: m.id,
        workspaceId: m.workspaceId,
        roomCode: m.roomCode,
        title: m.title,
        description: m.description,
        agenda: m.agenda,
        notes: m.notes,
        status: m.status,
        startTime: m.startTime.toISOString(),
        endTime: m.endTime.toISOString(),
        meetingLink: m.meetingLink,
        channelId: m.channelId,
        project: m.project,
        team: m.team,
        organizer: m.organizer,
        participants: m.participants.map((p) => ({ user: p.user, rsvp: p.rsvp })),
        actionItems: m.actionItems.map((a) => ({
          id: a.id,
          title: a.title,
          assigneeId: a.assigneeId,
          assignee: a.assignee,
          dueDate: a.dueDate?.toISOString() ?? null,
          taskId: a.taskId,
          taskCode: a.task?.code ?? null,
          isDone: a.isDone,
        })),
      })),
    });
  })
);

analyticsRouter.get(
  "/:wid/analytics/detailed",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const wid = req.workspaceId!;
    const accessibleProjectIds = await getAccessibleProjectIds(
      wid,
      req.user!.id,
      req.workspaceRole
    );
    const [tasks, members, projects, updates] = await Promise.all([
      prisma.task.findMany({
        where: {
          workspaceId: wid,
          projectId: { in: accessibleProjectIds },
          ...getTaskVisibilityWhere(req.user!.id, req.workspaceRole),
        },
      }),
      prisma.workspaceMember.findMany({
        where: { workspaceId: wid },
        include: { user: { select: userSummarySelect } },
      }),
      prisma.project.findMany({
        where: { workspaceId: wid, id: { in: accessibleProjectIds } },
        include: {
          lead: { select: { name: true } },
          tasks: {
            where: getTaskVisibilityWhere(req.user!.id, req.workspaceRole),
            select: { status: true, dueDate: true },
          },
        },
      }),
      prisma.dailyUpdate.findMany({ where: { workspaceId: wid } }),
    ]);

    const statusBreakdown = TASK_STATUSES.map((status) => ({
      status,
      count: tasks.filter((t) => t.status === status).length,
    }));

    const priorityBreakdown = TASK_PRIORITIES.map((priority) => ({
      priority,
      count: tasks.filter((t) => t.priority === priority).length,
    }));

    const workloadByMember = members.map((m) => {
      const assignedTasks = tasks.filter((t) => t.assigneeId === m.userId);
      return {
        user: m.user,
        assigned: assignedTasks.length,
        completed: assignedTasks.filter((t) => t.status === "DONE").length,
        inReview: assignedTasks.filter((t) => t.status === "IN_REVIEW").length,
        overdue: assignedTasks.filter((t) => isTaskOverdue(t)).length,
      };
    });

    const projectHealth = projects.map((p) => {
      const total = p.tasks.length;
      const completed = p.tasks.filter((t) => t.status === "DONE").length;
      const overdue = p.tasks.filter((t) => isTaskOverdue(t)).length;
      return {
        id: p.id,
        name: p.name,
        key: p.key,
        color: p.color,
        progress: total ? Math.round((completed / total) * 100) : 0,
        total,
        completed,
        overdue,
        leadName: p.lead?.name ?? null,
      };
    });

    const standupRate7d = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dateStr = d.toISOString().slice(0, 10);
      standupRate7d.push({
        date: d.toLocaleDateString("en-US", { weekday: "short" }),
        count: updates.filter((u) => u.date === dateStr).length,
        totalMembers: members.length,
      });
    }

    const doneWithDue = tasks.filter((t) => t.status === "DONE" && t.dueDate && t.completedAt);
    const onTime = doneWithDue.filter(
      (t) => t.completedAt!.getTime() <= new Date(t.dueDate!).setHours(23, 59, 59, 999)
    ).length;

    res.json({
      statusBreakdown,
      priorityBreakdown,
      workloadByMember,
      projectHealth,
      standupRate7d,
      onTimeRate: doneWithDue.length ? Math.round((onTime / doneWithDue.length) * 100) : 0,
    });
  })
);
