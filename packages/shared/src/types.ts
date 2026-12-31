import type {
  ChannelKind,
  ChannelNotifyLevel,
  ChannelType,
  InboxItemType,
  IntegrationProvider,
  MeetingStatus,
  ProjectStatus,
  TaskPriority,
  TaskStatus,
  UpdateMood,
  WebhookEvent,
  WorkspaceRole,
  WorkspaceType,
} from "./enums.js";

export interface UserSummary {
  id: string;
  name: string;
  email: string;
  username?: string | null;
  jobTitle: string | null;
  bio?: string | null;
  githubUsername?: string | null;
  invitePrivacy?: "OPEN" | "LINK_ONLY" | "PAUSED";
  avatarUrl?: string | null;
  avatarColor: string;
  timezone?: string;
  emailVerifiedAt?: string | null;
  authProvider?: string;
}

export interface SessionDTO {
  familyId: string;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

export interface WorkspaceMembership {
  workspaceId: string;
  name: string;
  slug: string;
  description: string | null;
  type: WorkspaceType;
  role: WorkspaceRole;
  memberCount: number;
  projectCount: number;
}

export interface WorkspaceMemberDTO {
  id: string;
  userId: string;
  role: WorkspaceRole;
  joinedAt: string;
  user: UserSummary;
  assignedCount?: number;
  completedCount?: number;
  overdueCount?: number;
}

export interface TeamDTO {
  id: string;
  workspaceId: string;
  name: string;
  description: string | null;
  color: string;
  leadId: string | null;
  lead: UserSummary | null;
  members: UserSummary[];
  projectCount: number;
}

export interface FolderDTO {
  id: string;
  workspaceId: string;
  name: string;
  color: string;
  parentId: string | null;
  projectCount: number;
}

export interface SectionDTO {
  id: string;
  projectId: string;
  name: string;
  color: string | null;
  position: number;
}

export interface ProjectDTO {
  id: string;
  workspaceId: string;
  folderId: string | null;
  teamId: string | null;
  leadId: string | null;
  name: string;
  key: string;
  description: string | null;
  color: string;
  status: ProjectStatus;
  isPinned: boolean;
  isPrivate: boolean;
  githubRepo?: string | null;
  githubAutoComplete?: boolean;
  githubPostToChannel?: boolean;
  startDate: string | null;
  dueDate: string | null;
  progress: number;
  taskCount: number;
  completedCount: number;
  overdueCount: number;
  lead: UserSummary | null;
  team: { id: string; name: string; color: string } | null;
  folder: { id: string; name: string; color: string } | null;
  sections: SectionDTO[];
  linkedChannelId: string | null;
  memberCount?: number;
}

export interface ProjectMemberDTO {
  id: string;
  projectId: string;
  userId: string;
  role: "LEAD" | "MEMBER" | "VIEWER";
  user: UserSummary;
  createdAt: string;
}

export interface ProjectDocDTO {
  id: string;
  projectId: string;
  title: string;
  content: string;
  isPinned: boolean;
  author: UserSummary | null;
  createdAt: string;
  updatedAt: string;
}

export interface MilestoneDTO {
  id: string;
  projectId: string;
  title: string;
  description: string | null;
  dueDate: string | null;
  status: "OPEN" | "COMPLETED";
  taskCount: number;
  completedCount: number;
  progress: number;
  createdAt: string;
}

export interface TaskDependencyDTO {
  id: string;
  taskId: string;
  code: string;
  title: string;
  status: TaskStatus;
}

export interface SubtaskDTO {
  id: string;
  taskId: string;
  title: string;
  isCompleted: boolean;
  position: number;
}

export interface AttachmentDTO {
  id: string;
  taskId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedBy: UserSummary;
  createdAt: string;
}

export interface TaskLinkDTO {
  id: string;
  taskId: string;
  title: string;
  url: string;
  createdAt: string;
}

export interface CommentDTO {
  id: string;
  taskId: string;
  body: string;
  author: UserSummary;
  createdAt: string;
}

export interface ActivityLogDTO {
  id: string;
  action: string;
  summary: string;
  metadata: Record<string, unknown> | null;
  actor: UserSummary | null;
  createdAt: string;
}

export interface TaskDTO {
  id: string;
  code: string;
  workspaceId: string;
  projectId: string;
  sectionId: string | null;
  milestoneId?: string | null;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  position: number;
  startDate: string | null;
  dueDate: string | null;
  dueTime: string | null;
  estimateHours: number | null;
  tags: string[];
  reviewNote: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  project: { id: string; name: string; key: string; color: string };
  assignee: UserSummary | null;
  assignedBy: UserSummary | null;
  reviewer: UserSummary | null;
  subtaskCount: number;
  subtaskDoneCount: number;
  commentCount: number;
  attachmentCount: number;
  linkCount: number;
  blockedCount?: number;
}

export interface TaskDetailDTO extends TaskDTO {
  subtasks: SubtaskDTO[];
  comments: CommentDTO[];
  attachments: AttachmentDTO[];
  links: TaskLinkDTO[];
  blockedBy: TaskDependencyDTO[];
  blocking: TaskDependencyDTO[];
  activities: ActivityLogDTO[];
}

export interface DailyUpdateDTO {
  id: string;
  workspaceId: string;
  author: UserSummary;
  date: string;
  yesterday: string;
  today: string;
  blockers: string | null;
  mood: UpdateMood;
  linkedTaskIds: string[];
  linkedTasks: { id: string; code: string; title: string; status: TaskStatus }[];
  createdAt: string;
}

export interface InboxItemDTO {
  id: string;
  type: InboxItemType;
  title: string;
  subtitle: string | null;
  body: string | null;
  isRead: boolean;
  isArchived: boolean;
  taskId: string | null;
  meetingId: string | null;
  channelId: string | null;
  actor: UserSummary | null;
  createdAt: string;
}

export interface ChannelCategoryDTO {
  id: string;
  workspaceId: string;
  name: string;
  sortOrder: number;
}

export interface ChannelDTO {
  id: string;
  workspaceId: string;
  categoryId: string | null;
  name: string;
  description: string | null;
  type: ChannelType;
  kind: ChannelKind;
  sortOrder: number;
  isPrivate: boolean;
  isEncrypted?: boolean;
  keyEpoch?: number;
  projectId: string | null;
  teamId: string | null;
  messageCount: number;
  pinnedCount?: number;
  notifyLevel?: ChannelNotifyLevel;
  lastReadAt?: string | null;
  unreadCount?: number;
  lastMessageAt: string | null;
  lastMessagePreview: string | null;
}

export interface PublicP256Jwk {
  kty?: string;
  crv?: string;
  x?: string;
  y?: string;
  ext?: boolean;
}

export interface E2EEPublicKeyDTO {
  userId: string;
  keyVersion: number;
  algorithm: string;
  publicKeyJwk: PublicP256Jwk;
  fingerprint: string;
  hasBackup: boolean;
  backupUpdatedAt: string | null;
}

export interface E2EEBackupBundleDTO {
  keyVersion: number;
  publicKeyJwk: PublicP256Jwk;
  fingerprint: string;
  encryptedPrivateKey: string;
  backupSalt: string;
  backupIv: string;
  backupIterations: number;
  backupAlgorithm: string;
}

export interface ChannelKeyEnvelopeDTO {
  id: string;
  channelId: string;
  keyEpoch: number;
  recipientId: string;
  senderId: string;
  senderKeyVersion: number;
  algorithm: string;
  wrappedKey: string;
  wrapIv: string;
  senderPublicKeyJwk: PublicP256Jwk;
  createdAt: string;
}

export interface ChannelMemberKeyDTO {
  userId: string;
  name: string;
  keyVersion: number | null;
  publicKeyJwk: PublicP256Jwk | null;
  hasCurrentEnvelope: boolean;
}

export interface E2EEChannelStateDTO {
  channelId: string;
  isEncrypted: boolean;
  keyEpoch: number;
  myEnvelopes: ChannelKeyEnvelopeDTO[];
  members: ChannelMemberKeyDTO[];
}

export interface MessageDTO {
  id: string;
  channelId: string;
  forumTitle?: string | null;
  body: string;
  isEncrypted?: boolean;
  encryptionAlgo?: string | null;
  encryptionIv?: string | null;
  senderKeyVersion?: number | null;
  recipientKeyVersion?: number | null;
  parentId: string | null;
  linkedTaskId: string | null;
  linkedTask: { id: string; code: string; title: string; status: TaskStatus } | null;
  isSystem: boolean;
  isPinned?: boolean;
  pinnedAt?: string | null;
  pinnedById?: string | null;
  editedAt?: string | null;
  reactions: Record<string, string[]>;
  author: UserSummary;
  createdAt: string;
  replyCount: number;
}

export interface MeetingActionItemDTO {
  id: string;
  title: string;
  assigneeId: string | null;
  assignee: UserSummary | null;
  dueDate: string | null;
  taskId: string | null;
  taskCode: string | null;
  isDone: boolean;
}

export interface MeetingDTO {
  id: string;
  workspaceId: string;
  roomCode: string;
  title: string;
  description: string | null;
  agenda: string | null;
  notes: string | null;
  status: MeetingStatus;
  startTime: string;
  endTime: string;
  meetingLink: string | null;
  project: { id: string; name: string; key: string; color: string } | null;
  team: { id: string; name: string; color: string } | null;
  channelId: string | null;
  organizer: UserSummary;
  participants: { user: UserSummary; rsvp: string }[];
  actionItems: MeetingActionItemDTO[];
}

export interface CalendarEventDTO {
  id: string;
  kind: "TASK" | "MEETING" | "MILESTONE";
  title: string;
  start: string;
  end: string | null;
  color: string;
  status: string;
  priority?: TaskPriority;
  entityId: string;
  meta?: string;
  description?: string | null;
  roomCode?: string | null;
  meetingLink?: string | null;
  projectId?: string | null;
  assigneeId?: string | null;
  organizerId?: string | null;
  participantIds?: string[];
}

export interface DashboardAnalyticsDTO {
  totals: {
    tasks: number;
    completed: number;
    inProgress: number;
    inReview: number;
    overdue: number;
    projects: number;
    members: number;
    meetingsToday: number;
    updatesToday: number;
    unreadInbox: number;
  };
  completionRate: number;
  inProgressRate: number;
  weeklyDeltaPercent: number;
  weeklyProgress: { label: string; completed: number; total: number; percent: number }[];
  featuredProject: ProjectDTO | null;
  todaysTasks: TaskDTO[];
  summaryTasks: TaskDTO[];
  recentUpdates: DailyUpdateDTO[];
  upcomingMeetings: MeetingDTO[];
}

export interface DetailedAnalyticsDTO {
  statusBreakdown: { status: TaskStatus; count: number }[];
  priorityBreakdown: { priority: TaskPriority; count: number }[];
  workloadByMember: {
    user: UserSummary;
    assigned: number;
    completed: number;
    inReview: number;
    overdue: number;
  }[];
  projectHealth: {
    id: string;
    name: string;
    key: string;
    color: string;
    progress: number;
    total: number;
    completed: number;
    overdue: number;
    leadName: string | null;
  }[];
  standupRate7d: { date: string; count: number; totalMembers: number }[];
  onTimeRate: number;
}

export interface IntegrationDTO {
  id: string;
  provider: IntegrationProvider;
  enabled: boolean;
  status: "CONNECTED" | "AVAILABLE" | "ERROR";
  config: Record<string, unknown>;
  lastSyncAt: string | null;
  hasWebhookToken?: boolean;
}

export interface WebhookDTO {
  id: string;
  name: string;
  url: string;
  events: WebhookEvent[];
  active: boolean;
  secretPreview: string;
  createdAt: string;
  deliveries: {
    id: string;
    event: string;
    statusCode: number | null;
    success: boolean;
    durationMs: number | null;
    createdAt: string;
  }[];
}

export interface ApiKeyDTO {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
}

export interface SearchResultDTO {
  tasks: { id: string; code: string; title: string; status: TaskStatus; projectId: string; projectName: string }[];
  projects: { id: string; key: string; name: string; color: string; status: ProjectStatus }[];
  members: UserSummary[];
  meetings: { id: string; title: string; startTime: string; status: MeetingStatus }[];
  messages: { id: string; channelId: string; channelName: string; body: string; authorName: string }[];
}

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}
