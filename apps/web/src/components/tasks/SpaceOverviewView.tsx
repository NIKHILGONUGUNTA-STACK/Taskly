import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  Activity01Icon,
  ArrowRight01Icon,
  Calendar01Icon,
  CheckmarkCircle02Icon,
  File01Icon,
  GitBranchIcon,
  HashtagIcon,
  LockIcon,
  Megaphone01Icon,
  MessageMultiple01Icon,
  PinIcon,
  Target02Icon,
  UserGroupIcon,
  VolumeHighIcon,
} from "@hugeicons/core-free-icons";
import type {
  ChannelDTO,
  MilestoneDTO,
  ProjectDocDTO,
  ProjectDTO,
  ProjectMemberDTO,
  TaskDTO,
  UserSummary,
} from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { cn, timeAgo } from "@/lib/utils";
import { UserAvatar } from "@/components/shared";

interface ActivityEntry {
  id: string;
  action: string;
  summary: string;
  actor: UserSummary | null;
  task: { id: string; code: string; title: string } | null;
  createdAt: string;
}

type OverviewJumpView =
  | "board"
  | "milestones"
  | "docs"
  | "activity"
  | "teams"
  | "channels"
  | "plugins";

function HIcon({
  icon,
  size = 14,
  className,
}: {
  icon: IconSvgElement;
  size?: number;
  className?: string;
}) {
  return <HugeiconsIcon icon={icon} size={size} strokeWidth={1.65} className={className} />;
}

function fmtDate(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return format(d, "dd/MM/yyyy");
}

function channelIcon(ch: ChannelDTO): IconSvgElement {
  if (ch.isPrivate) return LockIcon;
  if (ch.kind === "ANNOUNCEMENT") return Megaphone01Icon;
  if (ch.kind === "FORUM") return MessageMultiple01Icon;
  if (ch.kind === "VOICE") return VolumeHighIcon;
  return HashtagIcon;
}

export function SpaceOverviewView({
  project,
  tasks,
  isTeam,
  onOpenTask,
  onSelectView,
}: {
  project: ProjectDTO;
  tasks: TaskDTO[];
  isTeam: boolean;
  onOpenTask: (taskId: string) => void;
  onSelectView: (view: OverviewJumpView) => void;
}) {
  const { activeWorkspace, onlineUserIds } = useAuth();
  const wid = activeWorkspace?.workspaceId;

  const { data: milestones = [] } = useQuery({
    queryKey: ["milestones", wid, project.id],
    queryFn: () =>
      api.get<MilestoneDTO[]>(`/workspaces/${wid}/projects/${project.id}/milestones`),
    enabled: Boolean(wid),
  });

  const { data: docs = [] } = useQuery({
    queryKey: ["project-docs", wid, project.id],
    queryFn: () => api.get<ProjectDocDTO[]>(`/workspaces/${wid}/projects/${project.id}/docs`),
    enabled: Boolean(wid),
  });

  const { data: activities = [] } = useQuery({
    queryKey: ["activities", wid, project.id],
    queryFn: () =>
      api.get<ActivityEntry[]>(`/workspaces/${wid}/activities?projectId=${project.id}`),
    enabled: Boolean(wid),
  });

  const { data: spaceMembers = [] } = useQuery({
    queryKey: ["project-members", wid, project.id],
    queryFn: () =>
      api.get<ProjectMemberDTO[]>(`/workspaces/${wid}/projects/${project.id}/members`),
    enabled: Boolean(wid),
  });

  const { data: allChannels = [] } = useQuery({
    queryKey: ["channels", wid],
    queryFn: () => api.get<ChannelDTO[]>(`/workspaces/${wid}/channels`),
    enabled: Boolean(wid),
  });

  const linkedChannels = useMemo(
    () => allChannels.filter((c) => c.type !== "DM" && c.projectId === project.id),
    [allChannels, project.id]
  );

  const counts = useMemo(() => {
    const todo = tasks.filter((t) => t.status === "TODO" || t.status === "BACKLOG").length;
    const inProgress = tasks.filter((t) => t.status === "IN_PROGRESS").length;
    const review = tasks.filter((t) => t.status === "IN_REVIEW").length;
    const done = tasks.filter((t) => t.status === "DONE").length;
    const blocked = tasks.filter((t) => t.status === "BLOCKED").length;
    return { todo, inProgress, review, done, blocked };
  }, [tasks]);

  const totalTasks = tasks.length || project.taskCount;
  const doneTasks = tasks.length ? counts.done : project.completedCount;
  const pct = totalTasks ? Math.round((doneTasks / totalTasks) * 100) : project.progress;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      {/* Main column */}
      <div className="space-y-4 lg:col-span-2">
        {/* About & progress */}
        <section className="rounded-[14px] border border-[#e5e7eb] bg-white p-5 dark:border-[#232327] dark:bg-[#141418]">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] text-[13px] font-bold text-white"
                style={{ backgroundColor: project.color }}
              >
                {project.key.slice(0, 2)}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate text-[16px] font-semibold tracking-[-0.015em] text-[#0f172a] dark:text-white">
                    {project.name}
                  </h2>
                  <span className="rounded-[5px] bg-[#f1f3f5] px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-[#52525b] dark:bg-[#1f1f24] dark:text-[#a1a1aa]">
                    {project.key}
                  </span>
                  {project.isPrivate && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#e5e7eb] bg-[#fafafa] px-2 py-0.5 text-[10.5px] font-medium text-[#52525b] dark:border-[#27272c] dark:bg-[#17171b] dark:text-[#d4d4d8]">
                      <HIcon icon={LockIcon} size={10} /> Private
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[12.5px] leading-relaxed text-[#71717a] dark:text-[#a1a1aa]">
                  {project.description ||
                    "No summary added yet. Edit this space to capture its goal and scope."}
                </p>
              </div>
            </div>
            <span
              className={cn(
                "shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium",
                project.status === "ARCHIVED"
                  ? "bg-[#f1f3f5] text-[#52525b] dark:bg-[#232329] dark:text-[#a1a1aa]"
                  : "bg-[#eaf8f0] text-[#15803d] dark:bg-emerald-950/40 dark:text-emerald-300"
              )}
            >
              {project.status === "ARCHIVED" ? "Archived" : "Active"}
            </span>
          </div>

          <div className="mt-5 space-y-2 border-t border-[#eceef1] pt-4 dark:border-[#232327]">
            <div className="flex items-center justify-between text-[12px]">
              <span className="font-medium text-[#374151] dark:text-[#d4d4d8]">
                Completion progress
              </span>
              <span className="tabular-nums text-[#71717a] dark:text-[#a1a1aa]">
                <strong className="font-semibold text-[#0f172a] dark:text-white">
                  {pct}%
                </strong>{" "}
                ({doneTasks}/{totalTasks} tasks)
              </span>
            </div>
            <div className="h-[6px] w-full overflow-hidden rounded-full bg-[#eceef2] dark:bg-[#24242b]">
              <div
                className="h-full rounded-full transition-all"
                style={{ width: `${pct}%`, backgroundColor: project.color }}
              />
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 pt-2 text-[11.5px] text-[#71717a] dark:text-[#a1a1aa]">
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <HIcon icon={Calendar01Icon} size={13} />
                {fmtDate(project.startDate)} → {fmtDate(project.dueDate)}
              </span>
              {project.overdueCount > 0 && (
                <span className="font-medium text-rose-600 dark:text-rose-400 tabular-nums">
                  {project.overdueCount} overdue
                </span>
              )}
              {counts.blocked > 0 && (
                <span className="font-medium text-amber-600 dark:text-amber-400 tabular-nums">
                  {counts.blocked} blocked
                </span>
              )}
              {project.githubRepo && (
                <button
                  type="button"
                  onClick={() => onSelectView("plugins")}
                  className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#374151] transition hover:text-[#0f172a] dark:text-[#d4d4d8] dark:hover:text-white"
                >
                  <HIcon icon={GitBranchIcon} size={12} />
                  {project.githubRepo}
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Task breakdown strip */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(
            [
              { label: "To do", value: counts.todo, dot: "bg-[#94a3b8]" },
              { label: "In progress", value: counts.inProgress, dot: "bg-[#0ea5e9]" },
              { label: "In review", value: counts.review, dot: "bg-[#8b5cf6]" },
              { label: "Completed", value: counts.done, dot: "bg-[#10b981]" },
            ] as const
          ).map((stat) => (
            <button
              key={stat.label}
              type="button"
              onClick={() => onSelectView("board")}
              className="rounded-[12px] border border-[#e5e7eb] bg-white p-3.5 text-left transition hover:border-[#cbd2dc] dark:border-[#232327] dark:bg-[#141418] dark:hover:border-[#3f3f46]"
            >
              <div className="flex items-center gap-1.5 text-[11.5px] text-[#71717a] dark:text-[#a1a1aa]">
                <span className={cn("h-2 w-2 rounded-full", stat.dot)} />
                <span>{stat.label}</span>
              </div>
              <p className="mt-1.5 text-[20px] font-semibold leading-none tabular-nums text-[#0f172a] dark:text-white">
                {stat.value}
              </p>
            </button>
          ))}
        </section>

        {/* Milestones snapshot */}
        <section className="rounded-[14px] border border-[#e5e7eb] bg-white dark:border-[#232327] dark:bg-[#141418]">
          <div className="flex items-center justify-between border-b border-[#eceef1] px-4 py-3 dark:border-[#232327]">
            <div className="flex items-center gap-2">
              <HIcon icon={Target02Icon} size={15} className="text-[#71717a]" />
              <h3 className="text-[13.5px] font-semibold text-[#0f172a] dark:text-white">
                Milestones
              </h3>
              <span className="rounded-[5px] bg-[#f1f3f5] px-1.5 py-0.5 text-[10.5px] font-medium tabular-nums text-[#52525b] dark:bg-[#1f1f24] dark:text-[#a1a1aa]">
                {milestones.length}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onSelectView("milestones")}
              className="inline-flex items-center gap-1 text-[12px] font-medium text-[#71717a] transition hover:text-[#0f172a] dark:hover:text-white"
            >
              View all <HIcon icon={ArrowRight01Icon} size={12} />
            </button>
          </div>
          <div className="divide-y divide-[#f1f3f5] dark:divide-[#1e1e23]">
            {milestones.length === 0 ? (
              <p className="px-4 py-8 text-center text-[12.5px] text-[#8b8f98]">
                No milestones yet.
              </p>
            ) : (
              milestones.slice(0, 4).map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-4 px-4 py-3"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <HIcon
                      icon={CheckmarkCircle02Icon}
                      size={15}
                      className={cn(
                        "shrink-0",
                        m.status === "COMPLETED"
                          ? "text-[#10b981]"
                          : "text-[#cbd5e1] dark:text-[#3f3f46]"
                      )}
                    />
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium text-[#0f172a] dark:text-white">
                        {m.title}
                      </p>
                      <p className="text-[11px] tabular-nums text-[#8b8f98]">
                        {m.completedCount}/{m.taskCount} tasks
                        {m.dueDate ? ` · Due ${fmtDate(m.dueDate)}` : ""}
                      </p>
                    </div>
                  </div>
                  <div className="flex w-24 shrink-0 items-center gap-2">
                    <div className="h-[4px] flex-1 overflow-hidden rounded-full bg-[#eceef2] dark:bg-[#24242b]">
                      <div
                        className="h-full rounded-full bg-[#0b6ef6]"
                        style={{ width: `${m.progress}%` }}
                      />
                    </div>
                    <span className="w-8 text-right text-[11px] tabular-nums text-[#71717a]">
                      {m.progress}%
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Recent activity */}
        <section className="rounded-[14px] border border-[#e5e7eb] bg-white dark:border-[#232327] dark:bg-[#141418]">
          <div className="flex items-center justify-between border-b border-[#eceef1] px-4 py-3 dark:border-[#232327]">
            <div className="flex items-center gap-2">
              <HIcon icon={Activity01Icon} size={15} className="text-[#71717a]" />
              <h3 className="text-[13.5px] font-semibold text-[#0f172a] dark:text-white">
                Recent activity
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onSelectView("activity")}
              className="inline-flex items-center gap-1 text-[12px] font-medium text-[#71717a] transition hover:text-[#0f172a] dark:hover:text-white"
            >
              View all <HIcon icon={ArrowRight01Icon} size={12} />
            </button>
          </div>
          <div className="divide-y divide-[#f1f3f5] dark:divide-[#1e1e23]">
            {activities.length === 0 ? (
              <p className="px-4 py-8 text-center text-[12.5px] text-[#8b8f98]">
                No activity recorded yet.
              </p>
            ) : (
              activities.slice(0, 6).map((a) => (
                <div key={a.id} className="flex items-start gap-3 px-4 py-2.5">
                  <div className="mt-0.5 shrink-0">
                    <UserAvatar user={a.actor} size="xs" />
                  </div>
                  <div className="min-w-0 flex-1 text-[12.5px]">
                    <p className="text-[#0f172a] dark:text-[#f4f4f5]">{a.summary}</p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#8b8f98]">
                      <span>{timeAgo(a.createdAt)}</span>
                      {a.task && (
                        <button
                          type="button"
                          onClick={() => onOpenTask(a.task!.id)}
                          className="rounded-[5px] border border-[#e5e7eb] bg-[#fafafa] px-1.5 py-0.5 font-mono text-[10px] text-[#374151] hover:border-[#cbd2dc] dark:border-[#27272c] dark:bg-[#17171b] dark:text-[#d4d4d8]"
                        >
                          {a.task.code}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Right sidebar column */}
      <div className="space-y-4">
        {/* Team / Lead */}
        <section className="rounded-[14px] border border-[#e5e7eb] bg-white dark:border-[#232327] dark:bg-[#141418]">
          <div className="flex items-center justify-between border-b border-[#eceef1] px-4 py-3 dark:border-[#232327]">
            <div className="flex items-center gap-2">
              <HIcon icon={UserGroupIcon} size={15} className="text-[#71717a]" />
              <h3 className="text-[13.5px] font-semibold text-[#0f172a] dark:text-white">
                {isTeam ? "Team" : "Owner"}
              </h3>
            </div>
            {isTeam && (
              <button
                type="button"
                onClick={() => onSelectView("teams")}
                className="text-[12px] font-medium text-[#71717a] transition hover:text-[#0f172a] dark:hover:text-white"
              >
                Manage
              </button>
            )}
          </div>
          <div className="divide-y divide-[#f1f3f5] dark:divide-[#1e1e23]">
            {spaceMembers.length === 0 && project.lead ? (
              <div className="flex items-center gap-2.5 px-4 py-3">
                <UserAvatar
                  user={project.lead}
                  size="xs"
                  online={onlineUserIds.includes(project.lead.id)}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12.5px] font-medium text-[#0f172a] dark:text-white">
                    {project.lead.name}
                  </p>
                  <p className="truncate text-[11px] text-[#8b8f98]">{project.lead.email}</p>
                </div>
                <span className="rounded-full bg-[#f2f3f5] px-2 py-0.5 text-[10.5px] font-medium text-[#374151] dark:bg-[#232329] dark:text-[#d4d4d8]">
                  Lead
                </span>
              </div>
            ) : (
              spaceMembers.slice(0, 6).map((m) => (
                <div key={m.id} className="flex items-center gap-2.5 px-4 py-2.5">
                  <UserAvatar
                    user={m.user}
                    size="xs"
                    online={onlineUserIds.includes(m.userId)}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12.5px] font-medium text-[#0f172a] dark:text-white">
                      {m.user.name}
                    </p>
                    <p className="truncate text-[11px] text-[#8b8f98]">{m.user.email}</p>
                  </div>
                  <span className="rounded-full bg-[#f2f3f5] px-2 py-0.5 text-[10px] font-medium text-[#52525b] dark:bg-[#232329] dark:text-[#d4d4d8]">
                    {m.role === "LEAD" ? "Lead" : m.role === "VIEWER" ? "Viewer" : "Member"}
                  </span>
                </div>
              ))
            )}
            {spaceMembers.length === 0 && !project.lead && (
              <p className="px-4 py-6 text-center text-[12px] text-[#8b8f98]">
                No members assigned yet.
              </p>
            )}
          </div>
        </section>

        {/* Docs & Notes */}
        <section className="rounded-[14px] border border-[#e5e7eb] bg-white dark:border-[#232327] dark:bg-[#141418]">
          <div className="flex items-center justify-between border-b border-[#eceef1] px-4 py-3 dark:border-[#232327]">
            <div className="flex items-center gap-2">
              <HIcon icon={File01Icon} size={15} className="text-[#71717a]" />
              <h3 className="text-[13.5px] font-semibold text-[#0f172a] dark:text-white">
                Docs
              </h3>
              <span className="rounded-[5px] bg-[#f1f3f5] px-1.5 py-0.5 text-[10.5px] font-medium tabular-nums text-[#52525b] dark:bg-[#1f1f24] dark:text-[#a1a1aa]">
                {docs.length}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onSelectView("docs")}
              className="text-[12px] font-medium text-[#71717a] transition hover:text-[#0f172a] dark:hover:text-white"
            >
              Open
            </button>
          </div>
          <div className="divide-y divide-[#f1f3f5] dark:divide-[#1e1e23]">
            {docs.length === 0 ? (
              <p className="px-4 py-6 text-center text-[12px] text-[#8b8f98]">
                No docs yet.
              </p>
            ) : (
              docs.slice(0, 4).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onSelectView("docs")}
                  className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left transition hover:bg-[#fafafa] dark:hover:bg-[#19191f]"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[12.5px] font-medium text-[#0f172a] dark:text-white">
                        {d.title}
                      </span>
                      {d.isPinned && (
                        <HIcon icon={PinIcon} size={11} className="shrink-0 text-[#8b8f98]" />
                      )}
                    </div>
                    <p className="text-[11px] text-[#8b8f98]">
                      Updated {timeAgo(d.updatedAt)}
                    </p>
                  </div>
                </button>
              ))
            )}
          </div>
        </section>

        {/* Linked Channels */}
        <section className="rounded-[14px] border border-[#e5e7eb] bg-white dark:border-[#232327] dark:bg-[#141418]">
          <div className="flex items-center justify-between border-b border-[#eceef1] px-4 py-3 dark:border-[#232327]">
            <div className="flex items-center gap-2">
              <HIcon icon={HashtagIcon} size={15} className="text-[#71717a]" />
              <h3 className="text-[13.5px] font-semibold text-[#0f172a] dark:text-white">
                Channels
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onSelectView("channels")}
              className="text-[12px] font-medium text-[#71717a] transition hover:text-[#0f172a] dark:hover:text-white"
            >
              Open
            </button>
          </div>
          <div className="space-y-0.5 p-2">
            {linkedChannels.length === 0 ? (
              <p className="px-2 py-5 text-center text-[12px] text-[#8b8f98]">
                No channels linked yet.
              </p>
            ) : (
              linkedChannels.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => onSelectView("channels")}
                  className="flex h-8 w-full items-center justify-between gap-2 rounded-[8px] px-2 text-left text-[12.5px] text-[#374151] transition hover:bg-[#f2f3f5] dark:text-[#d4d4d8] dark:hover:bg-[#1c1c22]"
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <HIcon
                      icon={channelIcon(ch)}
                      size={13}
                      className="shrink-0 text-[#9ca3af]"
                    />
                    <span className="truncate">{ch.name}</span>
                  </span>
                  {Boolean(ch.unreadCount && ch.unreadCount > 0) && (
                    <span className="shrink-0 rounded-full bg-[#111113] px-1.5 py-0.5 text-[9.5px] font-semibold leading-none tabular-nums text-white dark:bg-white dark:text-[#0a0a0a]">
                      {ch.unreadCount}
                    </span>
                  )}
                </button>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
