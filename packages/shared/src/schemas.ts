import { z } from "zod";
import {
  CHANNEL_KINDS,
  CHANNEL_NOTIFY_LEVELS,
  CHANNEL_TYPES,
  HISTORY_MODES,
  INTEGRATION_PROVIDERS,
  MEETING_STATUSES,
  PROJECT_STATUSES,
  TASK_PRIORITIES,
  TASK_STATUSES,
  UPDATE_MOODS,
  WEBHOOK_EVENTS,
  WORKSPACE_ROLES,
  WORKSPACE_TYPES,
} from "./enums.js";

// ---------- Auth ----------
export const registerSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
  email: z.string().trim().email("Enter a valid email").toLowerCase(),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128),
  jobTitle: z.string().trim().max(80).optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email").toLowerCase(),
  password: z.string().min(1, "Password is required"),
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_]{3,24}$/, "Username must be 3–24 lowercase letters, numbers, or underscores")
    .or(z.literal(""))
    .nullable()
    .optional(),
  jobTitle: z.string().trim().max(80).nullable().optional(),
  bio: z.string().trim().max(400).nullable().optional(),
  githubUsername: z
    .string()
    .trim()
    .max(39)
    .regex(/^[a-zA-Z0-9-]*$/, "GitHub username can only contain letters, numbers, and hyphens")
    .nullable()
    .optional(),
  invitePrivacy: z.enum(["OPEN", "LINK_ONLY", "PAUSED"]).optional(),
  avatarColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  timezone: z.string().trim().max(64).optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(128),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email("Enter a valid email").toLowerCase(),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(16, "Invalid reset token"),
  newPassword: z.string().min(8, "Password must be at least 8 characters").max(128),
});

export const verifyEmailSchema = z.object({
  token: z.string().min(16, "Invalid verification token"),
});

// ---------- Workspace / Members / Teams ----------
export const createWorkspaceSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).optional(),
  type: z.enum(WORKSPACE_TYPES).default("TEAM"),
});

export const updateWorkspaceSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(300).nullable().optional(),
});

export const createInviteSchema = z.object({
  email: z.string().trim().email().toLowerCase().optional(),
  recipientUsername: z
    .string()
    .trim()
    .toLowerCase()
    .transform((v) => v.replace(/^@/, ""))
    .refine(
      (v) => v === "" || /^[a-z0-9_]{3,24}$/.test(v),
      "Enter a valid @username (3–24 letters, numbers, underscores)"
    )
    .optional(),
  role: z.enum(WORKSPACE_ROLES).refine((r) => r !== "OWNER", {
    message: "Cannot invite as OWNER",
  }),
  expiresInDays: z.number().int().min(1).max(30).default(7),
});

export const updateMemberRoleSchema = z.object({
  role: z.enum(WORKSPACE_ROLES),
});

export const createTeamSchema = z.object({
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(250).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#2563EB"),
  leadId: z.string().cuid().nullable().optional(),
});

export const addTeamMemberSchema = z.object({
  userId: z.string().cuid(),
});

// ---------- Folders & Projects ----------
export const createFolderSchema = z.object({
  name: z.string().trim().min(1).max(80),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#2563EB"),
  parentId: z.string().cuid().nullable().optional(),
});

export const updateFolderSchema = createFolderSchema.partial();

export const createProjectSchema = z.object({
  name: z.string().trim().min(2).max(100),
  key: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,6}$/, "Key must be 2–6 uppercase letters/digits"),
  description: z.string().trim().max(240, "Description must be 240 characters or fewer").optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#2563EB"),
  status: z.enum(PROJECT_STATUSES).default("ACTIVE"),
  isPinned: z.boolean().optional(),
  isPrivate: z.boolean().optional(),
  githubRepo: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/, "Use owner/repo format (e.g. acme/web)")
    .or(z.literal(""))
    .nullable()
    .optional(),
  githubAutoComplete: z.boolean().optional(),
  githubPostToChannel: z.boolean().optional(),
  folderId: z.string().cuid().nullable().optional(),
  teamId: z.string().cuid().nullable().optional(),
  leadId: z.string().cuid().nullable().optional(),
  startDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).nullable().optional(),
  dueDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).nullable().optional(),
});

export const updateProjectSchema = createProjectSchema.partial();

export const createSectionSchema = z.object({
  name: z.string().trim().min(1).max(60),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  position: z.number().int().min(0).optional(),
});

// ---------- Tasks ----------
export const createTaskSchema = z.object({
  projectId: z.string().cuid(),
  sectionId: z.string().cuid().nullable().optional(),
  milestoneId: z.string().cuid().nullable().optional(),
  title: z.string().trim().min(1, "Task title is required").max(180),
  description: z.string().trim().max(5000).optional(),
  status: z.enum(TASK_STATUSES).default("TODO"),
  priority: z.enum(TASK_PRIORITIES).default("MEDIUM"),
  assigneeId: z.string().cuid().nullable().optional(),
  reviewerId: z.string().cuid().nullable().optional(),
  startDate: z.string().nullable().optional(),
  dueDate: z.string().nullable().optional(),
  dueTime: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
  estimateHours: z.number().min(0).max(1000).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(24)).max(10).default([]),
});

export const updateTaskSchema = z.object({
  projectId: z.string().cuid().optional(),
  title: z.string().trim().min(1).max(180).optional(),
  description: z.string().trim().max(5000).nullable().optional(),
  status: z.enum(TASK_STATUSES).optional(),
  priority: z.enum(TASK_PRIORITIES).optional(),
  sectionId: z.string().cuid().nullable().optional(),
  milestoneId: z.string().cuid().nullable().optional(),
  assigneeId: z.string().cuid().nullable().optional(),
  reviewerId: z.string().cuid().nullable().optional(),
  startDate: z.string().nullable().optional(),
  dueDate: z.string().nullable().optional(),
  dueTime: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
  estimateHours: z.number().min(0).max(1000).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(24)).max(10).optional(),
  position: z.number().int().min(0).optional(),
});

export const createTaskLinkSchema = z.object({
  url: z
    .string()
    .trim()
    .url("Enter a valid URL")
    .refine(
      (u) => u.startsWith("https://") || u.startsWith("http://"),
      "Only http:// or https:// links are allowed"
    ),
  title: z.string().trim().max(120).optional(),
});

export const moveTaskSchema = z.object({
  status: z.enum(TASK_STATUSES).optional(),
  sectionId: z.string().cuid().nullable().optional(),
  position: z.number().int().min(0).default(0),
});

export const submitReviewSchema = z.object({
  note: z.string().trim().max(1000).optional(),
  reviewerId: z.string().cuid().nullable().optional(),
});

export const reviewTaskSchema = z.object({
  decision: z.enum(["APPROVE", "CHANGES_REQUESTED"]),
  comment: z.string().trim().max(1000).optional(),
});

export const createSubtaskSchema = z.object({
  title: z.string().trim().min(1).max(160),
});

export const updateSubtaskSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  isCompleted: z.boolean().optional(),
});

export const createCommentSchema = z.object({
  body: z.string().trim().min(1).max(4000),
});

// ---------- Daily Standup Updates ----------
export const createDailyUpdateSchema = z.object({
  yesterday: z.string().trim().max(2000).default(""),
  today: z.string().trim().min(1, "Share what you're focusing on today").max(2000),
  blockers: z.string().trim().max(2000).optional(),
  mood: z.enum(UPDATE_MOODS).default("GOOD"),
  linkedTaskIds: z.array(z.string().cuid()).max(10).default([]),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

// ---------- Chat ----------
export const createChannelCategorySchema = z.object({
  name: z.string().trim().min(1).max(40),
  sortOrder: z.number().int().min(0).max(1000).optional(),
});

export const updateChannelCategorySchema = z.object({
  name: z.string().trim().min(1).max(40).optional(),
  sortOrder: z.number().int().min(0).max(1000).optional(),
});

export const createChannelSchema = z.object({
  name: z.string().trim().min(1).max(60),
  description: z.string().trim().max(240).optional(),
  type: z.enum(CHANNEL_TYPES).default("PUBLIC"),
  kind: z.enum(CHANNEL_KINDS).default("TEXT"),
  categoryId: z.string().cuid().nullable().optional(),
  sortOrder: z.number().int().min(0).max(1000).optional(),
  isPrivate: z.boolean().optional(),
  projectId: z.string().cuid().nullable().optional(),
  teamId: z.string().cuid().nullable().optional(),
  memberIds: z.array(z.string().cuid()).optional(),
});

export const updateChannelSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  description: z.string().trim().max(240).nullable().optional(),
  kind: z.enum(CHANNEL_KINDS).optional(),
  categoryId: z.string().cuid().nullable().optional(),
  sortOrder: z.number().int().min(0).max(1000).optional(),
  isPrivate: z.boolean().optional(),
});

export const addChannelMemberSchema = z.object({
  userId: z.string().cuid(),
  historyMode: z.enum(HISTORY_MODES).default("NONE"),
  historyVisibleFrom: z.string().datetime().nullable().optional(),
});

export const channelPreferencesSchema = z.object({
  notifyLevel: z.enum(CHANNEL_NOTIFY_LEVELS),
});

export const addProjectMemberSchema = z.object({
  userId: z.string().cuid(),
  role: z.enum(["LEAD", "MEMBER", "VIEWER"]).default("MEMBER"),
  historyMode: z.enum(HISTORY_MODES).default("NONE"),
  historyVisibleFrom: z.string().datetime().nullable().optional(),
});

export const createDocSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(160),
  content: z.string().max(50000).default(""),
  isPinned: z.boolean().optional(),
});

export const updateDocSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  content: z.string().max(50000).optional(),
  isPinned: z.boolean().optional(),
});

export const createMilestoneSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(120),
  description: z.string().trim().max(400).optional(),
  dueDate: z.string().nullable().optional(),
});

export const updateMilestoneSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(400).nullable().optional(),
  dueDate: z.string().nullable().optional(),
  status: z.enum(["OPEN", "COMPLETED"]).optional(),
});

export const createDependencySchema = z.object({
  dependsOnTaskId: z.string().cuid(),
});

export const createMessageSchema = z.object({
  body: z.string().trim().min(1).max(12000),
  forumTitle: z.string().trim().min(1).max(140).nullable().optional(),
  parentId: z.string().cuid().nullable().optional(),
  linkedTaskId: z.string().cuid().nullable().optional(),
  isEncrypted: z.boolean().optional(),
  encryptionAlgo: z.string().trim().max(80).nullable().optional(),
  encryptionIv: z.string().trim().max(128).nullable().optional(),
  senderKeyVersion: z.number().int().min(1).nullable().optional(),
  recipientKeyVersion: z.number().int().min(1).nullable().optional(),
});

export const updateMessageSchema = z.object({
  body: z.string().trim().min(1).max(12000),
  isEncrypted: z.boolean().optional(),
  encryptionAlgo: z.string().trim().max(80).nullable().optional(),
  encryptionIv: z.string().trim().max(128).nullable().optional(),
  senderKeyVersion: z.number().int().min(1).nullable().optional(),
  recipientKeyVersion: z.number().int().min(1).nullable().optional(),
});

export const reactMessageSchema = z.object({
  emoji: z.string().trim().min(1).max(16),
});

export const convertMessageTaskSchema = z.object({
  projectId: z.string().cuid(),
  title: z.string().trim().min(1).max(180).optional(),
  priority: z.enum(TASK_PRIORITIES).default("MEDIUM"),
  assigneeId: z.string().cuid().nullable().optional(),
});

// ---------- Meetings ----------
export const createMeetingSchema = z.object({
  title: z.string().trim().min(2).max(140),
  description: z.string().trim().max(2000).optional(),
  agenda: z.string().trim().max(4000).optional(),
  startTime: z.string().datetime(),
  endTime: z.string().datetime(),
  projectId: z.string().cuid().nullable().optional(),
  teamId: z.string().cuid().nullable().optional(),
  channelId: z.string().cuid().nullable().optional(),
  participantIds: z.array(z.string().cuid()).default([]),
  meetingLink: z.string().trim().max(400).optional(),
  notifyEmail: z.boolean().optional(),
  reminderMinutes: z.number().int().min(0).max(10080).nullable().optional(),
});

export const updateMeetingSchema = z.object({
  title: z.string().trim().min(2).max(140).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  agenda: z.string().trim().max(4000).nullable().optional(),
  notes: z.string().trim().max(10000).nullable().optional(),
  status: z.enum(MEETING_STATUSES).optional(),
  startTime: z.string().datetime().optional(),
  endTime: z.string().datetime().optional(),
});

export const createActionItemSchema = z.object({
  title: z.string().trim().min(1).max(200),
  assigneeId: z.string().cuid().nullable().optional(),
  dueDate: z.string().nullable().optional(),
});

export const convertActionItemSchema = z.object({
  projectId: z.string().cuid(),
  priority: z.enum(TASK_PRIORITIES).default("MEDIUM"),
});

// ---------- Integrations / Webhooks / API Keys ----------
export const upsertIntegrationSchema = z.object({
  provider: z.enum(INTEGRATION_PROVIDERS),
  enabled: z.boolean().default(true),
  config: z.record(z.string(), z.unknown()).default({}),
});

export const createWebhookSchema = z.object({
  name: z.string().trim().min(2).max(80),
  url: z.string().url("Enter a valid https/http webhook URL"),
  events: z.array(z.enum(WEBHOOK_EVENTS)).min(1, "Select at least one event"),
  active: z.boolean().default(true),
});

export const createApiKeySchema = z.object({
  name: z.string().trim().min(2).max(80),
  expiresInDays: z.number().int().min(1).max(365).optional(),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type CreateMeetingInput = z.infer<typeof createMeetingSchema>;
export type CreateDailyUpdateInput = z.infer<typeof createDailyUpdateSchema>;
export type CreateWebhookInput = z.infer<typeof createWebhookSchema>;
