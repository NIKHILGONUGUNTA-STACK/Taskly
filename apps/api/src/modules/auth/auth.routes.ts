import crypto from "crypto";
import bcrypt from "bcryptjs";
import { Router, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import {
  changePasswordSchema,
  loginSchema,
  registerSchema,
  updateProfileSchema,
} from "@taskly/shared";
import { env } from "../../config/env.js";
import { prisma } from "../../config/prisma.js";
import { asyncHandler } from "../../core/async-handler.js";
import { AppError } from "../../core/errors.js";
import {
  generateOpaqueToken,
  sha256,
  signAccessToken,
  slugify,
} from "../../core/jwt.js";
import { userSummarySelect } from "../../core/serializers.js";
import { authenticate, validateBody } from "../../middleware/index.js";

const REFRESH_COOKIE = "taskly_refresh";

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: { code: "RATE_LIMITED", message: "Too many auth requests. Try again shortly." },
  },
});

function setRefreshCookie(res: Response, rawToken: string) {
  res.cookie(REFRESH_COOKIE, rawToken, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: "lax",
    path: "/api/v1/auth",
    maxAge: env.JWT_REFRESH_EXPIRES_DAYS * 24 * 60 * 60 * 1000,
  });
}

function clearRefreshCookie(res: Response) {
  res.clearCookie(REFRESH_COOKIE, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: "lax",
    path: "/api/v1/auth",
  });
}

async function issueRefreshToken(
  userId: string,
  req: Request,
  familyId: string = crypto.randomUUID()
) {
  const raw = generateOpaqueToken(48);
  const expiresAt = new Date(
    Date.now() + env.JWT_REFRESH_EXPIRES_DAYS * 24 * 60 * 60 * 1000
  );
  const record = await prisma.refreshToken.create({
    data: {
      userId,
      tokenHash: sha256(raw),
      familyId,
      userAgent: req.headers["user-agent"]?.slice(0, 200) ?? null,
      ipAddress: req.ip ?? null,
      expiresAt,
    },
  });
  return { raw, record };
}

async function getWorkspacesForUser(userId: string) {
  const memberships = await prisma.workspaceMember.findMany({
    where: { userId },
    include: {
      workspace: {
        include: {
          _count: { select: { members: true, projects: true } },
        },
      },
    },
    orderBy: { joinedAt: "asc" },
  });
  return memberships.map((m) => ({
    workspaceId: m.workspace.id,
    name: m.workspace.name,
    slug: m.workspace.slug,
    description: m.workspace.description,
    type: m.workspace.type,
    role: m.role,
    memberCount: m.workspace._count.members,
    projectCount: m.workspace._count.projects,
  }));
}

export const authRouter = Router();

authRouter.post(
  "/register",
  authLimiter,
  validateBody(registerSchema),
  asyncHandler(async (req, res) => {
    const { name, email, password, jobTitle } = req.body;
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw AppError.conflict("An account with this email already exists");
    }

    const palette = ["#1D63ED", "#6366F1", "#0EA5E9", "#10B981", "#F59E0B"];
    const avatarColor = palette[Math.floor(Math.random() * palette.length)];
    const passwordHash = await bcrypt.hash(password, 12);

    const user = await prisma.user.create({
      data: { name, email, passwordHash, jobTitle: jobTitle ?? null, avatarColor },
      select: userSummarySelect,
    });

    // Auto-create a Personal Workspace + starter project + general channel
    const slugBase = slugify(name.split(" ")[0] || "personal");
    const ws = await prisma.workspace.create({
      data: {
        name: `${name.split(" ")[0]}'s Personal Space`,
        slug: `${slugBase}-${crypto.randomBytes(3).toString("hex")}`,
        description: "Your private workspace for daily focus, tasks, and notes.",
        type: "PERSONAL",
        members: { create: { userId: user.id, role: "OWNER" } },
      },
    });

    await prisma.project.create({
      data: {
        workspaceId: ws.id,
        leadId: user.id,
        name: "Getting Started",
        key: "HOME",
        description: "Your first Taskly project. Add tasks, switch views, or create a team workspace!",
        color: "#1D63ED",
        status: "ACTIVE",
        sections: {
          create: [
            { name: "To Do", position: 0 },
            { name: "In Progress", position: 1 },
            { name: "Done", position: 2 },
          ],
        },
      },
    });

    await prisma.channel.create({
      data: {
        workspaceId: ws.id,
        name: "general",
        description: "Personal scratchpad & updates",
        type: "PUBLIC",
        members: { create: { userId: user.id } },
        messages: {
          create: {
            authorId: user.id,
            body: "Welcome to Taskly v2! Create a Team Workspace from the sidebar switcher anytime to invite teammates.",
            isSystem: true,
          },
        },
      },
    });

    const accessToken = signAccessToken(user);
    const { raw } = await issueRefreshToken(user.id, req);
    setRefreshCookie(res, raw);

    const workspaces = await getWorkspacesForUser(user.id);
    res.status(201).json({ accessToken, user, workspaces });
  })
);

authRouter.post(
  "/login",
  authLimiter,
  validateBody(loginSchema),
  asyncHandler(async (req, res) => {
    const { email, password } = req.body;
    const found = await prisma.user.findUnique({ where: { email } });
    if (!found) {
      throw AppError.unauthorized("Invalid email or password");
    }

    const ok = await bcrypt.compare(password, found.passwordHash);
    if (!ok) {
      throw AppError.unauthorized("Invalid email or password");
    }

    const user = {
      id: found.id,
      name: found.name,
      email: found.email,
      jobTitle: found.jobTitle,
      bio: found.bio,
      avatarColor: found.avatarColor,
      timezone: found.timezone,
    };

    const accessToken = signAccessToken(user);
    const { raw } = await issueRefreshToken(user.id, req);
    setRefreshCookie(res, raw);

    const workspaces = await getWorkspacesForUser(user.id);
    res.json({ accessToken, user, workspaces });
  })
);

authRouter.post(
  "/refresh",
  asyncHandler(async (req, res) => {
    const raw = req.cookies?.[REFRESH_COOKIE] as string | undefined;
    if (!raw) {
      throw AppError.unauthorized("Missing refresh cookie");
    }

    const tokenHash = sha256(raw);
    const stored = await prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: { select: userSummarySelect } },
    });

    if (!stored) {
      clearRefreshCookie(res);
      throw AppError.unauthorized("Invalid refresh token");
    }

    // Reuse detection: if a previously rotated token is replayed, revoke whole family
    if (stored.revokedAt) {
      await prisma.refreshToken.updateMany({
        where: { familyId: stored.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      clearRefreshCookie(res);
      throw AppError.unauthorized("Refresh token reuse detected. Please log in again.");
    }

    if (stored.expiresAt.getTime() < Date.now()) {
      clearRefreshCookie(res);
      throw AppError.unauthorized("Refresh token expired");
    }

    const { raw: nextRaw, record: nextRecord } = await issueRefreshToken(
      stored.userId,
      req,
      stored.familyId
    );
    await prisma.refreshToken.update({
      where: { id: stored.id },
      data: { revokedAt: new Date(), replacedById: nextRecord.id },
    });

    setRefreshCookie(res, nextRaw);
    const accessToken = signAccessToken(stored.user);
    const workspaces = await getWorkspacesForUser(stored.userId);
    res.json({ accessToken, user: stored.user, workspaces });
  })
);

authRouter.post(
  "/logout",
  asyncHandler(async (req, res) => {
    const raw = req.cookies?.[REFRESH_COOKIE] as string | undefined;
    if (raw) {
      await prisma.refreshToken.updateMany({
        where: { tokenHash: sha256(raw), revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    clearRefreshCookie(res);
    res.json({ ok: true });
  })
);

authRouter.get(
  "/me",
  authenticate,
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: userSummarySelect,
    });
    if (!user) throw AppError.unauthorized();
    const workspaces = await getWorkspacesForUser(user.id);
    res.json({ user, workspaces });
  })
);

authRouter.patch(
  "/me",
  authenticate,
  validateBody(updateProfileSchema),
  asyncHandler(async (req, res) => {
    const user = await prisma.user.update({
      where: { id: req.user!.id },
      data: req.body,
      select: userSummarySelect,
    });
    res.json({ user });
  })
);

authRouter.post(
  "/change-password",
  authenticate,
  validateBody(changePasswordSchema),
  asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = req.body;
    const found = await prisma.user.findUnique({ where: { id: req.user!.id } });
    if (!found) throw AppError.unauthorized();

    const ok = await bcrypt.compare(currentPassword, found.passwordHash);
    if (!ok) throw AppError.badRequest("Current password is incorrect");

    const passwordHash = await bcrypt.hash(newPassword, 12);
    await prisma.user.update({
      where: { id: req.user!.id },
      data: { passwordHash },
    });
    await prisma.refreshToken.updateMany({
      where: { userId: req.user!.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    clearRefreshCookie(res);
    res.json({ ok: true, message: "Password updated. Please sign in again." });
  })
);
