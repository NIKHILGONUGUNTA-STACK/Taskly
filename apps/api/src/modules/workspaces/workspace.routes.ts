import crypto from "crypto";
import { Router } from "express";
import {
  addTeamMemberSchema,
  createInviteSchema,
  createTeamSchema,
  createWorkspaceSchema,
  updateMemberRoleSchema,
  updateWorkspaceSchema,
} from "@taskly/shared";
import { prisma } from "../../config/prisma.js";
import { allowedOrigins } from "../../config/env.js";
import { getAccessibleProjectIds, getTaskVisibilityWhere } from "../../core/access.js";
import { asyncHandler } from "../../core/async-handler.js";
import { AppError } from "../../core/errors.js";
import { slugify } from "../../core/jwt.js";
import { workspaceInviteEmail } from "../../core/email-templates.js";
import { sendEmail } from "../../core/mailer.js";
import { isTaskOverdue, userSummarySelect } from "../../core/serializers.js";
import {
  authenticate,
  requirePermission,
  requireWorkspaceMember,
  validateBody,
} from "../../middleware/index.js";
import { evictUserFromChannel, evictUserFromWorkspace, emitToUser } from "../../realtime/socket.js";

export const workspaceRouter = Router();

const CLIENT_BASE = allowedOrigins[0] || "http://localhost:5173";

async function cleanupUserFromWorkspace(workspaceId: string, userId: string) {
  const [wsChannels, wsProjects, wsTeams] = await Promise.all([
    prisma.channel.findMany({ where: { workspaceId }, select: { id: true } }),
    prisma.project.findMany({ where: { workspaceId }, select: { id: true } }),
    prisma.team.findMany({ where: { workspaceId }, select: { id: true } }),
  ]);

  const [, , , unassigned] = await prisma.$transaction([
    prisma.channelMember.deleteMany({
      where: {
        userId,
        channelId: { in: wsChannels.map((c) => c.id) },
      },
    }),
    prisma.projectMember.deleteMany({
      where: {
        userId,
        projectId: { in: wsProjects.map((p) => p.id) },
      },
    }),
    prisma.teamMember.deleteMany({
      where: {
        userId,
        teamId: { in: wsTeams.map((t) => t.id) },
      },
    }),
    prisma.task.updateMany({
      where: {
        workspaceId,
        assigneeId: userId,
        status: { not: "DONE" },
      },
      data: { assigneeId: null },
    }),
    prisma.workspaceMember.deleteMany({
      where: { workspaceId, userId },
    }),
  ]);

  evictUserFromWorkspace(workspaceId, userId);
  for (const c of wsChannels) {
    void evictUserFromChannel(c.id, userId);
  }
  return unassigned.count;
}

// Public invite preview (accessible signed out so /join/:code renders cleanly)
workspaceRouter.get(
  "/invites/:code/preview",
  asyncHandler(async (req, res) => {
    const normalized = req.params.code.trim().toUpperCase();
    const invite = await prisma.invite.findUnique({
      where: { code: normalized },
      include: {
        workspace: {
          include: { _count: { select: { members: true } } },
        },
      },
    });
    if (!invite) {
      return res.json({ valid: false, reason: "Invite link not found" });
    }
    if (invite.acceptedAt) {
      return res.json({
        valid: false,
        reason: "This invite link has already been used",
        workspaceName: invite.workspace.name,
      });
    }
    if (invite.expiresAt.getTime() < Date.now()) {
      return res.json({
        valid: false,
        reason: "This invite link has expired",
        workspaceName: invite.workspace.name,
      });
    }
    res.json({
      valid: true,
      code: invite.code,
      workspaceName: invite.workspace.name,
      workspaceType: invite.workspace.type,
      role: invite.role,
      memberCount: invite.workspace._count.members,
      expiresAt: invite.expiresAt.toISOString(),
      emailBound: Boolean(invite.email),
    });
  })
);

workspaceRouter.use(authenticate);

workspaceRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const memberships = await prisma.workspaceMember.findMany({
      where: { userId: req.user!.id },
      include: {
        workspace: {
          include: { _count: { select: { members: true, projects: true } } },
        },
      },
      orderBy: { joinedAt: "asc" },
    });
    res.json(
      memberships.map((m) => ({
        workspaceId: m.workspace.id,
        name: m.workspace.name,
        slug: m.workspace.slug,
        description: m.workspace.description,
        type: m.workspace.type,
        role: m.role,
        memberCount: m.workspace._count.members,
        projectCount: m.workspace._count.projects,
      }))
    );
  })
);

workspaceRouter.post(
  "/",
  validateBody(createWorkspaceSchema),
  asyncHandler(async (req, res) => {
    const { name, description, type } = req.body;
    const ownedCount = await prisma.workspaceMember.count({
      where: {
        userId: req.user!.id,
        role: "OWNER",
        workspace: { type },
      },
    });
    if (type === "PERSONAL" && ownedCount >= 1) {
      throw AppError.badRequest("Each account can have only 1 Personal Plan workspace");
    }
    if (type === "TEAM" && ownedCount >= 2) {
      throw AppError.badRequest("Each account can own at most 2 Team Plan workspaces");
    }

    const ws = await prisma.workspace.create({
      data: {
        name,
        slug: `${slugify(name) || "workspace"}-${crypto.randomBytes(3).toString("hex")}`,
        description: description ?? null,
        type,
        members: { create: { userId: req.user!.id, role: "OWNER" } },
      },
      include: { _count: { select: { members: true, projects: true } } },
    });

    await prisma.channel.create({
      data: {
        workspaceId: ws.id,
        name: "general",
        description: "Workspace announcements and team chat.",
        type: "PUBLIC",
        members: { create: { userId: req.user!.id } },
        messages: {
          create: {
            authorId: req.user!.id,
            body: `Workspace "${name}" created! Invite teammates or create projects to get started.`,
            isSystem: true,
          },
        },
      },
    });

    res.status(201).json({
      workspaceId: ws.id,
      name: ws.name,
      slug: ws.slug,
      description: ws.description,
      type: ws.type,
      role: "OWNER",
      memberCount: ws._count.members,
      projectCount: ws._count.projects,
    });
  })
);

workspaceRouter.get(
  "/my-invites",
  asyncHandler(async (req, res) => {
    const invites = await prisma.invite.findMany({
      where: {
        acceptedAt: null,
        declinedAt: null,
        expiresAt: { gt: new Date() },
        OR: [
          { recipientId: req.user!.id },
          { email: { equals: req.user!.email, mode: "insensitive" } },
        ],
      },
      include: {
        workspace: {
          include: { _count: { select: { members: true } } },
        },
        createdBy: { select: { name: true, email: true, username: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    res.json(
      invites.map((i) => ({
        id: i.id,
        code: i.code,
        workspaceName: i.workspace.name,
        workspaceType: i.workspace.type,
        role: i.role,
        memberCount: i.workspace._count.members,
        invitedBy: i.createdBy.name,
        expiresAt: i.expiresAt.toISOString(),
        createdAt: i.createdAt.toISOString(),
      }))
    );
  })
);

workspaceRouter.post(
  "/invites/:code/decline",
  asyncHandler(async (req, res) => {
    const normalized = req.params.code.trim().toUpperCase();
    const invite = await prisma.invite.findUnique({ where: { code: normalized } });
    if (!invite || invite.acceptedAt || invite.declinedAt) {
      throw AppError.notFound("Pending invite not found");
    }
    const matchesRecipient =
      (invite.recipientId && invite.recipientId === req.user!.id) ||
      (invite.email && invite.email.toLowerCase() === req.user!.email.toLowerCase());
    if (!matchesRecipient) {
      throw AppError.forbidden("This invite is not addressed to your account");
    }
    await prisma.invite.update({
      where: { id: invite.id },
      data: { declinedAt: new Date() },
    });
    res.json({ ok: true });
  })
);

workspaceRouter.post(
  "/invites/:code/accept",
  asyncHandler(async (req, res) => {
    const normalized = req.params.code.trim().toUpperCase();
    const invite = await prisma.invite.findUnique({
      where: { code: normalized },
      include: { workspace: true },
    });
    if (!invite || invite.expiresAt.getTime() < Date.now() || invite.acceptedAt || invite.declinedAt) {
      throw AppError.badRequest("Invite code is invalid, expired, declined, or already used");
    }
    if (invite.recipientId && invite.recipientId !== req.user!.id) {
      throw AppError.forbidden("This invite is addressed to a different user");
    }
    if (invite.email && invite.email.toLowerCase() !== req.user!.email.toLowerCase()) {
      throw AppError.forbidden(
        "This invite is restricted to a different email address"
      );
    }

    await prisma.workspaceMember.upsert({
      where: {
        workspaceId_userId: { workspaceId: invite.workspaceId, userId: req.user!.id },
      },
      update: {},
      create: {
        workspaceId: invite.workspaceId,
        userId: req.user!.id,
        role: invite.role,
      },
    });

    // Auto-add new member to open non-project channels with NO past history visible by default
    const openChannels = await prisma.channel.findMany({
      where: {
        workspaceId: invite.workspaceId,
        type: { not: "DM" },
        isPrivate: false,
        projectId: null,
      },
      select: { id: true },
    });
    const joinNow = new Date();
    for (const ch of openChannels) {
      await prisma.channelMember.upsert({
        where: { channelId_userId: { channelId: ch.id, userId: req.user!.id } },
        update: {},
        create: {
          channelId: ch.id,
          userId: req.user!.id,
          lastReadAt: joinNow,
          historyVisibleFrom: joinNow,
        },
      });
    }

    await prisma.invite.update({
      where: { id: invite.id },
      data: { acceptedAt: new Date() },
    });

    res.json({ ok: true, workspaceId: invite.workspaceId, name: invite.workspace.name });
  })
);

workspaceRouter.get(
  "/:wid",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const ws = await prisma.workspace.findUnique({
      where: { id: req.workspaceId! },
      include: { _count: { select: { members: true, projects: true } } },
    });
    if (!ws) throw AppError.notFound("Workspace not found");
    res.json({
      workspaceId: ws.id,
      name: ws.name,
      slug: ws.slug,
      description: ws.description,
      type: ws.type,
      role: req.workspaceRole,
      memberCount: ws._count.members,
      projectCount: ws._count.projects,
    });
  })
);

workspaceRouter.patch(
  "/:wid",
  requireWorkspaceMember,
  requirePermission("workspace:update"),
  validateBody(updateWorkspaceSchema),
  asyncHandler(async (req, res) => {
    const ws = await prisma.workspace.update({
      where: { id: req.workspaceId! },
      data: req.body,
    });
    res.json(ws);
  })
);

workspaceRouter.delete(
  "/:wid",
  requireWorkspaceMember,
  requirePermission("workspace:delete"),
  asyncHandler(async (req, res) => {
    const membershipCount = await prisma.workspaceMember.count({
      where: { userId: req.user!.id },
    });
    if (membershipCount <= 1) {
      throw AppError.badRequest("You cannot delete your only workspace");
    }
    const wsId = req.workspaceId!;
    const members = await prisma.workspaceMember.findMany({
      where: { workspaceId: wsId },
      select: { userId: true },
    });
    await prisma.workspace.delete({ where: { id: wsId } });
    for (const m of members) {
      evictUserFromWorkspace(wsId, m.userId);
    }
    res.json({ ok: true });
  })
);

workspaceRouter.post(
  "/:wid/leave",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    if (req.workspaceRole === "OWNER") {
      throw AppError.badRequest(
        "Owners must transfer ownership or delete the workspace before leaving"
      );
    }
    const unassignedTaskCount = await cleanupUserFromWorkspace(
      req.workspaceId!,
      req.user!.id
    );
    res.json({ ok: true, unassignedTaskCount });
  })
);

workspaceRouter.post(
  "/:wid/transfer-ownership",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    if (req.workspaceRole !== "OWNER") {
      throw AppError.forbidden("Only the workspace Owner can transfer ownership");
    }
    const targetUserId = typeof req.body?.userId === "string" ? req.body.userId : "";
    if (!targetUserId || targetUserId === req.user!.id) {
      throw AppError.badRequest("Select another member to transfer ownership to");
    }
    const [currentOwner, target] = await Promise.all([
      prisma.workspaceMember.findUnique({
        where: {
          workspaceId_userId: { workspaceId: req.workspaceId!, userId: req.user!.id },
        },
      }),
      prisma.workspaceMember.findUnique({
        where: {
          workspaceId_userId: { workspaceId: req.workspaceId!, userId: targetUserId },
        },
        include: { user: { select: userSummarySelect } },
      }),
    ]);
    if (!currentOwner || !target) {
      throw AppError.notFound("Target member not found in this workspace");
    }

    await prisma.$transaction([
      prisma.workspaceMember.update({
        where: { id: currentOwner.id },
        data: { role: "ADMIN" },
      }),
      prisma.workspaceMember.update({
        where: { id: target.id },
        data: { role: "OWNER" },
      }),
    ]);

    res.json({ ok: true, newOwner: target.user });
  })
);

// ---- Members & Invites ----
workspaceRouter.get(
  "/:wid/members",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const accessibleProjectIds = await getAccessibleProjectIds(
      req.workspaceId!,
      req.user!.id,
      req.workspaceRole
    );
    const [members, tasks] = await Promise.all([
      prisma.workspaceMember.findMany({
        where: { workspaceId: req.workspaceId! },
        include: { user: { select: userSummarySelect } },
        orderBy: { joinedAt: "asc" },
      }),
      prisma.task.findMany({
        where: {
          workspaceId: req.workspaceId!,
          projectId: { in: accessibleProjectIds },
          assigneeId: { not: null },
          ...getTaskVisibilityWhere(req.user!.id, req.workspaceRole),
        },
        select: { assigneeId: true, status: true, dueDate: true },
      }),
    ]);

    const stats = new Map<string, { assigned: number; completed: number; overdue: number }>();
    for (const t of tasks) {
      if (!t.assigneeId) continue;
      const cur = stats.get(t.assigneeId) ?? { assigned: 0, completed: 0, overdue: 0 };
      cur.assigned += 1;
      if (t.status === "DONE") cur.completed += 1;
      if (isTaskOverdue(t)) cur.overdue += 1;
      stats.set(t.assigneeId, cur);
    }

    res.json(
      members.map((m) => {
        const s = stats.get(m.userId) ?? { assigned: 0, completed: 0, overdue: 0 };
        return {
          id: m.id,
          userId: m.userId,
          role: m.role,
          joinedAt: m.joinedAt.toISOString(),
          user: m.user,
          assignedCount: s.assigned,
          completedCount: s.completed,
          overdueCount: s.overdue,
        };
      })
    );
  })
);

workspaceRouter.post(
  "/:wid/invites",
  requireWorkspaceMember,
  requirePermission("members:invite"),
  validateBody(createInviteSchema),
  asyncHandler(async (req, res) => {
    const { email, recipientUsername, role, expiresInDays } = req.body;
    const wid = req.workspaceId!;

    // Anti-spam rate limits per workspace
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const [pendingCount, recentCount] = await Promise.all([
      prisma.invite.count({
        where: {
          workspaceId: wid,
          acceptedAt: null,
          declinedAt: null,
          expiresAt: { gt: new Date() },
        },
      }),
      prisma.invite.count({
        where: { workspaceId: wid, createdAt: { gte: oneHourAgo } },
      }),
    ]);
    if (pendingCount >= 15) {
      throw AppError.badRequest(
        "Too many pending invites (limit 15). Revoke unused invites first."
      );
    }
    if (recentCount >= 10) {
      throw AppError.badRequest(
        "Invite rate limit reached (10/hour). Please try again shortly."
      );
    }

    let resolvedEmail: string | null = email ?? null;
    let recipientUser: {
      id: string;
      email: string;
      name: string;
      invitePrivacy: string;
    } | null = null;

    if (recipientUsername) {
      const target = await prisma.user.findUnique({
        where: { username: recipientUsername },
        select: { id: true, email: true, name: true, invitePrivacy: true },
      });
      if (!target) {
        throw AppError.notFound(`No Docket user found with @${recipientUsername}`);
      }
      if (target.invitePrivacy === "PAUSED") {
        throw AppError.forbidden(`@${recipientUsername} has paused workspace invites`);
      }
      if (target.invitePrivacy === "LINK_ONLY") {
        throw AppError.forbidden(
          `@${recipientUsername} only accepts shareable invite links`
        );
      }
      recipientUser = target;
      resolvedEmail = target.email.toLowerCase();
    } else if (resolvedEmail) {
      const target = await prisma.user.findUnique({
        where: { email: resolvedEmail },
        select: { id: true, email: true, name: true, invitePrivacy: true },
      });
      if (target) {
        if (target.invitePrivacy === "PAUSED") {
          throw AppError.forbidden("This user has paused workspace invites");
        }
        if (target.invitePrivacy === "OPEN") {
          recipientUser = target;
        }
      }
    }

    // 24-hour anti-spam cooldown if the same user/email recently declined
    if (resolvedEmail || recipientUser) {
      if (recipientUser) {
        const alreadyMember = await prisma.workspaceMember.findUnique({
          where: { workspaceId_userId: { workspaceId: wid, userId: recipientUser.id } },
        });
        if (alreadyMember) {
          throw AppError.conflict("This user is already a member of this workspace");
        }
      }
      const cooldownSince = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const recentDecline = await prisma.invite.findFirst({
        where: {
          workspaceId: wid,
          declinedAt: { gte: cooldownSince },
          OR: [
            ...(recipientUser ? [{ recipientId: recipientUser.id }] : []),
            ...(resolvedEmail ? [{ email: resolvedEmail }] : []),
          ],
        },
      });
      if (recentDecline) {
        throw AppError.badRequest(
          "This user declined an invite recently. Please wait 24 hours before re-inviting."
        );
      }
    }

    const code = crypto.randomBytes(6).toString("hex").toUpperCase();
    const expiresAt = new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000);
    const invite = await prisma.invite.create({
      data: {
        workspaceId: wid,
        code,
        email: resolvedEmail,
        recipientId: recipientUser?.id ?? null,
        role,
        createdById: req.user!.id,
        expiresAt,
      },
      include: { workspace: { select: { name: true } } },
    });

    const joinUrl = `${CLIENT_BASE}/join/${encodeURIComponent(code)}`;
    if (resolvedEmail) {
      await sendEmail(
        workspaceInviteEmail({
          to: resolvedEmail,
          inviterName: req.user!.name,
          workspaceName: invite.workspace.name,
          role,
          joinUrl,
        })
      );
    }

    if (recipientUser) {
      emitToUser(recipientUser.id, "inbox:new", {
        title: `${req.user!.name} invited you to ${invite.workspace.name}`,
      });
    }

    res.status(201).json(invite);
  })
);

workspaceRouter.get(
  "/:wid/invites",
  requireWorkspaceMember,
  requirePermission("members:invite"),
  asyncHandler(async (req, res) => {
    const invites = await prisma.invite.findMany({
      where: { workspaceId: req.workspaceId!, acceptedAt: null, declinedAt: null },
      orderBy: { createdAt: "desc" },
    });
    res.json(invites);
  })
);

workspaceRouter.delete(
  "/:wid/invites/:inviteId",
  requireWorkspaceMember,
  requirePermission("members:invite"),
  asyncHandler(async (req, res) => {
    const existing = await prisma.invite.findFirst({
      where: {
        id: req.params.inviteId,
        workspaceId: req.workspaceId!,
        acceptedAt: null,
      },
    });
    if (!existing) throw AppError.notFound("Pending invite not found");
    await prisma.invite.delete({ where: { id: existing.id } });
    res.json({ ok: true });
  })
);

workspaceRouter.patch(
  "/:wid/members/:mid/role",
  requireWorkspaceMember,
  requirePermission("members:manage"),
  validateBody(updateMemberRoleSchema),
  asyncHandler(async (req, res) => {
    const target = await prisma.workspaceMember.findFirst({
      where: { id: req.params.mid, workspaceId: req.workspaceId! },
    });
    if (!target) throw AppError.notFound("Member not found");
    if (target.role === "OWNER" && req.workspaceRole !== "OWNER") {
      throw AppError.forbidden("Only an Owner can modify another Owner");
    }
    if (req.body.role === "OWNER" && req.workspaceRole !== "OWNER") {
      throw AppError.forbidden("Only an Owner can grant Owner role");
    }
    const updated = await prisma.workspaceMember.update({
      where: { id: target.id },
      data: { role: req.body.role },
      include: { user: { select: userSummarySelect } },
    });
    res.json({
      id: updated.id,
      userId: updated.userId,
      role: updated.role,
      joinedAt: updated.joinedAt.toISOString(),
      user: updated.user,
    });
  })
);

workspaceRouter.delete(
  "/:wid/members/:mid",
  requireWorkspaceMember,
  requirePermission("members:manage"),
  asyncHandler(async (req, res) => {
    const target = await prisma.workspaceMember.findFirst({
      where: { id: req.params.mid, workspaceId: req.workspaceId! },
    });
    if (!target) throw AppError.notFound("Member not found");
    if (target.role === "OWNER") {
      throw AppError.badRequest("Cannot remove workspace Owner");
    }
    const unassignedTaskCount = await cleanupUserFromWorkspace(
      req.workspaceId!,
      target.userId
    );
    res.json({ ok: true, unassignedTaskCount });
  })
);

// ---- Teams ----
workspaceRouter.get(
  "/:wid/teams",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const teams = await prisma.team.findMany({
      where: { workspaceId: req.workspaceId! },
      include: {
        lead: { select: userSummarySelect },
        members: { include: { user: { select: userSummarySelect } } },
        _count: { select: { projects: true } },
      },
      orderBy: { name: "asc" },
    });
    res.json(
      teams.map((t) => ({
        id: t.id,
        workspaceId: t.workspaceId,
        name: t.name,
        description: t.description,
        color: t.color,
        leadId: t.leadId,
        lead: t.lead,
        members: t.members.map((m) => m.user),
        projectCount: t._count.projects,
      }))
    );
  })
);

workspaceRouter.post(
  "/:wid/teams",
  requireWorkspaceMember,
  requirePermission("teams:manage"),
  validateBody(createTeamSchema),
  asyncHandler(async (req, res) => {
    const { name, description, color, leadId } = req.body;
    const team = await prisma.team.create({
      data: {
        workspaceId: req.workspaceId!,
        name,
        description: description ?? null,
        color,
        leadId: leadId ?? req.user!.id,
        members: {
          create: Array.from(new Set([req.user!.id, ...(leadId ? [leadId] : [])])).map(
            (userId) => ({ userId })
          ),
        },
      },
      include: {
        lead: { select: userSummarySelect },
        members: { include: { user: { select: userSummarySelect } } },
        _count: { select: { projects: true } },
      },
    });
    res.status(201).json({
      id: team.id,
      workspaceId: team.workspaceId,
      name: team.name,
      description: team.description,
      color: team.color,
      leadId: team.leadId,
      lead: team.lead,
      members: team.members.map((m) => m.user),
      projectCount: team._count.projects,
    });
  })
);

workspaceRouter.post(
  "/:wid/teams/:tid/members",
  requireWorkspaceMember,
  requirePermission("teams:manage"),
  validateBody(addTeamMemberSchema),
  asyncHandler(async (req, res) => {
    const team = await prisma.team.findFirst({
      where: { id: req.params.tid, workspaceId: req.workspaceId! },
    });
    if (!team) throw AppError.notFound("Team not found");
    await prisma.teamMember.upsert({
      where: { teamId_userId: { teamId: team.id, userId: req.body.userId } },
      update: {},
      create: { teamId: team.id, userId: req.body.userId },
    });
    res.status(201).json({ ok: true });
  })
);

workspaceRouter.delete(
  "/:wid/teams/:tid/members/:uid",
  requireWorkspaceMember,
  requirePermission("teams:manage"),
  asyncHandler(async (req, res) => {
    await prisma.teamMember.deleteMany({
      where: { teamId: req.params.tid, userId: req.params.uid },
    });
    res.json({ ok: true });
  })
);

// ---- Workspace Activity Feed ----
workspaceRouter.get(
  "/:wid/activities",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const projectId =
      typeof req.query.projectId === "string" && req.query.projectId.trim()
        ? req.query.projectId.trim()
        : null;
    const accessibleProjectIds = await getAccessibleProjectIds(
      req.workspaceId!,
      req.user!.id,
      req.workspaceRole
    );
    if (projectId && !accessibleProjectIds.includes(projectId)) {
      throw AppError.forbidden("You do not have access to this private space");
    }
    const items = await prisma.activityLog.findMany({
      where: projectId
        ? { workspaceId: req.workspaceId!, task: { projectId } }
        : {
            workspaceId: req.workspaceId!,
            OR: [
              { taskId: null },
              { task: { projectId: { in: accessibleProjectIds } } },
            ],
          },
      include: {
        actor: { select: userSummarySelect },
        task: { select: { id: true, code: true, title: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 40,
    });
    res.json(
      items.map((a) => ({
        id: a.id,
        action: a.action,
        summary: a.summary,
        actor: a.actor,
        task: a.task,
        createdAt: a.createdAt.toISOString(),
      }))
    );
  })
);
