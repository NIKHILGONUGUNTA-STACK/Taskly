import { Router } from "express";
import { prisma } from "../../config/prisma.js";
import {
  getAccessibleChannelIds,
  getAccessibleProjectIds,
  getTaskVisibilityWhere,
} from "../../core/access.js";
import { asyncHandler } from "../../core/async-handler.js";
import { userSummarySelect } from "../../core/serializers.js";
import { authenticate, requireWorkspaceMember } from "../../middleware/index.js";

export const searchRouter = Router();
searchRouter.use(authenticate);

searchRouter.get(
  "/:wid/search",
  requireWorkspaceMember,
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    if (!q) {
      return res.json({ tasks: [], projects: [], members: [], meetings: [], messages: [] });
    }
    const wid = req.workspaceId!;
    const [accessibleProjectIds, accessibleChannelIds] = await Promise.all([
      getAccessibleProjectIds(wid, req.user!.id, req.workspaceRole),
      getAccessibleChannelIds(wid, req.user!.id, req.workspaceRole),
    ]);

    const [tasks, projects, members, meetings, messages] = await Promise.all([
      prisma.task.findMany({
        where: {
          workspaceId: wid,
          projectId: { in: accessibleProjectIds },
          AND: [
            getTaskVisibilityWhere(req.user!.id, req.workspaceRole),
            {
              OR: [
                { title: { contains: q, mode: "insensitive" } },
                { code: { contains: q, mode: "insensitive" } },
              ],
            },
          ],
        },
        include: { project: { select: { name: true } } },
        take: 8,
      }),
      prisma.project.findMany({
        where: {
          workspaceId: wid,
          id: { in: accessibleProjectIds },
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { key: { contains: q, mode: "insensitive" } },
          ],
        },
        take: 5,
      }),
      prisma.workspaceMember.findMany({
        where: {
          workspaceId: wid,
          user: {
            OR: [
              { name: { contains: q, mode: "insensitive" } },
              { email: { contains: q, mode: "insensitive" } },
            ],
          },
        },
        include: { user: { select: userSummarySelect } },
        take: 5,
      }),
      prisma.meeting.findMany({
        where: {
          workspaceId: wid,
          title: { contains: q, mode: "insensitive" },
          OR: [{ projectId: null }, { projectId: { in: accessibleProjectIds } }],
        },
        take: 5,
      }),
      prisma.message.findMany({
        where: {
          channelId: { in: accessibleChannelIds },
          body: { contains: q, mode: "insensitive" },
        },
        include: {
          channel: { select: { id: true, name: true } },
          author: { select: { name: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
    ]);

    res.json({
      tasks: tasks.map((t) => ({
        id: t.id,
        code: t.code,
        title: t.title,
        status: t.status,
        projectId: t.projectId,
        projectName: t.project.name,
      })),
      projects: projects.map((p) => ({
        id: p.id,
        key: p.key,
        name: p.name,
        color: p.color,
        status: p.status,
      })),
      members: members.map((m) => m.user),
      meetings: meetings.map((m) => ({
        id: m.id,
        title: m.title,
        startTime: m.startTime.toISOString(),
        status: m.status,
      })),
      messages: messages.map((m) => ({
        id: m.id,
        channelId: m.channel.id,
        channelName: m.channel.name,
        body: m.body.slice(0, 120),
        authorName: m.author.name,
      })),
    });
  })
);
