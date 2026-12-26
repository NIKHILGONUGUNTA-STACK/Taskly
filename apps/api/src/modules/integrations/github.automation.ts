import crypto from "crypto";
import type { TaskPriority, TaskStatus } from "@taskly/shared";
import { prisma } from "../../config/prisma.js";
import { emitToProjectAudience } from "../../core/access.js";
import { serializeTask, taskInclude, userSummarySelect } from "../../core/serializers.js";
import { emitToChannel, emitToUser, emitToWorkspace } from "../../realtime/socket.js";

export interface GithubWebhookResult {
  event: string;
  actionsTaken: number;
  summary: string;
}

export function verifyGithubSignature(
  rawBody: Buffer | undefined,
  signatureHeader: string | undefined,
  secret: string
): boolean {
  if (!rawBody || !signatureHeader || !secret) return false;
  const expected =
    "sha256=" +
    crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  const sigBuf = Buffer.from(signatureHeader);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

export function timingSafeTokenEqual(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

const TASK_CODE_RE = /\b([A-Z0-9]{2,6}-\d+)\b/gi;
const CLOSING_CODE_RE =
  /\b(?:fix|fixes|fixed|close|closes|closed|resolve|resolves|resolved)\s+#?([A-Z0-9]{2,6}-\d+)\b/gi;

export function extractTaskCodes(text: string): string[] {
  const set = new Set<string>();
  for (const match of text.matchAll(TASK_CODE_RE)) {
    if (match[1]) set.add(match[1].toUpperCase());
  }
  return Array.from(set);
}

export function extractClosingCodes(text: string): string[] {
  const set = new Set<string>();
  for (const match of text.matchAll(CLOSING_CODE_RE)) {
    if (match[1]) set.add(match[1].toUpperCase());
  }
  return Array.from(set);
}

function mapGithubLabelsToPriority(labels: { name?: string }[] | undefined): TaskPriority {
  const names = (labels ?? []).map((l) => (l.name || "").toLowerCase());
  if (names.some((n) => n.includes("urgent") || n.includes("critical") || n === "p0")) {
    return "URGENT";
  }
  if (names.some((n) => n.includes("high") || n === "p1" || n.includes("blocker"))) {
    return "HIGH";
  }
  if (names.some((n) => n.includes("low") || n === "p3" || n.includes("good first issue"))) {
    return "LOW";
  }
  return "MEDIUM";
}

async function resolveGithubUser(workspaceId: string, login?: string | null, email?: string | null) {
  if (!login && !email) return null;
  const members = await prisma.workspaceMember.findMany({
    where: { workspaceId },
    include: { user: { select: { id: true, name: true, email: true, githubUsername: true } } },
  });
  const normLogin = login?.trim().toLowerCase();
  const normEmail = email?.trim().toLowerCase();
  if (normLogin) {
    const byGh = members.find((m) => m.user.githubUsername?.toLowerCase() === normLogin);
    if (byGh) return byGh.user;
  }
  if (normEmail) {
    const byEmail = members.find((m) => m.user.email.toLowerCase() === normEmail);
    if (byEmail) return byEmail.user;
  }
  return null;
}

async function postGithubMessageToSpaceChannel(
  workspaceId: string,
  projectId: string,
  actorUserId: string | null,
  body: string
) {
  const channel = await prisma.channel.findFirst({
    where: { workspaceId, projectId, type: "PROJECT" },
    select: { id: true, isPrivate: true },
  });
  if (!channel) return;

  // Fall back to project lead / workspace owner as message author (Message.authorId is required)
  let authorId = actorUserId;
  if (!authorId) {
    const owner = await prisma.workspaceMember.findFirst({
      where: { workspaceId, role: "OWNER" },
      select: { userId: true },
    });
    authorId = owner?.userId ?? null;
  }
  if (!authorId) return;

  const msg = await prisma.message.create({
    data: {
      channelId: channel.id,
      authorId,
      body,
      isSystem: true,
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
    reactions: {},
    author: msg.author,
    createdAt: msg.createdAt.toISOString(),
    replyCount: 0,
  };
  emitToChannel(channel.id, "chat:message", dto);

  if (channel.isPrivate) {
    const members = await prisma.channelMember.findMany({
      where: { channelId: channel.id },
      select: { userId: true },
    });
    for (const m of members) {
      emitToUser(m.userId, "chat:activity", { channelId: channel.id, authorId });
    }
  } else {
    emitToWorkspace(workspaceId, "chat:activity", { channelId: channel.id, authorId });
  }
}

async function ensureTaskLink(taskId: string, title: string, url: string) {
  if (!url || (!url.startsWith("https://") && !url.startsWith("http://"))) return;
  const existing = await prisma.taskLink.findFirst({ where: { taskId, url } });
  if (existing) return;
  await prisma.taskLink.create({ data: { taskId, title: title.slice(0, 120), url } });
}

export async function handleGithubEvent(
  workspaceId: string,
  eventType: string,
  payload: Record<string, unknown>
): Promise<GithubWebhookResult> {
  const repoObj = payload.repository as { full_name?: string } | undefined;
  const repoName = repoObj?.full_name?.trim().toLowerCase() || "";
  const senderObj = payload.sender as { login?: string } | undefined;
  const senderLogin = senderObj?.login || "github";

  if (eventType === "ping") {
    await prisma.activityLog.create({
      data: {
        workspaceId,
        action: "integration.github.ping",
        summary: `GitHub webhook connected${repoName ? ` for ${repoName}` : ""}`,
        metadata: { repo: repoName },
      },
    });
    return {
      event: "ping",
      actionsTaken: 1,
      summary: `Connected GitHub webhook${repoName ? ` (${repoName})` : ""}`,
    };
  }

  // Find Work Spaces mapped to this GitHub repository
  const mappedProjects = repoName
    ? await prisma.project.findMany({
        where: {
          workspaceId,
          githubRepo: { equals: repoName, mode: "insensitive" },
        },
        select: {
          id: true,
          key: true,
          name: true,
          leadId: true,
          githubRepo: true,
          githubAutoComplete: true,
          githubPostToChannel: true,
        },
      })
    : [];

  // Fallback to all workspace projects when looking up explicit task codes (KEY-42)
  const senderUser = await resolveGithubUser(workspaceId, senderLogin, null);

  // ---- ISSUES ----
  if (eventType === "issues") {
    const action = String(payload.action || "");
    const issue = payload.issue as
      | {
          number?: number;
          title?: string;
          body?: string | null;
          html_url?: string;
          labels?: { name?: string }[];
          user?: { login?: string };
          assignee?: { login?: string } | null;
        }
      | undefined;
    if (!issue?.title || !issue?.html_url) {
      return { event: "issues", actionsTaken: 0, summary: "Ignored empty issue payload" };
    }

    const issueAuthor = await resolveGithubUser(
      workspaceId,
      issue.assignee?.login || issue.user?.login || senderLogin,
      null
    );

    if (action === "opened") {
      if (mappedProjects.length === 0) {
        return {
          event: "issues.opened",
          actionsTaken: 0,
          summary: `No Work Space mapped to ${repoName || "this repository"}`,
        };
      }

      let createdCount = 0;
      for (const proj of mappedProjects) {
        // Avoid duplicates if GitHub retries delivery
        const dup = await prisma.taskLink.findFirst({
          where: { url: issue.html_url, task: { projectId: proj.id } },
        });
        if (dup) continue;

        const updatedProj = await prisma.project.update({
          where: { id: proj.id },
          data: { taskSeq: { increment: 1 } },
        });
        const code = `${updatedProj.key}-${updatedProj.taskSeq}`;
        const labelTags = (issue.labels ?? [])
          .map((l) => (l.name || "").trim().slice(0, 20))
          .filter(Boolean)
          .slice(0, 4);

        const task = await prisma.task.create({
          data: {
            workspaceId,
            projectId: proj.id,
            code,
            title: issue.title.slice(0, 180),
            description: issue.body
              ? `${issue.body.slice(0, 4000)}\n\n— Opened on GitHub (${repoName}#${issue.number}) by @${issue.user?.login || senderLogin}`
              : `Opened on GitHub (${repoName}#${issue.number}) by @${issue.user?.login || senderLogin}`,
            status: "TODO",
            priority: mapGithubLabelsToPriority(issue.labels),
            assigneeId: issueAuthor?.id ?? proj.leadId ?? null,
            tags: Array.from(new Set(["github", ...labelTags])).slice(0, 8),
          },
          include: taskInclude,
        });

        await ensureTaskLink(
          task.id,
          `GitHub Issue #${issue.number}: ${issue.title}`,
          issue.html_url
        );

        await prisma.activityLog.create({
          data: {
            workspaceId,
            taskId: task.id,
            actorId: issueAuthor?.id ?? null,
            action: "github.issue_opened",
            summary: `GitHub issue #${issue.number} created ${code} (${repoName})`,
            metadata: { repo: repoName, issueNumber: issue.number, url: issue.html_url },
          },
        });

        const dto = serializeTask(task);
        await emitToProjectAudience(workspaceId, proj.id, "task:created", dto);

        if (proj.githubPostToChannel) {
          await postGithubMessageToSpaceChannel(
            workspaceId,
            proj.id,
            issueAuthor?.id ?? proj.leadId,
            `GitHub · Issue #${issue.number} opened by @${issue.user?.login || senderLogin} → created ${code}: ${issue.title}\n${issue.html_url}`
          );
        }
        createdCount++;
      }

      return {
        event: "issues.opened",
        actionsTaken: createdCount,
        summary: `Created ${createdCount} task(s) from ${repoName}#${issue.number}`,
      };
    }

    if (action === "closed" || action === "reopened") {
      const linked = await prisma.taskLink.findMany({
        where: { url: issue.html_url, task: { workspaceId } },
        include: {
          task: {
            include: {
              project: {
                select: {
                  id: true,
                  leadId: true,
                  githubAutoComplete: true,
                  githubPostToChannel: true,
                },
              },
            },
          },
        },
      });
      let updatedCount = 0;
      for (const link of linked) {
        const nextStatus: TaskStatus =
          action === "reopened"
            ? "TODO"
            : link.task.project.githubAutoComplete
            ? "DONE"
            : "IN_REVIEW";
        const updated = await prisma.task.update({
          where: { id: link.task.id },
          data: {
            status: nextStatus,
            completedAt: nextStatus === "DONE" ? new Date() : null,
          },
          include: taskInclude,
        });
        await prisma.activityLog.create({
          data: {
            workspaceId,
            taskId: updated.id,
            actorId: senderUser?.id ?? null,
            action: `github.issue_${action}`,
            summary: `GitHub issue #${issue.number} ${action} — ${updated.code} moved to ${nextStatus}`,
            metadata: { repo: repoName, issueNumber: issue.number, url: issue.html_url },
          },
        });
        await emitToProjectAudience(workspaceId, updated.projectId, "task:updated", serializeTask(updated));
        if (link.task.project.githubPostToChannel) {
          await postGithubMessageToSpaceChannel(
            workspaceId,
            updated.projectId,
            senderUser?.id ?? link.task.project.leadId,
            `GitHub · Issue #${issue.number} ${action} → ${updated.code} moved to ${nextStatus === "DONE" ? "Completed" : nextStatus === "IN_REVIEW" ? "Review" : "To Do"}`
          );
        }
        updatedCount++;
      }
      return {
        event: `issues.${action}`,
        actionsTaken: updatedCount,
        summary: `Updated ${updatedCount} task(s) from ${repoName}#${issue.number}`,
      };
    }

    return { event: `issues.${action}`, actionsTaken: 0, summary: "No action needed" };
  }

  // ---- PULL REQUESTS ----
  if (eventType === "pull_request") {
    const action = String(payload.action || "");
    const pr = payload.pull_request as
      | {
          number?: number;
          title?: string;
          body?: string | null;
          html_url?: string;
          draft?: boolean;
          merged?: boolean;
          head?: { ref?: string };
          user?: { login?: string };
        }
      | undefined;
    if (!pr?.title || !pr?.html_url) {
      return { event: "pull_request", actionsTaken: 0, summary: "Ignored empty PR payload" };
    }

    const combinedText = `${pr.title}\n${pr.body || ""}\n${pr.head?.ref || ""}`;
    const referencedCodes = extractTaskCodes(combinedText);
    const closingCodes = extractClosingCodes(`${pr.title}\n${pr.body || ""}`);

    if (!referencedCodes.length) {
      return {
        event: `pull_request.${action}`,
        actionsTaken: 0,
        summary: `No Taskly code referenced in PR #${pr.number}`,
      };
    }

    const tasks = await prisma.task.findMany({
      where: {
        workspaceId,
        code: { in: referencedCodes },
        ...(mappedProjects.length > 0
          ? { projectId: { in: mappedProjects.map((p) => p.id) } }
          : {}),
      },
      include: {
        project: {
          select: {
            id: true,
            name: true,
            leadId: true,
            githubAutoComplete: true,
            githubPostToChannel: true,
          },
        },
      },
    });

    const prAuthor = await resolveGithubUser(workspaceId, pr.user?.login || senderLogin, null);
    let updatedCount = 0;

    for (const task of tasks) {
      await ensureTaskLink(task.id, `PR #${pr.number}: ${pr.title}`, pr.html_url);

      let nextStatus: TaskStatus | null = null;
      let statusLabel = "";
      let notifyReviewer = false;
      let logSummary = "";

      if (action === "closed" && pr.merged) {
        const shouldClose =
          closingCodes.includes(task.code) || task.project.githubAutoComplete;
        if (shouldClose && task.project.githubAutoComplete) {
          nextStatus = "DONE";
          statusLabel = "Completed";
        } else {
          nextStatus = "IN_REVIEW";
          statusLabel = "Review";
          notifyReviewer = true;
        }
        logSummary = `PR #${pr.number} merged on ${repoName} — ${task.code} moved to ${statusLabel}`;
      } else if (action === "opened" || action === "reopened" || action === "ready_for_review") {
        if (pr.draft && action !== "ready_for_review") {
          if (task.status === "BACKLOG" || task.status === "TODO") {
            nextStatus = "IN_PROGRESS";
            statusLabel = "In Progress";
          }
          logSummary = `Draft PR #${pr.number} opened for ${task.code} (${repoName})`;
        } else {
          if (task.status !== "DONE") {
            nextStatus = "IN_REVIEW";
            statusLabel = "Review";
            notifyReviewer = true;
          }
          logSummary = `PR #${pr.number} ready for review on ${repoName} — ${task.code} moved to Review`;
        }
      }

      if (!logSummary) continue;

      const updated = nextStatus
        ? await prisma.task.update({
            where: { id: task.id },
            data: {
              status: nextStatus,
              completedAt: nextStatus === "DONE" ? new Date() : null,
            },
            include: taskInclude,
          })
        : await prisma.task.findUniqueOrThrow({ where: { id: task.id }, include: taskInclude });

      await prisma.activityLog.create({
        data: {
          workspaceId,
          taskId: task.id,
          actorId: prAuthor?.id ?? null,
          action: action === "closed" && pr.merged ? "github.pr_merged" : `github.pr_${action}`,
          summary: logSummary,
          metadata: { repo: repoName, prNumber: pr.number, url: pr.html_url },
        },
      });

      if (notifyReviewer) {
        const reviewerId = task.reviewerId ?? task.project.leadId;
        if (reviewerId && reviewerId !== prAuthor?.id) {
          const item = await prisma.inboxItem.create({
            data: {
              workspaceId,
              recipientId: reviewerId,
              actorId: prAuthor?.id ?? null,
              type: "REVIEW",
              title: `${task.code} ready for review (PR #${pr.number})`,
              subtitle: repoName || task.project.name,
              body: pr.title,
              taskId: task.id,
            },
            include: { actor: { select: userSummarySelect } },
          });
          emitToUser(reviewerId, "inbox:new", item);
        }
      }

      await emitToProjectAudience(
        workspaceId,
        task.projectId,
        "task:updated",
        serializeTask(updated)
      );

      if (task.project.githubPostToChannel) {
        await postGithubMessageToSpaceChannel(
          workspaceId,
          task.projectId,
          prAuthor?.id ?? task.project.leadId,
          `GitHub · ${logSummary}\n${pr.html_url}`
        );
      }
      updatedCount++;
    }

    return {
      event: `pull_request.${action}`,
      actionsTaken: updatedCount,
      summary: `Synced ${updatedCount} task(s) from PR #${pr.number}`,
    };
  }

  // ---- PUSH / COMMITS ----
  if (eventType === "push") {
    const commits = Array.isArray(payload.commits)
      ? (payload.commits as {
          id?: string;
          message?: string;
          url?: string;
          author?: { username?: string; email?: string; name?: string };
        }[])
      : [];

    let actionsTaken = 0;
    const channelNotesByProject = new Map<string, { leadId: string | null; lines: string[]; actorId: string | null }>();

    for (const c of commits.slice(0, 20)) {
      const msg = c.message || "";
      const codes = extractTaskCodes(msg);
      if (!codes.length) continue;

      const shortSha = (c.id || "").slice(0, 7);
      const firstLine = msg.split("\n")[0].slice(0, 120);
      const authorUser = await resolveGithubUser(
        workspaceId,
        c.author?.username || senderLogin,
        c.author?.email || null
      );

      const tasks = await prisma.task.findMany({
        where: {
          workspaceId,
          code: { in: codes },
          ...(mappedProjects.length > 0
            ? { projectId: { in: mappedProjects.map((p) => p.id) } }
            : {}),
        },
        include: {
          project: {
            select: { id: true, leadId: true, githubPostToChannel: true },
          },
        },
      });

      for (const task of tasks) {
        const shouldStart = task.status === "BACKLOG" || task.status === "TODO";
        const updated = shouldStart
          ? await prisma.task.update({
              where: { id: task.id },
              data: { status: "IN_PROGRESS" },
              include: taskInclude,
            })
          : await prisma.task.findUniqueOrThrow({ where: { id: task.id }, include: taskInclude });

        await prisma.activityLog.create({
          data: {
            workspaceId,
            taskId: task.id,
            actorId: authorUser?.id ?? null,
            action: "github.commit",
            summary: `Commit ${shortSha}: ${firstLine}${shouldStart ? " — moved to In Progress" : ""}`,
            metadata: { repo: repoName, sha: shortSha, url: c.url },
          },
        });
        await emitToProjectAudience(
          workspaceId,
          task.projectId,
          "task:updated",
          serializeTask(updated)
        );
        if (task.project.githubPostToChannel) {
          const entry = channelNotesByProject.get(task.projectId) ?? {
            leadId: task.project.leadId,
            actorId: authorUser?.id ?? null,
            lines: [],
          };
          entry.lines.push(`${task.code} · \`${shortSha}\` ${firstLine}`);
          channelNotesByProject.set(task.projectId, entry);
        }
        actionsTaken++;
      }
    }

    for (const [pid, note] of channelNotesByProject.entries()) {
      await postGithubMessageToSpaceChannel(
        workspaceId,
        pid,
        note.actorId ?? note.leadId,
        `GitHub · Push to ${repoName} by @${senderLogin}\n${note.lines.join("\n")}`
      );
    }

    return {
      event: "push",
      actionsTaken,
      summary: `Logged ${actionsTaken} commit reference(s) from ${repoName}`,
    };
  }

  return { event: eventType, actionsTaken: 0, summary: `Ignored event ${eventType}` };
}
