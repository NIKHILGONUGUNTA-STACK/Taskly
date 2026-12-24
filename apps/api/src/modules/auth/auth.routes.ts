import crypto from "crypto";
import bcrypt from "bcryptjs";
import { Router, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  updateProfileSchema,
  verifyEmailSchema,
} from "@taskly/shared";
import { allowedOrigins, env } from "../../config/env.js";
import { prisma } from "../../config/prisma.js";
import { asyncHandler } from "../../core/async-handler.js";
import { AppError } from "../../core/errors.js";
import {
  generateOpaqueToken,
  sha256,
  signAccessToken,
  slugify,
} from "../../core/jwt.js";
import { sendEmail } from "../../core/mailer.js";
import { userSummarySelect } from "../../core/serializers.js";
import { authenticate, validateBody } from "../../middleware/index.js";

const REFRESH_COOKIE = "taskly_refresh";
const CLIENT_BASE = allowedOrigins[0] || "http://localhost:5173";

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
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

function serializeUser(u: {
  id: string;
  name: string;
  email: string;
  jobTitle: string | null;
  bio: string | null;
  avatarColor: string;
  timezone: string;
  emailVerifiedAt: Date | null;
  authProvider: string;
}) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    jobTitle: u.jobTitle,
    bio: u.bio,
    avatarColor: u.avatarColor,
    timezone: u.timezone,
    emailVerifiedAt: u.emailVerifiedAt?.toISOString() ?? null,
    authProvider: u.authProvider,
  };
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

async function issueVerificationEmail(user: { id: string; email: string; name: string }) {
  const raw = generateOpaqueToken(32);
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  await prisma.emailVerificationToken.create({
    data: {
      userId: user.id,
      tokenHash: sha256(raw),
      expiresAt,
    },
  });
  const url = `${CLIENT_BASE}/verify-email?token=${encodeURIComponent(raw)}`;
  await sendEmail({
    to: user.email,
    subject: "Verify your Taskly email address",
    text: `Hi ${user.name}, confirm your email address within 24 hours to verify your Taskly account.`,
    actionUrl: url,
  });
  return env.NODE_ENV !== "production" ? { devPreviewToken: raw } : {};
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

    const userRow = await prisma.user.create({
      data: {
        name,
        email,
        passwordHash,
        authProvider: "LOCAL",
        jobTitle: jobTitle ?? null,
        avatarColor,
      },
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
        members: { create: { userId: userRow.id, role: "OWNER" } },
      },
    });

    await prisma.project.create({
      data: {
        workspaceId: ws.id,
        leadId: userRow.id,
        name: "Getting Started",
        key: "HOME",
        description: "Your first Taskly project. Add tasks, switch views, or create a team workspace.",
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
        members: { create: { userId: userRow.id } },
        messages: {
          create: {
            authorId: userRow.id,
            body: "Welcome to Taskly! Create a Team Workspace from the sidebar switcher anytime to invite teammates.",
            isSystem: true,
          },
        },
      },
    });

    await issueVerificationEmail(userRow);

    const user = serializeUser(userRow);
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
    if (!found || !found.passwordHash) {
      throw AppError.unauthorized("Invalid email or password");
    }

    const ok = await bcrypt.compare(password, found.passwordHash);
    if (!ok) {
      throw AppError.unauthorized("Invalid email or password");
    }

    const user = serializeUser(found);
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
    const user = serializeUser(stored.user);
    const accessToken = signAccessToken(user);
    const workspaces = await getWorkspacesForUser(user.id);
    res.json({ accessToken, user, workspaces });
  })
);

authRouter.post(
  "/logout",
  asyncHandler(async (req, res) => {
    const raw = req.cookies?.[REFRESH_COOKIE] as string | undefined;
    if (raw) {
      const stored = await prisma.refreshToken.findUnique({
        where: { tokenHash: sha256(raw) },
      });
      if (stored) {
        await prisma.refreshToken.updateMany({
          where: { familyId: stored.familyId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
    }
    clearRefreshCookie(res);
    res.json({ ok: true });
  })
);

authRouter.post(
  "/verify-email",
  authLimiter,
  validateBody(verifyEmailSchema),
  asyncHandler(async (req, res) => {
    const tokenHash = sha256(req.body.token);
    const record = await prisma.emailVerificationToken.findUnique({
      where: { tokenHash },
    });
    if (!record || record.usedAt || record.expiresAt.getTime() < Date.now()) {
      throw AppError.badRequest("Verification link is invalid or expired");
    }

    await prisma.$transaction([
      prisma.emailVerificationToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      }),
      prisma.user.update({
        where: { id: record.userId },
        data: { emailVerifiedAt: new Date() },
      }),
    ]);

    res.json({ ok: true, message: "Email verified successfully" });
  })
);

authRouter.post(
  "/resend-verification",
  authenticate,
  authLimiter,
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: userSummarySelect,
    });
    if (!user) throw AppError.unauthorized();
    if (user.emailVerifiedAt) {
      return res.json({ ok: true, alreadyVerified: true });
    }
    await prisma.emailVerificationToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    await issueVerificationEmail(user);
    res.json({ ok: true, message: "Verification link sent" });
  })
);

authRouter.post(
  "/forgot-password",
  authLimiter,
  validateBody(forgotPasswordSchema),
  asyncHandler(async (req, res) => {
    const { email } = req.body;
    const user = await prisma.user.findUnique({ where: { email } });

    // Always return 200 to prevent account enumeration
    if (user) {
      await prisma.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      const raw = generateOpaqueToken(32);
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
      await prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash: sha256(raw),
          expiresAt,
        },
      });
      const url = `${CLIENT_BASE}/reset-password?token=${encodeURIComponent(raw)}`;
      await sendEmail({
        to: user.email,
        subject: "Reset your Taskly password",
        text: `Hi ${user.name}, use the link below within 1 hour to reset your Taskly password.`,
        actionUrl: url,
      });
    }

    res.json({
      ok: true,
      message: "If an account exists for that email, password reset instructions have been sent.",
    });
  })
);

authRouter.post(
  "/reset-password",
  authLimiter,
  validateBody(resetPasswordSchema),
  asyncHandler(async (req, res) => {
    const { token, newPassword } = req.body;
    const record = await prisma.passwordResetToken.findUnique({
      where: { tokenHash: sha256(token) },
    });
    if (!record || record.usedAt || record.expiresAt.getTime() < Date.now()) {
      throw AppError.badRequest("Reset link is invalid or expired");
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);
    await prisma.$transaction([
      prisma.passwordResetToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      }),
      prisma.user.update({
        where: { id: record.userId },
        data: { passwordHash },
      }),
      prisma.refreshToken.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    clearRefreshCookie(res);
    res.json({ ok: true, message: "Password reset successfully. Please log in." });
  })
);

authRouter.get(
  "/me",
  authenticate,
  asyncHandler(async (req, res) => {
    const userRow = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: userSummarySelect,
    });
    if (!userRow) throw AppError.unauthorized();
    const workspaces = await getWorkspacesForUser(userRow.id);
    res.json({ user: serializeUser(userRow), workspaces });
  })
);

authRouter.patch(
  "/me",
  authenticate,
  validateBody(updateProfileSchema),
  asyncHandler(async (req, res) => {
    const userRow = await prisma.user.update({
      where: { id: req.user!.id },
      data: req.body,
      select: userSummarySelect,
    });
    res.json({ user: serializeUser(userRow) });
  })
);

authRouter.post(
  "/change-password",
  authenticate,
  validateBody(changePasswordSchema),
  asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = req.body;
    const found = await prisma.user.findUnique({ where: { id: req.user!.id } });
    if (!found || !found.passwordHash) {
      throw AppError.badRequest("Password login is not enabled for this account");
    }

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

// ---- Active Sessions Management ----
authRouter.get(
  "/sessions",
  authenticate,
  asyncHandler(async (req, res) => {
    const rawCookie = req.cookies?.[REFRESH_COOKIE] as string | undefined;
    let currentFamilyId: string | null = null;
    if (rawCookie) {
      const current = await prisma.refreshToken.findUnique({
        where: { tokenHash: sha256(rawCookie) },
        select: { familyId: true },
      });
      currentFamilyId = current?.familyId ?? null;
    }

    const tokens = await prisma.refreshToken.findMany({
      where: {
        userId: req.user!.id,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: "desc" },
    });

    res.json(
      tokens.map((t) => ({
        familyId: t.familyId,
        userAgent: t.userAgent,
        ipAddress: t.ipAddress,
        createdAt: t.createdAt.toISOString(),
        expiresAt: t.expiresAt.toISOString(),
        isCurrent: Boolean(currentFamilyId && t.familyId === currentFamilyId),
      }))
    );
  })
);

authRouter.delete(
  "/sessions/:familyId",
  authenticate,
  asyncHandler(async (req, res) => {
    await prisma.refreshToken.updateMany({
      where: {
        userId: req.user!.id,
        familyId: req.params.familyId,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
    res.json({ ok: true });
  })
);

authRouter.post(
  "/sessions/revoke-others",
  authenticate,
  asyncHandler(async (req, res) => {
    const rawCookie = req.cookies?.[REFRESH_COOKIE] as string | undefined;
    let currentFamilyId: string | null = null;
    if (rawCookie) {
      const current = await prisma.refreshToken.findUnique({
        where: { tokenHash: sha256(rawCookie) },
        select: { familyId: true },
      });
      currentFamilyId = current?.familyId ?? null;
    }

    await prisma.refreshToken.updateMany({
      where: {
        userId: req.user!.id,
        revokedAt: null,
        ...(currentFamilyId ? { familyId: { not: currentFamilyId } } : {}),
      },
      data: { revokedAt: new Date() },
    });
    res.json({ ok: true });
  })
);
