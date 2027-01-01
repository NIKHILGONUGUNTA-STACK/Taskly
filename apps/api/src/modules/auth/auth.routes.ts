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
import { authEmail } from "../../core/email-templates.js";
import { sendEmail } from "../../core/mailer.js";
import { userSummarySelect } from "../../core/serializers.js";
import { authenticate, validateBody } from "../../middleware/index.js";

const REFRESH_COOKIE = "taskly_refresh";
const GOOGLE_STATE_COOKIE = "taskly_google_oauth";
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

const cookieSameSite = (): "lax" | "none" => (env.COOKIE_SECURE ? "none" : "lax");

function setRefreshCookie(res: Response, rawToken: string) {
  res.cookie(REFRESH_COOKIE, rawToken, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: cookieSameSite(),
    path: "/api/v1/auth",
    maxAge: env.JWT_REFRESH_EXPIRES_DAYS * 24 * 60 * 60 * 1000,
  });
}

function clearRefreshCookie(res: Response) {
  res.clearCookie(REFRESH_COOKIE, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: cookieSameSite(),
    path: "/api/v1/auth",
  });
}

function isGoogleConfigured(): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

function serializeUser(u: {
  id: string;
  name: string;
  email: string;
  username: string | null;
  jobTitle: string | null;
  bio: string | null;
  githubUsername: string | null;
  invitePrivacy: string;
  avatarUrl: string | null;
  avatarColor: string;
  timezone: string;
  emailVerifiedAt: Date | null;
  authProvider: string;
}) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    username: u.username,
    jobTitle: u.jobTitle,
    bio: u.bio,
    githubUsername: u.githubUsername,
    invitePrivacy: u.invitePrivacy,
    avatarUrl: u.avatarUrl,
    avatarColor: u.avatarColor,
    timezone: u.timezone,
    emailVerifiedAt: u.emailVerifiedAt?.toISOString() ?? null,
    authProvider: u.authProvider,
  };
}

async function provisionPersonalWorkspace(user: { id: string; name: string }) {
  const first = user.name.split(" ")[0] || "personal";
  const slugBase = slugify(first) || "personal";
  const ws = await prisma.workspace.create({
    data: {
      name: `${first}'s Personal Space`,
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
      members: { create: { userId: user.id } },
      messages: {
        create: {
          authorId: user.id,
          body: "Welcome to Taskly! Create a Team Workspace from the sidebar switcher anytime to invite teammates.",
          isSystem: true,
        },
      },
    },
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
  await sendEmail(
    authEmail({
      to: user.email,
      recipientName: user.name,
      kind: "verify",
      actionUrl: url,
    })
  );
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

function safeTimingEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

export const authRouter = Router();

authRouter.get("/providers", (_req, res) => {
  res.json({
    google: isGoogleConfigured(),
    apple: false,
  });
});

function resolveAllowedReturnOrigin(req: Request): string {
  const referer = req.get("referer");
  if (!referer) return CLIENT_BASE;
  try {
    const origin = new URL(referer).origin;
    if (allowedOrigins.includes(origin)) return origin;
  } catch {
    // ignore malformed referer
  }
  return CLIENT_BASE;
}

// ---- Google OAuth 2.0 (Authorization Code + PKCE + CSRF state) ----
authRouter.get("/google", (req, res) => {
  const returnOrigin = resolveAllowedReturnOrigin(req);
  if (!isGoogleConfigured()) {
    return res.redirect(`${returnOrigin}/login?oauth_error=google_not_configured`);
  }

  const state = crypto.randomBytes(32).toString("base64url");
  const codeVerifier = crypto.randomBytes(32).toString("base64url");
  const codeChallenge = crypto
    .createHash("sha256")
    .update(codeVerifier)
    .digest("base64url");

  res.cookie(
    GOOGLE_STATE_COOKIE,
    JSON.stringify({ state, codeVerifier, returnOrigin }),
    {
      httpOnly: true,
      secure: env.COOKIE_SECURE,
      sameSite: "lax",
      path: "/api/v1/auth/google",
      maxAge: 10 * 60 * 1000,
    }
  );

  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: env.GOOGLE_CALLBACK_URL,
    response_type: "code",
    scope: "openid email profile",
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    prompt: "select_account",
    access_type: "online",
  });

  return res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
});

authRouter.get(
  "/google/callback",
  asyncHandler(async (req, res) => {
    const rawStateCookie = req.cookies?.[GOOGLE_STATE_COOKIE] as string | undefined;
    res.clearCookie(GOOGLE_STATE_COOKIE, {
      httpOnly: true,
      secure: env.COOKIE_SECURE,
      sameSite: "lax",
      path: "/api/v1/auth/google",
    });

    if (typeof req.query.error === "string") {
      return res.redirect(`${CLIENT_BASE}/login?oauth_error=cancelled`);
    }

    if (!isGoogleConfigured()) {
      return res.redirect(`${CLIENT_BASE}/login?oauth_error=google_not_configured`);
    }

    const code = typeof req.query.code === "string" ? req.query.code : "";
    const state = typeof req.query.state === "string" ? req.query.state : "";
    if (!code || !state || !rawStateCookie) {
      return res.redirect(`${CLIENT_BASE}/login?oauth_error=invalid_state`);
    }

    let stored: { state?: string; codeVerifier?: string; returnOrigin?: string } = {};
    try {
      stored = JSON.parse(rawStateCookie);
    } catch {
      return res.redirect(`${CLIENT_BASE}/login?oauth_error=invalid_state`);
    }

    const redirectBase =
      stored.returnOrigin && allowedOrigins.includes(stored.returnOrigin)
        ? stored.returnOrigin
        : CLIENT_BASE;

    if (!stored.state || !stored.codeVerifier || !safeTimingEqual(state, stored.state)) {
      return res.redirect(`${redirectBase}/login?oauth_error=invalid_state`);
    }

    // Exchange authorization code for tokens (server-side, PKCE verified)
    const tokenResp = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: env.GOOGLE_CALLBACK_URL,
        grant_type: "authorization_code",
        code_verifier: stored.codeVerifier,
      }),
    });

    if (!tokenResp.ok) {
      console.error("Google token exchange failed:", tokenResp.status);
      return res.redirect(`${redirectBase}/login?oauth_error=token_exchange_failed`);
    }

    const tokenJson = (await tokenResp.json()) as { access_token?: string };
    if (!tokenJson.access_token) {
      return res.redirect(`${redirectBase}/login?oauth_error=token_exchange_failed`);
    }

    // Retrieve verified OpenID profile directly from Google
    const profileResp = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    if (!profileResp.ok) {
      return res.redirect(`${redirectBase}/login?oauth_error=profile_fetch_failed`);
    }

    const profile = (await profileResp.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
      picture?: string;
    };

    if (!profile.sub || !profile.email || profile.email_verified !== true) {
      return res.redirect(`${redirectBase}/login?oauth_error=unverified_email`);
    }

    const email = profile.email.toLowerCase();
    const avatarUrl =
      typeof profile.picture === "string" && profile.picture.startsWith("https://")
        ? profile.picture
        : null;
    let userRow = await prisma.user.findUnique({
      where: { googleId: profile.sub },
      select: userSummarySelect,
    });

    if (userRow) {
      if (avatarUrl && userRow.avatarUrl !== avatarUrl) {
        userRow = await prisma.user.update({
          where: { id: userRow.id },
          data: { avatarUrl },
          select: userSummarySelect,
        });
      }
    } else {
      const byEmail = await prisma.user.findUnique({ where: { email } });
      if (byEmail) {
        // Safely link Google account to existing verified email account
        userRow = await prisma.user.update({
          where: { id: byEmail.id },
          data: {
            googleId: profile.sub,
            emailVerifiedAt: byEmail.emailVerifiedAt ?? new Date(),
            ...(avatarUrl ? { avatarUrl } : {}),
          },
          select: userSummarySelect,
        });
      } else {
        const palette = ["#1D63ED", "#6366F1", "#0EA5E9", "#10B981", "#F59E0B"];
        const avatarColor = palette[Math.floor(Math.random() * palette.length)];
        userRow = await prisma.user.create({
          data: {
            email,
            name: profile.name?.trim() || email.split("@")[0],
            googleId: profile.sub,
            authProvider: "GOOGLE",
            passwordHash: null,
            emailVerifiedAt: new Date(),
            avatarUrl,
            avatarColor,
          },
          select: userSummarySelect,
        });
        await provisionPersonalWorkspace(userRow);
      }
    }

    // Issue Taskly HttpOnly rotating refresh cookie — zero tokens in URL!
    const { raw } = await issueRefreshToken(userRow.id, req);
    setRefreshCookie(res, raw);
    return res.redirect(`${redirectBase}/app`);
  })
);

// ---- Local Email / Password Auth ----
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

    await provisionPersonalWorkspace(userRow);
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
    if (!found) {
      throw AppError.unauthorized("Invalid email or password");
    }
    if (!found.passwordHash) {
      throw AppError.unauthorized(
        "This account uses Google Sign-In. Please click Login with Google."
      );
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

    if (stored.revokedAt) {
      // Allow a brief grace window for concurrent rotation retries (e.g. multiple tabs)
      // without wiping out the newly issued token family or cookie.
      const recentlyRotated =
        Boolean(stored.replacedById) &&
        Date.now() - stored.revokedAt.getTime() < 10_000;
      if (recentlyRotated) {
        throw new AppError(409, "REFRESH_ROTATED", "Session already refreshed. Please retry.");
      }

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
      await sendEmail(
        authEmail({
          to: user.email,
          recipientName: user.name,
          kind: "reset",
          actionUrl: url,
        })
      );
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
    const normalizedUsername =
      req.body.username !== undefined
        ? req.body.username?.trim()
          ? req.body.username.trim().toLowerCase().replace(/^@/, "")
          : null
        : undefined;

    if (normalizedUsername) {
      const taken = await prisma.user.findFirst({
        where: { username: normalizedUsername, id: { not: req.user!.id } },
        select: { id: true },
      });
      if (taken) {
        throw AppError.conflict("That @username is already taken");
      }
    }

    const userRow = await prisma.user.update({
      where: { id: req.user!.id },
      data: {
        ...req.body,
        username: normalizedUsername,
        githubUsername:
          req.body.githubUsername !== undefined
            ? req.body.githubUsername?.trim()
              ? req.body.githubUsername.trim().toLowerCase()
              : null
            : undefined,
      },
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
