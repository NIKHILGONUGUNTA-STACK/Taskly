import http from "http";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { allowedOrigins, env } from "./config/env.js";
import { prisma } from "./config/prisma.js";
import { errorHandler } from "./middleware/index.js";
import { authRouter } from "./modules/auth/auth.routes.js";
import { workspaceRouter } from "./modules/workspaces/workspace.routes.js";
import { projectRouter } from "./modules/projects/project.routes.js";
import { taskRouter } from "./modules/tasks/task.routes.js";
import { updateRouter } from "./modules/updates/update.routes.js";
import { inboxRouter } from "./modules/inbox/inbox.routes.js";
import { chatRouter } from "./modules/chat/chat.routes.js";
import { dmRouter } from "./modules/dm/dm.routes.js";
import { e2eeRouter } from "./modules/e2ee/e2ee.routes.js";
import { meetingRouter } from "./modules/meetings/meeting.routes.js";
import { calendarRouter } from "./modules/calendar/calendar.routes.js";
import { analyticsRouter } from "./modules/analytics/analytics.routes.js";
import { inboundWebhookRouter, integrationRouter } from "./modules/integrations/integration.routes.js";
import { searchRouter } from "./modules/search/search.routes.js";
import { initRealtime } from "./realtime/socket.js";
import {
  startReminderScheduler,
  stopReminderScheduler,
} from "./core/reminder-scheduler.js";

const app = express();
app.set("trust proxy", 1);
const server = http.createServer(app);

app.use(helmet());
app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
    exposedHeaders: ["X-Has-More", "X-Next-Cursor"],
  })
);
app.use(
  express.json({
    limit: "2mb",
    verify: (req, _res, buf) => {
      (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
    },
  })
);
app.use(cookieParser());

// Health Check
app.get("/api/v1/health", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({
      status: "ok",
      service: "taskly-api",
      version: "2.0.0",
      database: "connected",
      timestamp: new Date().toISOString(),
    });
  } catch {
    res.status(503).json({
      status: "degraded",
      service: "taskly-api",
      database: "disconnected",
    });
  }
});

// Mount Domain Routers
app.use("/api/v1/webhooks", inboundWebhookRouter);
app.use("/api/v1/auth", authRouter);
app.use("/api/v1/workspaces", workspaceRouter);
app.use("/api/v1/workspaces", projectRouter);
app.use("/api/v1/workspaces", taskRouter);
app.use("/api/v1/workspaces", updateRouter);
app.use("/api/v1/workspaces", inboxRouter);
app.use("/api/v1/workspaces", chatRouter);
app.use("/api/v1/dm", dmRouter);
app.use("/api/v1/e2ee", e2eeRouter);
app.use("/api/v1/workspaces", meetingRouter);
app.use("/api/v1/workspaces", calendarRouter);
app.use("/api/v1/workspaces", analyticsRouter);
app.use("/api/v1/workspaces", integrationRouter);
app.use("/api/v1/workspaces", searchRouter);

// 404 fallback
app.use("/api/v1/*", (_req, res) => {
  res.status(404).json({
    error: { code: "NOT_FOUND", message: "API route not found" },
  });
});

app.use(errorHandler);

initRealtime(server);
startReminderScheduler();

process.once("SIGTERM", () => stopReminderScheduler());
process.once("SIGINT", () => stopReminderScheduler());

server.listen(env.PORT, () => {
  console.log(`Taskly v2 API listening on http://localhost:${env.PORT}`);
});
