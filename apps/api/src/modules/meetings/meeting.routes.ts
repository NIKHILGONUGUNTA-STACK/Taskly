import crypto from "crypto";
import { Router } from "express";
import {
  convertActionItemSchema,
  createActionItemSchema,
  createMeetingSchema,
  updateMeetingSchema,
} from "@taskly/shared";
import { allowedOrigins } from "../../config/env.js";
import { prisma } from "../../config/prisma.js";
import { asyncHandler } from "../../core/async-handler.js";
import { AppError } from "../../core/errors.js";
import { parseOptionalDate } from "../../core/jwt.js";
import { sendEmail } from "../../core/mailer.js";
import { userSummarySelect } from "../../core/serializers.js";
import { dispatchWebhookEvent } from "../../core/webhooks.js";
import {
  authenticate,
  requirePermission,
  requireWorkspaceMember,
  validateBody,
} from "../../middleware/index.js";
import { emitToUser, emitToWorkspace, notifyMeetingEnded } from "../../realtime/socket.js";

const meetingInclude = {
  project: { select: { id: true, name: true, key: true, color: true } },
  team: { select: { id: true, name: true, color: true } },
  organizer: { select: userSummarySelect },
  participants: { include: { user: { select: userSummarySelect } } },
  actionItems: {
    include: {
      assignee: { select: userSummarySelect },
      task: { select: { id: true, code: true } },
    },
    orderBy: { createdAt: "asc" as const },
  },
};

function serializeMeeting(m: {
  id: string;
  workspaceId: string;
  roomCode: string;
  title: string;
  description: string | null;
  agenda: string | null;
  notes: string | null;
  status: string;
  startTime: Date;
  endTime: Date;
  meetingLink: string | null;
  channelId: string | null;
  project: { id: string; name: string; key: string; color: string } | null;
  team: { id: string; name: string; color: string } | null;
  organizer: unknown;
  participants: { user: unknown; rsvp: string }[];
  actionItems: {
    id: string;
    title: string;
    assigneeId: string | null;
    assignee: unknown;
    dueDate: Date | null;
    taskId: string | null;
    task: { id: string; code: string } | null;
    isDone: boolean;
  }[];
}) {
  return {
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
  };
}

export const meetingRouter = Router();
meetingRouter.use(authenticate);

meetingRouter.get(
  "/:wid/meetings",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const meetings = await prisma.meeting.findMany({
      where: { workspaceId: req.workspaceId! },
      include: meetingInclude,
      orderBy: { startTime: "asc" },
    });
    res.json(meetings.map(serializeMeeting));
  })
);

meetingRouter.post(
  "/:wid/meetings",
  requireWorkspaceMember,
  requirePermission("meetings:create"),
  validateBody(createMeetingSchema),
  asyncHandler(async (req, res) => {
    const data = req.body;
    const roomCode = `taskly-${crypto.randomBytes(4).toString("hex")}`;
    const participants = Array.from(new Set([req.user!.id, ...(data.participantIds ?? [])]));

    const meeting = await prisma.meeting.create({
      data: {
        workspaceId: req.workspaceId!,
        roomCode,
        title: data.title,
        description: data.description ?? null,
        agenda: data.agenda ?? null,
        startTime: new Date(data.startTime),
        endTime: new Date(data.endTime),
        projectId: data.projectId ?? null,
        teamId: data.teamId ?? null,
        channelId: data.channelId ?? null,
        organizerId: req.user!.id,
        meetingLink: data.meetingLink ?? null,
        participants: {
          create: participants.map((userId) => ({ userId, rsvp: "ACCEPTED" })),
        },
      },
      include: meetingInclude,
    });

    for (const uid of participants) {
      if (uid === req.user!.id) continue;
      const item = await prisma.inboxItem.create({
        data: {
          workspaceId: req.workspaceId!,
          recipientId: uid,
          actorId: req.user!.id,
          type: "MEETING",
          title: `Meeting: ${meeting.title}`,
          subtitle: `${meeting.startTime.toUTCString().replace("GMT", "UTC")}`,
          body: meeting.agenda || meeting.description || "You were invited to a meeting.",
          meetingId: meeting.id,
        },
        include: { actor: { select: userSummarySelect } },
      });
      emitToUser(uid, "inbox:new", item);
    }

    if (data.notifyEmail !== false) {
      const webBase = allowedOrigins[0] || "http://localhost:5173";
      const joinUrl = `${webBase}/app/meetings?room=${encodeURIComponent(meeting.roomCode)}`;
      const timeLabel = `${meeting.startTime.toUTCString().replace("GMT", "UTC")} – ${meeting.endTime.toUTCString().replace("GMT", "UTC")}`;
      const reminderNote =
        data.reminderMinutes !== undefined && data.reminderMinutes !== null
          ? `Reminder preference: ${data.reminderMinutes === 0 ? "at start time" : `${data.reminderMinutes} min before`}.`
          : "";
      for (const p of meeting.participants) {
        if (p.user.id === req.user!.id && participants.length > 1) continue;
        void sendEmail({
          to: p.user.email,
          subject: `Invite: ${meeting.title}`,
          text: [
            `Hi ${p.user.name},`,
            `${req.user!.name} scheduled "${meeting.title}".`,
            `When: ${timeLabel}`,
            meeting.agenda ? `Agenda: ${meeting.agenda}` : "",
            reminderNote,
          ]
            .filter(Boolean)
            .join("\n"),
          actionUrl: meeting.meetingLink || joinUrl,
          actionLabel: "Join meeting",
        }).catch(() => {});
      }
    }

    const dto = serializeMeeting(meeting);
    void dispatchWebhookEvent(req.workspaceId!, "meeting.scheduled", {
      id: meeting.id,
      title: meeting.title,
      startTime: dto.startTime,
    });
    res.status(201).json(dto);
  })
);

meetingRouter.get(
  "/:wid/meetings/:mid",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const meeting = await prisma.meeting.findFirst({
      where: { id: req.params.mid, workspaceId: req.workspaceId! },
      include: meetingInclude,
    });
    if (!meeting) throw AppError.notFound("Meeting not found");
    res.json(serializeMeeting(meeting));
  })
);

meetingRouter.patch(
  "/:wid/meetings/:mid",
  requireWorkspaceMember,
  requirePermission("meetings:join"),
  validateBody(updateMeetingSchema),
  asyncHandler(async (req, res) => {
    const existing = await prisma.meeting.findFirst({
      where: { id: req.params.mid, workspaceId: req.workspaceId! },
    });
    if (!existing) throw AppError.notFound("Meeting not found");
    const isHostOrAdmin =
      existing.organizerId === req.user!.id ||
      req.workspaceRole === "OWNER" ||
      req.workspaceRole === "ADMIN";
    if (
      (req.body.status === "ENDED" ||
        req.body.status === "CANCELLED" ||
        req.body.title !== undefined ||
        req.body.startTime !== undefined ||
        req.body.endTime !== undefined) &&
      !isHostOrAdmin
    ) {
      throw AppError.forbidden("Only the meeting host or an admin can modify this meeting");
    }
    const updated = await prisma.meeting.update({
      where: { id: existing.id },
      data: {
        ...req.body,
        startTime: req.body.startTime ? new Date(req.body.startTime) : undefined,
        endTime: req.body.endTime ? new Date(req.body.endTime) : undefined,
      },
      include: meetingInclude,
    });
    if (req.body.status === "ENDED" || req.body.status === "CANCELLED") {
      notifyMeetingEnded(updated.roomCode);
    }
    res.json(serializeMeeting(updated));
  })
);

meetingRouter.delete(
  "/:wid/meetings/:mid",
  requireWorkspaceMember,
  requirePermission("meetings:create"),
  asyncHandler(async (req, res) => {
    const existing = await prisma.meeting.findFirst({
      where: { id: req.params.mid, workspaceId: req.workspaceId! },
    });
    if (!existing) throw AppError.notFound("Meeting not found");
    const isHostOrAdmin =
      existing.organizerId === req.user!.id ||
      req.workspaceRole === "OWNER" ||
      req.workspaceRole === "ADMIN";
    if (!isHostOrAdmin) {
      throw AppError.forbidden("Only the meeting host or an admin can delete this meeting");
    }
    notifyMeetingEnded(existing.roomCode);
    await prisma.meeting.delete({ where: { id: existing.id } });
    res.json({ ok: true });
  })
);

meetingRouter.post(
  "/:wid/meetings/:mid/invite",
  requireWorkspaceMember,
  requirePermission("meetings:join"),
  asyncHandler(async (req, res) => {
    const meeting = await prisma.meeting.findFirst({
      where: { id: req.params.mid, workspaceId: req.workspaceId! },
      include: meetingInclude,
    });
    if (!meeting) throw AppError.notFound("Meeting not found");
    const isHostOrAdmin =
      meeting.organizerId === req.user!.id ||
      req.workspaceRole === "OWNER" ||
      req.workspaceRole === "ADMIN";
    if (!isHostOrAdmin) {
      throw AppError.forbidden("Only the meeting host or an admin can invite participants");
    }
    const targetUserId = typeof req.body?.userId === "string" ? req.body.userId : "";
    if (!targetUserId) throw AppError.badRequest("userId is required");
    const wsMember = await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId: req.workspaceId!, userId: targetUserId } },
      include: { user: { select: userSummarySelect } },
    });
    if (!wsMember) throw AppError.badRequest("User is not a member of this workspace");

    await prisma.meetingParticipant.upsert({
      where: { meetingId_userId: { meetingId: meeting.id, userId: targetUserId } },
      update: { rsvp: "ACCEPTED" },
      create: { meetingId: meeting.id, userId: targetUserId, rsvp: "ACCEPTED" },
    });

    const webBase = allowedOrigins[0] || "http://localhost:5173";
    const joinUrl = `${webBase}/app/meetings?room=${encodeURIComponent(meeting.roomCode)}`;
    if (targetUserId !== req.user!.id) {
      const item = await prisma.inboxItem.create({
        data: {
          workspaceId: req.workspaceId!,
          recipientId: targetUserId,
          actorId: req.user!.id,
          type: "MEETING",
          title: `Invited to join: ${meeting.title}`,
          subtitle: meeting.startTime.toUTCString().replace("GMT", "UTC"),
          body: `Join link: ${joinUrl}`,
          meetingId: meeting.id,
        },
        include: { actor: { select: userSummarySelect } },
      });
      emitToUser(targetUserId, "inbox:new", item);
      void sendEmail({
        to: wsMember.user.email,
        subject: `Invite: ${meeting.title}`,
        text: `Hi ${wsMember.user.name},\n${req.user!.name} invited you to "${meeting.title}".`,
        actionUrl: joinUrl,
        actionLabel: "Join meeting",
      }).catch(() => {});
    }

    const updated = await prisma.meeting.findUnique({
      where: { id: meeting.id },
      include: meetingInclude,
    });
    res.json(serializeMeeting(updated!));
  })
);

meetingRouter.post(
  "/:wid/meetings/:mid/remind",
  requireWorkspaceMember,
  requirePermission("meetings:join"),
  asyncHandler(async (req, res) => {
    const meeting = await prisma.meeting.findFirst({
      where: { id: req.params.mid, workspaceId: req.workspaceId! },
      include: meetingInclude,
    });
    if (!meeting) throw AppError.notFound("Meeting not found");

    const webBase = allowedOrigins[0] || "http://localhost:5173";
    const joinUrl = `${webBase}/app/meetings?room=${encodeURIComponent(meeting.roomCode)}`;
    const when = meeting.startTime.toUTCString().replace("GMT", "UTC");
    let count = 0;

    for (const p of meeting.participants) {
      await sendEmail({
        to: p.user.email,
        subject: `Reminder: ${meeting.title}`,
        text: [
          `Hi ${p.user.name},`,
          `Reminder for "${meeting.title}" scheduled at ${when}.`,
          meeting.agenda ? `Agenda: ${meeting.agenda}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
        actionUrl: meeting.meetingLink || joinUrl,
        actionLabel: "Join meeting",
      }).catch(() => {});

      if (p.user.id !== req.user!.id) {
        const item = await prisma.inboxItem.create({
          data: {
            workspaceId: req.workspaceId!,
            recipientId: p.user.id,
            actorId: req.user!.id,
            type: "MEETING",
            title: `Reminder: ${meeting.title}`,
            subtitle: when,
            body: `Join link: ${meeting.meetingLink || joinUrl}`,
            meetingId: meeting.id,
          },
          include: { actor: { select: userSummarySelect } },
        });
        emitToUser(p.user.id, "inbox:new", item);
      }
      count += 1;
    }

    res.json({ ok: true, notified: count });
  })
);

meetingRouter.patch(
  "/:wid/meetings/:mid/action-items/:aid",
  requireWorkspaceMember,
  requirePermission("meetings:join"),
  asyncHandler(async (req, res) => {
    const existing = await prisma.meetingActionItem.findFirst({
      where: { id: req.params.aid, meetingId: req.params.mid },
      include: { meeting: true },
    });
    if (!existing || existing.meeting.workspaceId !== req.workspaceId!) {
      throw AppError.notFound("Action item not found");
    }
    const updated = await prisma.meetingActionItem.update({
      where: { id: existing.id },
      data: {
        isDone:
          typeof req.body?.isDone === "boolean" ? req.body.isDone : existing.isDone,
        title:
          typeof req.body?.title === "string" && req.body.title.trim()
            ? req.body.title.trim().slice(0, 200)
            : existing.title,
      },
      include: {
        assignee: { select: userSummarySelect },
        task: { select: { id: true, code: true } },
      },
    });
    res.json({
      id: updated.id,
      title: updated.title,
      assigneeId: updated.assigneeId,
      assignee: updated.assignee,
      dueDate: updated.dueDate?.toISOString() ?? null,
      taskId: updated.taskId,
      taskCode: updated.task?.code ?? null,
      isDone: updated.isDone,
    });
  })
);

meetingRouter.delete(
  "/:wid/meetings/:mid/action-items/:aid",
  requireWorkspaceMember,
  requirePermission("meetings:join"),
  asyncHandler(async (req, res) => {
    const existing = await prisma.meetingActionItem.findFirst({
      where: { id: req.params.aid, meetingId: req.params.mid },
      include: { meeting: true },
    });
    if (!existing || existing.meeting.workspaceId !== req.workspaceId!) {
      throw AppError.notFound("Action item not found");
    }
    await prisma.meetingActionItem.delete({ where: { id: existing.id } });
    res.json({ ok: true });
  })
);

meetingRouter.post(
  "/:wid/meetings/:mid/action-items",
  requireWorkspaceMember,
  requirePermission("meetings:join"),
  validateBody(createActionItemSchema),
  asyncHandler(async (req, res) => {
    const meeting = await prisma.meeting.findFirst({
      where: { id: req.params.mid, workspaceId: req.workspaceId! },
    });
    if (!meeting) throw AppError.notFound("Meeting not found");
    const item = await prisma.meetingActionItem.create({
      data: {
        meetingId: meeting.id,
        title: req.body.title,
        assigneeId: req.body.assigneeId ?? null,
        dueDate: parseOptionalDate(req.body.dueDate),
      },
      include: {
        assignee: { select: userSummarySelect },
        task: { select: { id: true, code: true } },
      },
    });
    res.status(201).json({
      id: item.id,
      title: item.title,
      assigneeId: item.assigneeId,
      assignee: item.assignee,
      dueDate: item.dueDate?.toISOString() ?? null,
      taskId: item.taskId,
      taskCode: item.task?.code ?? null,
      isDone: item.isDone,
    });
  })
);

meetingRouter.post(
  "/:wid/meetings/:mid/action-items/:aid/convert-task",
  requireWorkspaceMember,
  requirePermission("tasks:create"),
  validateBody(convertActionItemSchema),
  asyncHandler(async (req, res) => {
    const item = await prisma.meetingActionItem.findFirst({
      where: { id: req.params.aid, meetingId: req.params.mid },
      include: { meeting: true },
    });
    if (!item || item.meeting.workspaceId !== req.workspaceId!) {
      throw AppError.notFound("Action item not found");
    }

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
    const assigneeId = item.assigneeId ?? req.user!.id;
    const task = await prisma.task.create({
      data: {
        workspaceId: req.workspaceId!,
        projectId: project.id,
        code,
        title: item.title,
        description: `Action item from meeting "${item.meeting.title}"`,
        status: "TODO",
        priority: req.body.priority,
        assigneeId,
        assignedById: req.user!.id,
        dueDate: item.dueDate,
        tags: ["meeting-action"],
      },
    });

    await prisma.meetingActionItem.update({
      where: { id: item.id },
      data: { taskId: task.id },
    });

    if (assigneeId !== req.user!.id) {
      const inbox = await prisma.inboxItem.create({
        data: {
          workspaceId: req.workspaceId!,
          recipientId: assigneeId,
          actorId: req.user!.id,
          type: "ASSIGNMENT",
          title: `Action item ${code} assigned to you`,
          subtitle: item.meeting.title,
          body: item.title,
          taskId: task.id,
        },
        include: { actor: { select: userSummarySelect } },
      });
      emitToUser(assigneeId, "inbox:new", inbox);
    }

    emitToWorkspace(req.workspaceId!, "task:created", task);
    res.status(201).json({ task, actionItemId: item.id });
  })
);
