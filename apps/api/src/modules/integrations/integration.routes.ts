import crypto from "crypto";
import { Router } from "express";
import {
  createApiKeySchema,
  createWebhookSchema,
  INTEGRATION_PROVIDERS,
  upsertIntegrationSchema,
} from "@taskly/shared";
import { prisma } from "../../config/prisma.js";
import { asyncHandler } from "../../core/async-handler.js";
import { AppError } from "../../core/errors.js";
import { generateApiKey } from "../../core/jwt.js";
import { dispatchWebhookEvent } from "../../core/webhooks.js";
import {
  authenticate,
  requirePermission,
  requireWorkspaceMember,
  validateBody,
} from "../../middleware/index.js";

export const inboundWebhookRouter = Router();

// Inbound webhook receiver (token-authenticated, no Bearer needed)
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

    const token =
      req.headers["x-taskly-token"] ||
      req.headers["x-hub-signature-256"] ||
      req.query.token;
    if (integration.webhookToken && token !== integration.webhookToken) {
      throw AppError.unauthorized("Invalid inbound webhook token");
    }

    await prisma.integration.update({
      where: { id: integration.id },
      data: { lastSyncAt: new Date() },
    });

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
        };
      })
    );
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
      message: "Taskly webhook connectivity test",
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
