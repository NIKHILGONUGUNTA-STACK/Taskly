import crypto from "crypto";
import type { WebhookEvent } from "@taskly/shared";
import { prisma } from "../config/prisma.js";
import { signWebhookPayload } from "./jwt.js";

export async function dispatchWebhookEvent(
  workspaceId: string,
  event: WebhookEvent,
  data: Record<string, unknown>
): Promise<void> {
  const endpoints = await prisma.webhookEndpoint.findMany({
    where: {
      workspaceId,
      active: true,
      events: { has: event },
    },
  });

  if (!endpoints.length) return;

  const payload = {
    id: crypto.randomUUID(),
    event,
    workspaceId,
    timestamp: new Date().toISOString(),
    data,
  };
  const body = JSON.stringify(payload);

  await Promise.allSettled(
    endpoints.map(async (ep) => {
      const ts = Math.floor(Date.now() / 1000);
      const signature = signWebhookPayload(ep.secret, ts, body);
      const start = Date.now();
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        const resp = await fetch(ep.url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "User-Agent": "Taskly-Webhooks/2.0",
            "X-Taskly-Event": event,
            "X-Taskly-Signature": signature,
          },
          body,
          signal: controller.signal,
        });
        clearTimeout(timer);
        await prisma.webhookDelivery.create({
          data: {
            endpointId: ep.id,
            event,
            payload: payload as object,
            statusCode: resp.status,
            success: resp.ok,
            durationMs: Date.now() - start,
            responseMsg: resp.statusText.slice(0, 200),
          },
        });
      } catch (err) {
        await prisma.webhookDelivery.create({
          data: {
            endpointId: ep.id,
            event,
            payload: payload as object,
            statusCode: null,
            success: false,
            durationMs: Date.now() - start,
            responseMsg: err instanceof Error ? err.message.slice(0, 200) : "Request failed",
          },
        });
      }
    })
  );
}
