import crypto from "crypto";
import type { Request } from "express";
import { Router } from "express";
import {
  createApiKeySchema,
  createWebhookSchema,
  INTEGRATION_PROVIDERS,
  upsertIntegrationSchema,
} from "@taskly/shared";
import { env } from "../../config/env.js";
import { prisma } from "../../config/prisma.js";
import { asyncHandler } from "../../core/async-handler.js";
import { AppError } from "../../core/errors.js";
import { generateApiKey } from "../../core/jwt.js";
import {
  getMailerStatus,
  sendEmail,
  verifyMailerConnection,
} from "../../core/mailer.js";
import { dispatchWebhookEvent } from "../../core/webhooks.js";
import {
  authenticate,
  requirePermission,
  requireWorkspaceMember,
  validateBody,
} from "../../middleware/index.js";
import {
  handleGithubEvent,
  timingSafeTokenEqual,
  verifyGithubSignature,
} from "./github.automation.js";

export const inboundWebhookRouter = Router();

// Inbound webhook receiver (HMAC-SHA256 for GitHub or timing-safe token for other providers)
inboundWebhookRouter.post(
  "/inbound/:provider/:wid",
  asyncHandler(async (req, res) => {
    const provider = req.params.provider.toUpperCase();
    const wid = req.params.wid;
    const integration = await prisma.integration.findFirst({
      where: {
        workspaceId: wid,
        provider: provider as never,
        enabled: true,
      },
    });
    if (!integration) {
      throw AppError.notFound("Integration not active for this workspace");
    }

    if (integration.webhookToken) {
      const ghSig = req.headers["x-hub-signature-256"];
      const tokenHeader = req.headers["x-taskly-token"];
      const tokenQuery = req.query.token;
      const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;

      if (provider === "GITHUB" && typeof ghSig === "string") {
        if (!verifyGithubSignature(rawBody, ghSig, integration.webhookToken)) {
          throw AppError.unauthorized("Invalid GitHub HMAC signature");
        }
      } else {
        const provided =
          typeof tokenHeader === "string"
            ? tokenHeader
            : typeof tokenQuery === "string"
            ? tokenQuery
            : "";
        if (!provided || !timingSafeTokenEqual(provided, integration.webhookToken)) {
          throw AppError.unauthorized("Invalid inbound webhook token");
        }
      }
    }

    await prisma.integration.update({
      where: { id: integration.id },
      data: { lastSyncAt: new Date() },
    });

    if (provider === "GITHUB") {
      const ghEvent =
        typeof req.headers["x-github-event"] === "string"
          ? req.headers["x-github-event"]
          : "unknown";
      const result = await handleGithubEvent(
        wid,
        ghEvent,
        (req.body ?? {}) as Record<string, unknown>
      );
      return res.json({
        ok: true,
        receivedAt: new Date().toISOString(),
        ...result,
      });
    }

    await prisma.activityLog.create({
      data: {
        workspaceId: wid,
        action: `integration.${provider.toLowerCase()}`,
        summary: `Received inbound event from ${provider}`,
        metadata: (req.body ?? {}) as object,
      },
    });

    res.json({ ok: true, receivedAt: new Date().toISOString() });
  })
);

export const integrationRouter = Router();
integrationRouter.use(authenticate);

// ---- Integrations Catalog & State ----
integrationRouter.get(
  "/:wid/integrations",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const existing = await prisma.integration.findMany({
      where: { workspaceId: req.workspaceId! },
    });
    const byProvider = new Map(existing.map((i) => [i.provider, i]));

    res.json(
      INTEGRATION_PROVIDERS.map((provider) => {
        const row = byProvider.get(provider);
        return {
          id: row?.id ?? `new-${provider}`,
          provider,
          enabled: row?.enabled ?? false,
          status: row?.enabled ? "CONNECTED" : "AVAILABLE",
          config: (row?.config as Record<string, unknown>) ?? {},
          lastSyncAt: row?.lastSyncAt?.toISOString() ?? null,
          hasWebhookToken: Boolean(row?.webhookToken),
        };
      })
    );
  })
);

integrationRouter.get(
  "/:wid/integrations/github/status",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const wid = req.workspaceId!;
    const canManage =
      req.workspaceRole === "OWNER" || req.workspaceRole === "ADMIN";
    const [integration, mappedSpaces, recentEvents] = await Promise.all([
      prisma.integration.findUnique({
        where: { workspaceId_provider: { workspaceId: wid, provider: "GITHUB" } },
      }),
      prisma.project.findMany({
        where: { workspaceId: wid, githubRepo: { not: null } },
        select: {
          id: true,
          name: true,
          key: true,
          color: true,
          githubRepo: true,
          githubAutoComplete: true,
          githubPostToChannel: true,
        },
        orderBy: { name: "asc" },
      }),
      prisma.activityLog.findMany({
        where: {
          workspaceId: wid,
          OR: [
            { action: { startsWith: "github." } },
            { action: { startsWith: "integration.github" } },
          ],
        },
        orderBy: { createdAt: "desc" },
        take: 15,
      }),
    ]);

    const protocol = req.protocol;
    const host = req.get("host") || `localhost:${env.PORT}`;
    const webhookUrl = `${protocol}://${host}/api/v1/webhooks/inbound/github/${wid}`;

    res.json({
      enabled: integration?.enabled ?? false,
      lastSyncAt: integration?.lastSyncAt?.toISOString() ?? null,
      webhookUrl,
      webhookSecret: canManage ? integration?.webhookToken ?? null : null,
      mappedSpaces,
      recentEvents: recentEvents.map((e) => ({
        id: e.id,
        action: e.action,
        summary: e.summary,
        createdAt: e.createdAt.toISOString(),
      })),
    });
  })
);

integrationRouter.post(
  "/:wid/integrations/:provider/rotate-secret",
  requireWorkspaceMember,
  requirePermission("integrations:manage"),
  asyncHandler(async (req, res) => {
    const provider = req.params.provider.toUpperCase();
    const webhookToken = crypto.randomBytes(24).toString("hex");
    const row = await prisma.integration.upsert({
      where: {
        workspaceId_provider: {
          workspaceId: req.workspaceId!,
          provider: provider as never,
        },
      },
      update: { webhookToken },
      create: {
        workspaceId: req.workspaceId!,
        provider: provider as never,
        enabled: true,
        config: {},
        webhookToken,
      },
    });
    res.json({ ok: true, provider: row.provider, webhookSecret: row.webhookToken });
  })
);

integrationRouter.post(
  "/:wid/integrations",
  requireWorkspaceMember,
  requirePermission("integrations:manage"),
  validateBody(upsertIntegrationSchema),
  asyncHandler(async (req, res) => {
    const { provider, enabled, config } = req.body;
    const row = await prisma.integration.upsert({
      where: { workspaceId_provider: { workspaceId: req.workspaceId!, provider } },
      update: {
        enabled,
        config: config as object,
        lastSyncAt: enabled ? new Date() : undefined,
      },
      create: {
        workspaceId: req.workspaceId!,
        provider,
        enabled,
        config: config as object,
        webhookToken: crypto.randomBytes(16).toString("hex"),
        lastSyncAt: enabled ? new Date() : null,
      },
    });
    res.json({
      id: row.id,
      provider: row.provider,
      enabled: row.enabled,
      status: row.enabled ? "CONNECTED" : "AVAILABLE",
      config: row.config,
      lastSyncAt: row.lastSyncAt?.toISOString() ?? null,
    });
  })
);

// ---- Outbound Webhooks ----
integrationRouter.get(
  "/:wid/webhooks",
  requireWorkspaceMember,
  requirePermission("integrations:manage"),
  asyncHandler(async (req, res) => {
    const hooks = await prisma.webhookEndpoint.findMany({
      where: { workspaceId: req.workspaceId! },
      include: {
        deliveries: { orderBy: { createdAt: "desc" }, take: 8 },
      },
      orderBy: { createdAt: "desc" },
    });
    res.json(
      hooks.map((h) => ({
        id: h.id,
        name: h.name,
        url: h.url,
        events: h.events,
        active: h.active,
        secretPreview: `${h.secret.slice(0, 6)}••••••`,
        createdAt: h.createdAt.toISOString(),
        deliveries: h.deliveries.map((d) => ({
          id: d.id,
          event: d.event,
          statusCode: d.statusCode,
          success: d.success,
          durationMs: d.durationMs,
          createdAt: d.createdAt.toISOString(),
        })),
      }))
    );
  })
);

integrationRouter.post(
  "/:wid/webhooks",
  requireWorkspaceMember,
  requirePermission("integrations:manage"),
  validateBody(createWebhookSchema),
  asyncHandler(async (req, res) => {
    const secret = crypto.randomBytes(24).toString("hex");
    const hook = await prisma.webhookEndpoint.create({
      data: {
        workspaceId: req.workspaceId!,
        name: req.body.name,
        url: req.body.url,
        events: req.body.events,
        active: req.body.active,
        secret,
      },
    });
    res.status(201).json({
      id: hook.id,
      name: hook.name,
      url: hook.url,
      events: hook.events,
      active: hook.active,
      secret, // Shown only once on creation!
      secretPreview: `${secret.slice(0, 6)}••••••`,
      createdAt: hook.createdAt.toISOString(),
      deliveries: [],
    });
  })
);

integrationRouter.post(
  "/:wid/webhooks/:id/test",
  requireWorkspaceMember,
  requirePermission("integrations:manage"),
  asyncHandler(async (req, res) => {
    const hook = await prisma.webhookEndpoint.findFirst({
      where: { id: req.params.id, workspaceId: req.workspaceId! },
    });
    if (!hook) throw AppError.notFound("Webhook not found");
    await dispatchWebhookEvent(req.workspaceId!, "webhook.ping", {
      message: "Docket webhook connectivity test",
      triggeredBy: req.user!.name,
    });
    res.json({ ok: true });
  })
);

integrationRouter.delete(
  "/:wid/webhooks/:id",
  requireWorkspaceMember,
  requirePermission("integrations:manage"),
  asyncHandler(async (req, res) => {
    await prisma.webhookEndpoint.deleteMany({
      where: { id: req.params.id, workspaceId: req.workspaceId! },
    });
    res.json({ ok: true });
  })
);

// ---- API Keys ----
integrationRouter.get(
  "/:wid/api-keys",
  requireWorkspaceMember,
  requirePermission("integrations:manage"),
  asyncHandler(async (req, res) => {
    const keys = await prisma.apiKey.findMany({
      where: { workspaceId: req.workspaceId! },
      orderBy: { createdAt: "desc" },
    });
    res.json(
      keys.map((k) => ({
        id: k.id,
        name: k.name,
        prefix: k.prefix,
        createdAt: k.createdAt.toISOString(),
        lastUsedAt: k.lastUsedAt?.toISOString() ?? null,
        expiresAt: k.expiresAt?.toISOString() ?? null,
      }))
    );
  })
);

integrationRouter.post(
  "/:wid/api-keys",
  requireWorkspaceMember,
  requirePermission("integrations:manage"),
  validateBody(createApiKeySchema),
  asyncHandler(async (req, res) => {
    const { raw, prefix, hash } = generateApiKey();
    const expiresAt = req.body.expiresInDays
      ? new Date(Date.now() + req.body.expiresInDays * 24 * 60 * 60 * 1000)
      : null;

    const record = await prisma.apiKey.create({
      data: {
        workspaceId: req.workspaceId!,
        createdById: req.user!.id,
        name: req.body.name,
        prefix,
        keyHash: hash,
        expiresAt,
      },
    });
    res.status(201).json({
      id: record.id,
      name: record.name,
      prefix: record.prefix,
      key: raw, // Shown once!
      createdAt: record.createdAt.toISOString(),
      expiresAt: record.expiresAt?.toISOString() ?? null,
    });
  })
);

integrationRouter.delete(
  "/:wid/api-keys/:id",
  requireWorkspaceMember,
  requirePermission("integrations:manage"),
  asyncHandler(async (req, res) => {
    await prisma.apiKey.deleteMany({
      where: { id: req.params.id, workspaceId: req.workspaceId! },
    });
    res.json({ ok: true });
  })
);

// ---- Outbound Email (SMTP) Status, Verify & Self-Test ----
integrationRouter.get(
  "/:wid/email/status",
  requireWorkspaceMember,
  requirePermission("integrations:manage"),
  asyncHandler(async (_req, res) => {
    res.json(getMailerStatus());
  })
);

integrationRouter.post(
  "/:wid/email/verify",
  requireWorkspaceMember,
  requirePermission("integrations:manage"),
  asyncHandler(async (_req, res) => {
    const result = await verifyMailerConnection();
    res.json(result);
  })
);

integrationRouter.post(
  "/:wid/email/test",
  requireWorkspaceMember,
  requirePermission("integrations:manage"),
  asyncHandler(async (req, res) => {
    const result = await sendEmail({
      to: req.user!.email,
      subject: "Docket SMTP test email",
      text: `Hi ${req.user!.name},\nYour Docket outbound email service is working properly.\nSent at: ${new Date().toUTCString().replace("GMT", "UTC")}`,
      actionUrl: env.CLIENT_ORIGIN.split(",")[0]?.trim() || "http://localhost:5173",
      actionLabel: "Open Docket",
    });
    if (!result.delivered) {
      throw AppError.badRequest(result.error || "Failed to send test email");
    }
    res.json({
      ok: true,
      to: req.user!.email,
      mode: result.mode,
      messageId: result.messageId ?? null,
    });
  })
);
