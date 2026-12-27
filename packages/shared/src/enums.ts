export const WORKSPACE_ROLES = [
  "OWNER",
  "ADMIN",
  "TEAM_LEAD",
  "MEMBER",
  "VIEWER",
] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

export const WORKSPACE_TYPES = ["PERSONAL", "TEAM"] as const;
export type WorkspaceType = (typeof WORKSPACE_TYPES)[number];

export const TASK_STATUSES = [
  "BACKLOG",
  "TODO",
  "IN_PROGRESS",
  "IN_REVIEW",
  "DONE",
  "BLOCKED",
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const PROJECT_STATUSES = [
  "PLANNING",
  "ACTIVE",
  "ON_HOLD",
  "COMPLETED",
  "ARCHIVED",
] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const CHANNEL_TYPES = ["PUBLIC", "PROJECT", "TEAM", "DM"] as const;
export type ChannelType = (typeof CHANNEL_TYPES)[number];

export const CHANNEL_KINDS = ["TEXT", "ANNOUNCEMENT", "FORUM", "VOICE"] as const;
export type ChannelKind = (typeof CHANNEL_KINDS)[number];

export const CHANNEL_NOTIFY_LEVELS = ["ALL", "MENTIONS", "MUTED"] as const;
export type ChannelNotifyLevel = (typeof CHANNEL_NOTIFY_LEVELS)[number];

export const HISTORY_MODES = ["NONE", "7D", "30D", "ALL", "CUSTOM"] as const;
export type HistoryMode = (typeof HISTORY_MODES)[number];

export const INBOX_TYPES = [
  "ASSIGNMENT",
  "REVIEW",
  "MENTION",
  "COMMENT",
  "OVERDUE",
  "MEETING",
  "SYSTEM",
  "UPDATE",
] as const;
export type InboxItemType = (typeof INBOX_TYPES)[number];

export const MEETING_STATUSES = [
  "SCHEDULED",
  "LIVE",
  "ENDED",
  "CANCELLED",
] as const;
export type MeetingStatus = (typeof MEETING_STATUSES)[number];

export const UPDATE_MOODS = [
  "GREAT",
  "GOOD",
  "OKAY",
  "BLOCKED",
] as const;
export type UpdateMood = (typeof UPDATE_MOODS)[number];

export const INTEGRATION_PROVIDERS = [
  "GITHUB",
  "SLACK",
  "GOOGLE_CALENDAR",
  "JIRA",
  "LINEAR",
  "MS_TEAMS",
  "CUSTOM_WEBHOOK",
] as const;
export type IntegrationProvider = (typeof INTEGRATION_PROVIDERS)[number];

export const WEBHOOK_EVENTS = [
  "task.created",
  "task.updated",
  "task.assigned",
  "task.status_changed",
  "task.review_requested",
  "task.approved",
  "task.deleted",
  "project.created",
  "update.posted",
  "meeting.scheduled",
  "message.created",
  "webhook.ping",
] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];
