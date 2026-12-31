import { allowedOrigins } from "../config/env.js";
import { prisma } from "../config/prisma.js";
import { meetingReminderEmail, taskReminderEmail } from "./email-templates.js";
import { sendEmail } from "./mailer.js";
import { userSummarySelect } from "./serializers.js";
import { emitToUser } from "../realtime/socket.js";

const TICK_MS = 60 * 1000;
const INITIAL_DELAY_MS = 15 * 1000;
const MEETING_LOOKAHEAD_MIN = 15;
const MAX_EMAILS_PER_TICK = 25;

// Prevents duplicate sends within a single server run; meeting reminders also double-check InboxItem rows.
const sentKeys = new Set<string>();
const msgEmailCooldown = new Map<string, number>();

let timer: NodeJS.Timeout | null = null;
let initialTimer: NodeJS.Timeout | null = null;
let running = false;

/** Returns true if an offline message email should be sent (10-min cooldown per sender->recipient). */
export function shouldSendMessageEmail(senderId: string, recipientId: string): boolean {
  const key = `${senderId}->${recipientId}`;
  const now = Date.now();
  const prev = msgEmailCooldown.get(key) ?? 0;
  if (now - prev < 10 * 60 * 1000) return false;
  msgEmailCooldown.set(key, now);
  if (msgEmailCooldown.size > 5000) {
    const cutoff = now - 15 * 60 * 1000;
    for (const [k, ts] of msgEmailCooldown.entries()) {
      if (ts < cutoff) msgEmailCooldown.delete(k);
    }
  }
  return true;
}

function pruneSentKeys() {
  if (sentKeys.size > 10000) {
    sentKeys.clear();
  }
}

async function runReminderTick() {
  if (running) return;
  running = true;
  pruneSentKeys();

  const webBase = allowedOrigins[0] || "http://localhost:5173";
  const now = new Date();
  let sentCount = 0;

  try {
    // 1. Auto Meeting Reminders (SCHEDULED meetings starting within next 15 min)
    const lookahead = new Date(now.getTime() + MEETING_LOOKAHEAD_MIN * 60 * 1000);
    const soonStart = new Date(now.getTime() - 2 * 60 * 1000);
    const meetings = await prisma.meeting.findMany({
      where: {
        status: "SCHEDULED",
        startTime: { gte: soonStart, lte: lookahead },
      },
      include: {
        participants: {
          include: { user: { select: { id: true, name: true, email: true } } },
        },
      },
      take: 20,
    });

    for (const m of meetings) {
      if (sentCount >= MAX_EMAILS_PER_TICK) break;
      const mKey = `meeting:${m.id}:${m.startTime.toISOString()}`;
      if (sentKeys.has(mKey)) continue;

      const existingAuto = await prisma.inboxItem.findFirst({
        where: {
          meetingId: m.id,
          type: "MEETING",
          title: { startsWith: "Starting soon:" },
        },
        select: { id: true },
      });
      if (existingAuto) {
        sentKeys.add(mKey);
        continue;
      }

      sentKeys.add(mKey);
      const minsLeft = Math.max(
        1,
        Math.round((m.startTime.getTime() - now.getTime()) / 60000)
      );
      const when = m.startTime.toUTCString().replace("GMT", "UTC");
      const joinUrl =
        m.meetingLink ||
        `${webBase}/app/meetings?room=${encodeURIComponent(m.roomCode)}`;

      for (const p of m.participants) {
        if (sentCount >= MAX_EMAILS_PER_TICK) break;
        sentCount += 1;
        void sendEmail(
          meetingReminderEmail({
            to: p.user.email,
            recipientName: p.user.name,
            title: m.title,
            when,
            roomCode: m.roomCode,
            minutesUntil: minsLeft,
            agenda: m.agenda,
            joinUrl,
          })
        ).catch(() => {});

        const inboxItem = await prisma.inboxItem
          .create({
            data: {
              workspaceId: m.workspaceId,
              recipientId: p.user.id,
              actorId: m.organizerId,
              type: "MEETING",
              title: `Starting soon: ${m.title}`,
              subtitle: when,
              body: `Starts in ~${minsLeft} min`,
              meetingId: m.id,
            },
            include: { actor: { select: userSummarySelect } },
          })
          .catch(() => null);
        if (inboxItem) emitToUser(p.user.id, "inbox:new", inboxItem);
      }
    }

    // 2. Auto Task Due-Today & Overdue Reminders (once per UTC day per task)
    if (sentCount < MAX_EMAILS_PER_TICK) {
      const todayKey = now.toISOString().slice(0, 10);
      const endOfToday = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59, 999)
      );
      const startOfToday = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0)
      );

      const tasks = await prisma.task.findMany({
        where: {
          status: { not: "DONE" },
          assigneeId: { not: null },
          dueDate: { not: null, lte: endOfToday },
        },
        include: {
          assignee: { select: { id: true, name: true, email: true } },
          project: { select: { id: true, name: true } },
        },
        orderBy: { dueDate: "asc" },
        take: 40,
      });

      for (const t of tasks) {
        if (sentCount >= MAX_EMAILS_PER_TICK) break;
        if (!t.assignee?.email || !t.dueDate) continue;
        const isOverdue = t.dueDate < startOfToday;
        const tKey = `${isOverdue ? "task-overdue" : "task-due"}:${t.id}:${todayKey}`;
        if (sentKeys.has(tKey)) continue;

        sentKeys.add(tKey);
        sentCount += 1;
        const dueDateLabel = t.dueDate.toISOString().slice(0, 10) + (t.dueTime ? ` · ${t.dueTime}` : "");
        const taskUrl = `${webBase}/app/tasks?project=${encodeURIComponent(t.projectId)}&task=${encodeURIComponent(t.id)}`;

        void sendEmail(
          taskReminderEmail({
            to: t.assignee.email,
            recipientName: t.assignee.name,
            taskCode: t.code,
            taskTitle: t.title,
            projectName: t.project.name,
            priority: t.priority,
            dueDateLabel,
            isOverdue,
            taskUrl,
          })
        ).catch(() => {});
      }
    }
  } catch (err) {
    console.error("[reminder-scheduler] tick error:", err instanceof Error ? err.message : err);
  } finally {
    running = false;
  }
}

export function startReminderScheduler() {
  if (timer || initialTimer) return;
  initialTimer = setTimeout(() => {
    initialTimer = null;
    void runReminderTick();
  }, INITIAL_DELAY_MS);
  timer = setInterval(() => {
    void runReminderTick();
  }, TICK_MS);
}

export function stopReminderScheduler() {
  if (initialTimer) {
    clearTimeout(initialTimer);
    initialTimer = null;
  }
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

export function isSchedulerRunning(): boolean {
  return Boolean(timer || initialTimer);
}
