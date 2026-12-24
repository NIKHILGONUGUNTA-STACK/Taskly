import "dotenv/config";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

function addDays(base: Date, days: number, hours = 10, minutes = 0): Date {
  const d = new Date(base);
  d.setDate(d.getDate() + days);
  d.setHours(hours, minutes, 0, 0);
  return d;
}

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

async function main() {
  console.log("Seeding Taskly v2 PostgreSQL database...");

  const existing = await prisma.workspace.findUnique({
    where: { slug: "taskly-studio" },
  });
  if (existing) {
    console.log("Demo workspace already exists — skipping seed.");
    return;
  }

  const passwordHash = await bcrypt.hash("Taskly@123", 12);
  const now = new Date();

  // ---- Users ----
  const [nikhil, ananya, rohan, maya, sam] = await Promise.all([
    prisma.user.upsert({
      where: { email: "nikhil@taskly.dev" },
      update: {},
      create: {
        email: "nikhil@taskly.dev",
        name: "Nikhil Gonugunta",
        passwordHash,
        jobTitle: "Founder & Product Engineer",
        bio: "Building unified productivity workflows for individuals and fast-moving teams.",
        avatarColor: "#1D63ED",
      },
    }),
    prisma.user.upsert({
      where: { email: "ananya@taskly.dev" },
      update: {},
      create: {
        email: "ananya@taskly.dev",
        name: "Ananya Rao",
        passwordHash,
        jobTitle: "Engineering Team Lead",
        bio: "Owns sprint planning, code reviews, and release delivery.",
        avatarColor: "#6366F1",
      },
    }),
    prisma.user.upsert({
      where: { email: "rohan@taskly.dev" },
      update: {},
      create: {
        email: "rohan@taskly.dev",
        name: "Rohan Verma",
        passwordHash,
        jobTitle: "Platform Admin & DevOps",
        bio: "Integrations, webhooks, observability, and cloud reliability.",
        avatarColor: "#0EA5E9",
      },
    }),
    prisma.user.upsert({
      where: { email: "maya@taskly.dev" },
      update: {},
      create: {
        email: "maya@taskly.dev",
        name: "Maya Nair",
        passwordHash,
        jobTitle: "Senior Product Designer",
        bio: "Crafting clean design systems, flows, and interactive prototypes.",
        avatarColor: "#F59E0B",
      },
    }),
    prisma.user.upsert({
      where: { email: "sam@taskly.dev" },
      update: {},
      create: {
        email: "sam@taskly.dev",
        name: "Sam Patel",
        passwordHash,
        jobTitle: "Product Stakeholder",
        bio: "Reviews roadmap milestones and analytics snapshots.",
        avatarColor: "#10B981",
      },
    }),
  ]);

  // ---- Personal Workspace for Nikhil ----
  const personalWs = await prisma.workspace.create({
    data: {
      name: "Nikhil's Personal Space",
      slug: "nikhil-personal",
      description: "Private tasks, study goals, and daily planning.",
      type: "PERSONAL",
      members: {
        create: { userId: nikhil.id, role: "OWNER" },
      },
    },
  });

  const personalProject = await prisma.project.create({
    data: {
      workspaceId: personalWs.id,
      leadId: nikhil.id,
      name: "Daily Focus",
      key: "PER",
      description: "Personal priorities, learning roadmap, and routines.",
      color: "#1D63ED",
      status: "ACTIVE",
      taskSeq: 3,
      sections: {
        create: [
          { name: "To Do", position: 0 },
          { name: "In Progress", position: 1 },
          { name: "Done", position: 2 },
        ],
      },
    },
    include: { sections: true },
  });

  await prisma.task.createMany({
    data: [
      {
        workspaceId: personalWs.id,
        projectId: personalProject.id,
        sectionId: personalProject.sections[1].id,
        code: "PER-1",
        title: "Review Taskly v2 system architecture notes",
        description: "Verify JWT refresh-token rotation and RBAC middleware edge cases.",
        status: "IN_PROGRESS",
        priority: "HIGH",
        assigneeId: nikhil.id,
        assignedById: nikhil.id,
        dueDate: now,
        dueTime: "18:00",
        tags: ["architecture", "learning"],
      },
      {
        workspaceId: personalWs.id,
        projectId: personalProject.id,
        sectionId: personalProject.sections[0].id,
        code: "PER-2",
        title: "Outline Q1 portfolio demo video",
        status: "TODO",
        priority: "MEDIUM",
        assigneeId: nikhil.id,
        assignedById: nikhil.id,
        dueDate: addDays(now, 2, 16),
        tags: ["content"],
      },
      {
        workspaceId: personalWs.id,
        projectId: personalProject.id,
        sectionId: personalProject.sections[2].id,
        code: "PER-3",
        title: "Archive legacy Firebase prototype",
        status: "DONE",
        priority: "LOW",
        assigneeId: nikhil.id,
        assignedById: nikhil.id,
        completedAt: addDays(now, -1, 14),
        tags: ["cleanup"],
      },
    ],
  });

  await prisma.channel.create({
    data: {
      workspaceId: personalWs.id,
      name: "scratchpad",
      description: "Quick personal notes and saved links.",
      type: "PUBLIC",
      members: { create: { userId: nikhil.id } },
      messages: {
        create: {
          authorId: nikhil.id,
          body: "Welcome to your personal space! Switch to Taskly Studio in the top-left to collaborate with your team.",
          isSystem: true,
        },
      },
    },
  });

  // ---- Main Team Workspace ----
  const ws = await prisma.workspace.create({
    data: {
      name: "Taskly Studio",
      slug: "taskly-studio",
      description: "Unified product, design, and engineering workspace for shipping Taskly v2.",
      type: "TEAM",
      members: {
        create: [
          { userId: nikhil.id, role: "OWNER" },
          { userId: ananya.id, role: "TEAM_LEAD" },
          { userId: rohan.id, role: "ADMIN" },
          { userId: maya.id, role: "MEMBER" },
          { userId: sam.id, role: "VIEWER" },
        ],
      },
    },
  });

  // ---- Teams ----
  const [coreEng, designTeam] = await Promise.all([
    prisma.team.create({
      data: {
        workspaceId: ws.id,
        name: "Core Engineering",
        description: "Backend APIs, real-time sockets, and React frontend delivery.",
        color: "#1D63ED",
        leadId: ananya.id,
        members: {
          create: [
            { userId: nikhil.id },
            { userId: ananya.id },
            { userId: rohan.id },
          ],
        },
      },
    }),
    prisma.team.create({
      data: {
        workspaceId: ws.id,
        name: "Product & Design",
        description: "Design system, user research, and release readiness.",
        color: "#F59E0B",
        leadId: maya.id,
        members: {
          create: [
            { userId: nikhil.id },
            { userId: maya.id },
            { userId: sam.id },
          ],
        },
      },
    }),
  ]);

  // ---- Folders ----
  const [productFolder, opsFolder] = await Promise.all([
    prisma.folder.create({
      data: { workspaceId: ws.id, name: "Product Delivery", color: "#1D63ED" },
    }),
    prisma.folder.create({
      data: { workspaceId: ws.id, name: "Platform & Growth", color: "#6366F1" },
    }),
  ]);

  // ---- Projects ----
  const designProj = await prisma.project.create({
    data: {
      workspaceId: ws.id,
      folderId: productFolder.id,
      teamId: designTeam.id,
      leadId: maya.id,
      name: "Create Design System",
      key: "DS",
      description: "Tokenized shadcn/ui components, cobalt palette, typography, and accessible patterns across every workspace screen.",
      color: "#1D63ED",
      status: "ACTIVE",
      startDate: addDays(now, -14),
      dueDate: addDays(now, 10),
      taskSeq: 5,
      sections: {
        create: [
          { name: "Backlog", position: 0 },
          { name: "To Do", position: 1 },
          { name: "In Progress", position: 2 },
          { name: "In Review", position: 3 },
          { name: "Done", position: 4 },
        ],
      },
    },
    include: { sections: true },
  });

  const apiProj = await prisma.project.create({
    data: {
      workspaceId: ws.id,
      folderId: productFolder.id,
      teamId: coreEng.id,
      leadId: ananya.id,
      name: "Core Platform API",
      key: "API",
      description: "JWT authentication with refresh rotation, RBAC enforcement, WebSockets, and PostgreSQL schema.",
      color: "#6366F1",
      status: "ACTIVE",
      startDate: addDays(now, -12),
      dueDate: addDays(now, 14),
      taskSeq: 5,
      sections: {
        create: [
          { name: "Backlog", position: 0 },
          { name: "To Do", position: 1 },
          { name: "In Progress", position: 2 },
          { name: "In Review", position: 3 },
          { name: "Done", position: 4 },
        ],
      },
    },
    include: { sections: true },
  });

  const webProj = await prisma.project.create({
    data: {
      workspaceId: ws.id,
      folderId: opsFolder.id,
      teamId: coreEng.id,
      leadId: rohan.id,
      name: "Integrations & Webhooks",
      key: "INT",
      description: "GitHub, Slack, Google Calendar connectors, HMAC-signed outbound webhooks, and API key management.",
      color: "#0EA5E9",
      status: "ACTIVE",
      startDate: addDays(now, -7),
      dueDate: addDays(now, 21),
      taskSeq: 3,
      sections: {
        create: [
          { name: "Backlog", position: 0 },
          { name: "To Do", position: 1 },
          { name: "In Progress", position: 2 },
          { name: "In Review", position: 3 },
          { name: "Done", position: 4 },
        ],
      },
    },
    include: { sections: true },
  });

  const dsSec = Object.fromEntries(designProj.sections.map((s) => [s.name, s.id]));
  const apiSec = Object.fromEntries(apiProj.sections.map((s) => [s.name, s.id]));
  const intSec = Object.fromEntries(webProj.sections.map((s) => [s.name, s.id]));

  // ---- Tasks ----
  const t1 = await prisma.task.create({
    data: {
      workspaceId: ws.id,
      projectId: designProj.id,
      sectionId: dsSec["In Progress"],
      code: "DS-1",
      title: "Create new workspace dashboard layout",
      description: "Build the responsive cobalt-accented dashboard matching the Taskly visual theme with task progress bar chart, project ring, and today's focus list.",
      status: "IN_PROGRESS",
      priority: "HIGH",
      assigneeId: maya.id,
      assignedById: ananya.id,
      reviewerId: ananya.id,
      dueDate: now,
      dueTime: "17:00",
      estimateHours: 6,
      tags: ["design-system", "ui"],
      subtasks: {
        create: [
          { title: "Define light & dark CSS tokens", isCompleted: true, position: 0 },
          { title: "Build TaskProgress & ProjectStat widgets", isCompleted: true, position: 1 },
          { title: "Polish mobile sidebar drawer", isCompleted: false, position: 2 },
        ],
      },
      comments: {
        create: [
          { authorId: ananya.id, body: "Please keep card radii at 16px so it aligns with the split-pane inbox design." },
          { authorId: maya.id, body: "Updated tokens and verified contrast ratios across status badges!" },
        ],
      },
    },
  });

  const t2 = await prisma.task.create({
    data: {
      workspaceId: ws.id,
      projectId: designProj.id,
      sectionId: dsSec["In Review"],
      code: "DS-2",
      title: "Split-pane Inbox & notification cards",
      description: "Design review, overdue, mention, and meeting notification pills with inline reply and quick approve actions.",
      status: "IN_REVIEW",
      priority: "HIGH",
      assigneeId: maya.id,
      assignedById: ananya.id,
      reviewerId: ananya.id,
      reviewNote: "Ready for TL review — check overdue pill contrast on hover.",
      dueDate: now,
      dueTime: "19:00",
      estimateHours: 5,
      tags: ["inbox", "ui"],
    },
  });

  const t3 = await prisma.task.create({
    data: {
      workspaceId: ws.id,
      projectId: designProj.id,
      sectionId: dsSec["Done"],
      code: "DS-3",
      title: "Color-style & typography specification",
      description: "Standardize cobalt #1D63ED brand scale, semantic status badges, and Inter typography scale.",
      status: "DONE",
      priority: "MEDIUM",
      assigneeId: maya.id,
      assignedById: nikhil.id,
      reviewerId: nikhil.id,
      completedAt: addDays(now, -2, 16),
      dueDate: addDays(now, -2, 18),
      estimateHours: 3,
      tags: ["tokens"],
    },
  });

  const t4 = await prisma.task.create({
    data: {
      workspaceId: ws.id,
      projectId: designProj.id,
      sectionId: dsSec["Done"],
      code: "DS-4",
      title: "Core shadcn/ui component library with react-icons",
      description: "Replace icon dependency with react-icons everywhere inside Radix-backed primitives.",
      status: "DONE",
      priority: "HIGH",
      assigneeId: nikhil.id,
      assignedById: ananya.id,
      completedAt: addDays(now, -3, 12),
      dueDate: addDays(now, -3, 18),
      estimateHours: 8,
      tags: ["shadcn", "frontend"],
    },
  });

  const t5 = await prisma.task.create({
    data: {
      workspaceId: ws.id,
      projectId: designProj.id,
      sectionId: dsSec["To Do"],
      code: "DS-5",
      title: "Build interactive Kanban drag-and-drop board",
      status: "TODO",
      priority: "MEDIUM",
      assigneeId: nikhil.id,
      assignedById: ananya.id,
      dueDate: addDays(now, 3, 15),
      estimateHours: 6,
      tags: ["kanban", "dnd"],
    },
  });

  const t6 = await prisma.task.create({
    data: {
      workspaceId: ws.id,
      projectId: apiProj.id,
      sectionId: apiSec["Done"],
      code: "API-1",
      title: "Implement JWT auth with rotating refresh tokens",
      description: "Access token (15m) + HttpOnly refresh cookie hashed in Postgres with reuse detection across token families.",
      status: "DONE",
      priority: "URGENT",
      assigneeId: ananya.id,
      assignedById: nikhil.id,
      completedAt: addDays(now, -1, 17),
      dueDate: addDays(now, -1, 18),
      estimateHours: 10,
      tags: ["security", "auth"],
    },
  });

  const t7 = await prisma.task.create({
    data: {
      workspaceId: ws.id,
      projectId: apiProj.id,
      sectionId: apiSec["In Progress"],
      code: "API-2",
      title: "Enforce workspace RBAC & TL assignment guard",
      description: "Only OWNER/ADMIN/TEAM_LEAD may assign tasks to others or approve IN_REVIEW tasks.",
      status: "IN_PROGRESS",
      priority: "HIGH",
      assigneeId: ananya.id,
      assignedById: nikhil.id,
      reviewerId: nikhil.id,
      dueDate: now,
      dueTime: "16:30",
      estimateHours: 6,
      tags: ["rbac", "backend"],
    },
  });

  const t8 = await prisma.task.create({
    data: {
      workspaceId: ws.id,
      projectId: apiProj.id,
      sectionId: apiSec["In Review"],
      code: "API-3",
      title: "WebRTC signaling & meeting action-item conversion",
      description: "Real-time Socket.IO room signaling plus 1-click conversion from meeting action item to tracked task.",
      status: "IN_REVIEW",
      priority: "HIGH",
      assigneeId: rohan.id,
      assignedById: ananya.id,
      reviewerId: ananya.id,
      reviewNote: "Offer/answer/ICE relay tested locally across two browser tabs.",
      dueDate: addDays(now, 1, 14),
      estimateHours: 8,
      tags: ["webrtc", "realtime"],
    },
  });

  await prisma.task.create({
    data: {
      workspaceId: ws.id,
      projectId: apiProj.id,
      sectionId: apiSec["To Do"],
      code: "API-4",
      title: "Usability testing report — sprint retrospective",
      description: "Collect feedback from pilot student and startup teams on onboarding speed and TL workflows.",
      status: "TODO",
      priority: "URGENT",
      assigneeId: nikhil.id,
      assignedById: ananya.id,
      dueDate: addDays(now, -2, 12), // intentionally overdue for rich Inbox & Analytics demo!
      estimateHours: 4,
      tags: ["research", "overdue"],
    },
  });

  await prisma.task.create({
    data: {
      workspaceId: ws.id,
      projectId: apiProj.id,
      sectionId: apiSec["Done"],
      code: "API-5",
      title: "PostgreSQL schema & Prisma seed pipeline",
      status: "DONE",
      priority: "HIGH",
      assigneeId: rohan.id,
      assignedById: nikhil.id,
      completedAt: addDays(now, -5, 11),
      dueDate: addDays(now, -4, 18),
      estimateHours: 5,
      tags: ["database", "prisma"],
    },
  });

  await prisma.task.create({
    data: {
      workspaceId: ws.id,
      projectId: webProj.id,
      sectionId: intSec["In Progress"],
      code: "INT-1",
      title: "HMAC-SHA256 outbound webhook dispatcher",
      description: "Dispatch signed JSON payloads on task/meeting/update events with delivery log persistence.",
      status: "IN_PROGRESS",
      priority: "HIGH",
      assigneeId: rohan.id,
      assignedById: nikhil.id,
      reviewerId: ananya.id,
      dueDate: addDays(now, 2, 17),
      estimateHours: 7,
      tags: ["webhooks", "integrations"],
    },
  });

  await prisma.task.create({
    data: {
      workspaceId: ws.id,
      projectId: webProj.id,
      sectionId: intSec["Done"],
      code: "INT-2",
      title: "Workspace API key hashing & prefix scheme",
      status: "DONE",
      priority: "MEDIUM",
      assigneeId: rohan.id,
      assignedById: nikhil.id,
      completedAt: addDays(now, -3, 19),
      dueDate: addDays(now, -2, 12),
      estimateHours: 3,
      tags: ["security"],
    },
  });

  await prisma.task.create({
    data: {
      workspaceId: ws.id,
      projectId: webProj.id,
      sectionId: intSec["Backlog"],
      code: "INT-3",
      title: "GitHub PR auto-transition task status hook",
      description: "Listen to inbound PR merge events and move linked tasks straight to IN_REVIEW or DONE.",
      status: "BACKLOG",
      priority: "MEDIUM",
      assigneeId: nikhil.id,
      assignedById: ananya.id,
      dueDate: addDays(now, 7, 18),
      estimateHours: 6,
      tags: ["github", "automation"],
    },
  });

  // ---- Activity Logs ----
  await prisma.activityLog.createMany({
    data: [
      {
        workspaceId: ws.id,
        taskId: t1.id,
        actorId: ananya.id,
        action: "task.assigned",
        summary: "Ananya Rao assigned DS-1 to Maya Nair",
      },
      {
        workspaceId: ws.id,
        taskId: t2.id,
        actorId: maya.id,
        action: "task.review_requested",
        summary: "Maya Nair submitted DS-2 for Team Lead review",
      },
      {
        workspaceId: ws.id,
        taskId: t6.id,
        actorId: ananya.id,
        action: "task.status_changed",
        summary: "Ananya Rao marked API-1 as Done",
      },
      {
        workspaceId: ws.id,
        taskId: t8.id,
        actorId: rohan.id,
        action: "task.review_requested",
        summary: "Rohan Verma submitted API-3 for review",
      },
    ],
  });

  // ---- Daily Standup Updates ----
  await prisma.dailyUpdate.createMany({
    data: [
      {
        workspaceId: ws.id,
        authorId: ananya.id,
        date: isoDate(now),
        yesterday: "Finished JWT refresh token family reuse detection and merged API-1.",
        today: "Reviewing Maya's DS-2 inbox spec and wrapping RBAC enforcement middleware (API-2).",
        blockers: "None right now — need Sam's sign-off on Viewer analytics view.",
        mood: "GREAT",
        linkedTaskIds: [t6.id, t7.id],
      },
      {
        workspaceId: ws.id,
        authorId: maya.id,
        date: isoDate(now),
        yesterday: "Shipped color/type tokens (DS-3) and drafted split-pane inbox cards.",
        today: "Finalizing dashboard responsiveness (DS-1) and polishing badge contrast.",
        blockers: "",
        mood: "GOOD",
        linkedTaskIds: [t1.id, t2.id],
      },
      {
        workspaceId: ws.id,
        authorId: rohan.id,
        date: isoDate(now),
        yesterday: "Completed API key hashing (INT-2) and tested WebRTC signaling relay.",
        today: "Finishing HMAC outbound webhook retry logger (INT-1).",
        blockers: "Waiting on staging GitHub webhook secret for end-to-end test.",
        mood: "OKAY",
        linkedTaskIds: [t8.id],
      },
    ],
  });

  // ---- Channels & Chat Messages ----
  const [generalCh, designCh, engCh] = await Promise.all([
    prisma.channel.create({
      data: {
        workspaceId: ws.id,
        name: "general",
        description: "Company-wide announcements, sprint wins, and cross-team updates.",
        type: "PUBLIC",
        members: {
          create: [nikhil, ananya, rohan, maya, sam].map((u) => ({ userId: u.id })),
        },
      },
    }),
    prisma.channel.create({
      data: {
        workspaceId: ws.id,
        projectId: designProj.id,
        teamId: designTeam.id,
        name: "design-system",
        description: "UI tokens, shadcn/ui reviews, and layout discussions.",
        type: "PROJECT",
        members: {
          create: [nikhil, ananya, maya, sam].map((u) => ({ userId: u.id })),
        },
      },
    }),
    prisma.channel.create({
      data: {
        workspaceId: ws.id,
        projectId: apiProj.id,
        teamId: coreEng.id,
        name: "core-api",
        description: "Backend architecture, Prisma migrations, and JWT security.",
        type: "PROJECT",
        members: {
          create: [nikhil, ananya, rohan].map((u) => ({ userId: u.id })),
        },
      },
    }),
  ]);

  await prisma.message.createMany({
    data: [
      {
        channelId: generalCh.id,
        authorId: nikhil.id,
        body: "Welcome to Taskly v2! Firebase is officially retired — we are live on React + shadcn/ui + Node.js + PostgreSQL + JWT.",
        reactions: { "🚀": [ananya.id, rohan.id, maya.id] },
        createdAt: addDays(now, -1, 10, 15),
      },
      {
        channelId: generalCh.id,
        authorId: ananya.id,
        body: "Daily standups are due before 11:00 AM. Drop your update in Updates so blockers surface early for sprint triage!",
        reactions: { "👍": [nikhil.id, maya.id] },
        createdAt: addDays(now, 0, 9, 30),
      },
      {
        channelId: designCh.id,
        authorId: maya.id,
        linkedTaskId: t2.id,
        body: "Split-pane Inbox mock is ready for review — all icons strictly use react-icons inside shadcn/ui primitives.",
        createdAt: addDays(now, 0, 10, 45),
      },
      {
        channelId: engCh.id,
        authorId: rohan.id,
        linkedTaskId: t8.id,
        body: "WebRTC SDP/ICE relay is working cleanly over Socket.IO. Ready to verify meeting action-item to task conversion in the afternoon sync!",
        createdAt: addDays(now, 0, 11, 20),
      },
    ],
  });

  // ---- Meetings & Action Items ----
  const syncMeeting = await prisma.meeting.create({
    data: {
      workspaceId: ws.id,
      roomCode: "taskly-daily-sync",
      projectId: apiProj.id,
      teamId: coreEng.id,
      channelId: generalCh.id,
      organizerId: ananya.id,
      title: "Sprint Standup & Architecture Sync",
      description: "Daily alignment across design, backend RBAC, and integration milestones.",
      agenda: "1. Review IN_REVIEW tasks (DS-2, API-3)\n2. Unblock staging GitHub webhook secret\n3. Finalize Friday demo script",
      notes: "Team agreed to enforce TL review before closing high-priority tasks.",
      status: "SCHEDULED",
      startTime: addDays(now, 0, 15, 0),
      endTime: addDays(now, 0, 15, 45),
      participants: {
        create: [nikhil, ananya, rohan, maya].map((u) => ({ userId: u.id, rsvp: "ACCEPTED" })),
      },
      actionItems: {
        create: [
          {
            title: "Configure staging GitHub webhook signing secret",
            assigneeId: rohan.id,
            dueDate: addDays(now, 1, 12),
          },
          {
            title: "Approve DS-2 split-pane Inbox after contrast check",
            assigneeId: ananya.id,
            dueDate: addDays(now, 0, 19),
            taskId: t2.id,
          },
        ],
      },
    },
  });

  await prisma.meeting.create({
    data: {
      workspaceId: ws.id,
      roomCode: "taskly-design-crit",
      projectId: designProj.id,
      teamId: designTeam.id,
      channelId: designCh.id,
      organizerId: maya.id,
      title: "Design System Critique",
      description: "Walk through analytics charts, calendar badges, and dark-mode contrast.",
      agenda: "1. Dashboard progress chart\n2. Meeting room controls\n3. Responsive tablet breakpoints",
      status: "SCHEDULED",
      startTime: addDays(now, 1, 11, 0),
      endTime: addDays(now, 1, 12, 0),
      participants: {
        create: [nikhil, maya, sam].map((u) => ({ userId: u.id, rsvp: "ACCEPTED" })),
      },
    },
  });

  // ---- Inbox Items (mirroring inbox.png rich pills!) ----
  await prisma.inboxItem.createMany({
    data: [
      {
        workspaceId: ws.id,
        recipientId: nikhil.id,
        actorId: maya.id,
        type: "REVIEW",
        title: "DS-2 ready for Team Lead review",
        subtitle: "Create Design System",
        body: "Maya submitted Split-pane Inbox & notification cards for review: check overdue pill contrast on hover.",
        taskId: t2.id,
        createdAt: addDays(now, 0, 11, 5),
      },
      {
        workspaceId: ws.id,
        recipientId: nikhil.id,
        actorId: ananya.id,
        type: "ASSIGNMENT",
        title: "Ananya assigned DS-5 to you",
        subtitle: "Create Design System",
        body: "Build interactive Kanban drag-and-drop board with smooth column transitions.",
        taskId: t5.id,
        createdAt: addDays(now, 0, 10, 10),
      },
      {
        workspaceId: ws.id,
        recipientId: nikhil.id,
        actorId: rohan.id,
        type: "COMMENT",
        title: "Rohan commented on API-3",
        subtitle: "Core Platform API",
        body: "WebRTC signaling relay tested across two browser tabs with instant action-item conversion.",
        taskId: t8.id,
        createdAt: addDays(now, 0, 9, 50),
      },
      {
        workspaceId: ws.id,
        recipientId: nikhil.id,
        actorId: ananya.id,
        type: "OVERDUE",
        title: "API-4 is overdue",
        subtitle: "Core Platform API",
        body: "Usability testing report — sprint retrospective passed its scheduled due date.",
        isRead: false,
        createdAt: addDays(now, -1, 18, 0),
      },
      {
        workspaceId: ws.id,
        recipientId: nikhil.id,
        actorId: ananya.id,
        type: "MEETING",
        title: "Sprint Standup & Architecture Sync today at 3:00 PM",
        subtitle: "Core Engineering",
        body: "Agenda ready with 2 action items. Join directly from the Meetings tab.",
        meetingId: syncMeeting.id,
        isRead: true,
        createdAt: addDays(now, 0, 8, 30),
      },
      {
        workspaceId: ws.id,
        recipientId: ananya.id,
        actorId: maya.id,
        type: "REVIEW",
        title: "DS-2 ready for review",
        subtitle: "Create Design System",
        body: "Maya requested your approval on DS-2.",
        taskId: t2.id,
        createdAt: addDays(now, 0, 11, 5),
      },
      {
        workspaceId: ws.id,
        recipientId: ananya.id,
        actorId: rohan.id,
        type: "REVIEW",
        title: "API-3 ready for review",
        subtitle: "Core Platform API",
        body: "Rohan submitted WebRTC signaling & meeting action-item conversion.",
        taskId: t8.id,
        createdAt: addDays(now, 0, 10, 40),
      },
    ],
  });

  // ---- Integrations, Webhook & API Key ----
  await prisma.integration.createMany({
    data: [
      {
        workspaceId: ws.id,
        provider: "GITHUB",
        enabled: true,
        webhookToken: crypto.randomBytes(16).toString("hex"),
        config: { repo: "NIKHILGONUGUNTA-STACK/Taskly", autoMoveOnPrMerge: true },
        lastSyncAt: addDays(now, 0, 9, 0),
      },
      {
        workspaceId: ws.id,
        provider: "SLACK",
        enabled: true,
        webhookToken: crypto.randomBytes(16).toString("hex"),
        config: { channel: "#taskly-updates", notifyAssignments: true },
        lastSyncAt: addDays(now, 0, 10, 15),
      },
      {
        workspaceId: ws.id,
        provider: "GOOGLE_CALENDAR",
        enabled: false,
        config: { syncMeetings: true, syncDueDates: false },
      },
      {
        workspaceId: ws.id,
        provider: "JIRA",
        enabled: false,
        config: {},
      },
      {
        workspaceId: ws.id,
        provider: "LINEAR",
        enabled: false,
        config: {},
      },
      {
        workspaceId: ws.id,
        provider: "MS_TEAMS",
        enabled: false,
        config: {},
      },
    ],
  });

  await prisma.webhookEndpoint.create({
    data: {
      workspaceId: ws.id,
      name: "Engineering Release Hook",
      url: "https://example.com/webhooks/taskly",
      secret: crypto.randomBytes(24).toString("hex"),
      events: ["task.assigned", "task.review_requested", "task.approved", "meeting.scheduled"],
      active: false,
      deliveries: {
        create: {
          event: "webhook.ping",
          payload: { ok: true, workspace: "Taskly Studio" },
          statusCode: 200,
          success: true,
          durationMs: 118,
          responseMsg: "Seeded sample delivery",
        },
      },
    },
  });

  // Unused vars guard check for clarity
  void t3;
  void t4;

  console.log("Seed complete!");
  console.log("Demo login: nikhil@taskly.dev / ananya@taskly.dev / rohan@taskly.dev / maya@taskly.dev / sam@taskly.dev");
  console.log("Password for all demo accounts: Taskly@123");
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
