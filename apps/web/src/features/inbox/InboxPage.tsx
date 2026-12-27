import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useOutletContext, useSearchParams } from "react-router-dom";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  AlertCircleIcon,
  Archive02Icon,
  AtIcon,
  CheckmarkSquare02Icon,
  Clock01Icon,
  InboxDownloadIcon,
  MailOpen01Icon,
  Message01Icon,
  Tick02Icon,
  UserCheck01Icon,
  Video01Icon,
  WorkUpdateIcon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import type { InboxItemDTO, InboxItemType } from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { cn, timeAgo } from "@/lib/utils";
import type { OutletContextValue } from "@/components/layout/AppShell";
import { UserAvatar } from "@/components/shared";

interface FilterTab {
  id: string;
  label: string;
}

const PERSONAL_TABS: FilterTab[] = [
  { id: "all", label: "All" },
  { id: "unread", label: "Unread" },
  { id: "overdue", label: "Overdue" },
  { id: "archived", label: "Archived" },
];

const ASSIGNED_MENTIONS_TABS: FilterTab[] = [
  { id: "assigned_mentions", label: "All" },
  { id: "assignments", label: "Assignments" },
  { id: "mentions", label: "Mentions" },
];

const TEAM_TABS: FilterTab[] = [
  { id: "all", label: "All" },
  { id: "unread", label: "Unread" },
  { id: "overdue", label: "Overdue" },
  { id: "meetings", label: "Meetings" },
  { id: "archived", label: "Archived" },
];

const TYPE_META: Record<
  InboxItemType,
  { label: string; icon: IconSvgElement; pillClass: string }
> = {
  ASSIGNMENT: {
    label: "Assignment",
    icon: UserCheck01Icon,
    pillClass: "bg-[#f1f2f4] text-[#374151] dark:bg-[#1f1f25] dark:text-[#d4d4d8]",
  },
  REVIEW: {
    label: "Review",
    icon: CheckmarkSquare02Icon,
    pillClass: "bg-[#f0ecfd] text-[#6d28d9] dark:bg-violet-950/50 dark:text-violet-300",
  },
  MENTION: {
    label: "Mention",
    icon: AtIcon,
    pillClass: "bg-[#e8f4fe] text-[#0369a1] dark:bg-sky-950/50 dark:text-sky-300",
  },
  COMMENT: {
    label: "Comment",
    icon: Message01Icon,
    pillClass: "bg-[#f1f2f4] text-[#374151] dark:bg-[#1f1f25] dark:text-[#d4d4d8]",
  },
  OVERDUE: {
    label: "Due soon",
    icon: Clock01Icon,
    pillClass: "bg-[#fdecec] text-[#b91c1c] dark:bg-rose-950/50 dark:text-rose-300",
  },
  MEETING: {
    label: "Meeting",
    icon: Video01Icon,
    pillClass: "bg-[#fef4e6] text-[#b45309] dark:bg-amber-950/50 dark:text-amber-300",
  },
  UPDATE: {
    label: "Update",
    icon: WorkUpdateIcon,
    pillClass: "bg-[#eaf8f0] text-[#15803d] dark:bg-emerald-950/50 dark:text-emerald-300",
  },
  SYSTEM: {
    label: "System",
    icon: AlertCircleIcon,
    pillClass: "bg-[#f1f2f4] text-[#52525b] dark:bg-[#1f1f25] dark:text-[#a1a1aa]",
  },
};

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

export function InboxPage() {
  const { activeWorkspace } = useAuth();
  const { openTask } = useOutletContext<OutletContextValue>();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const qc = useQueryClient();

  const wid = activeWorkspace?.workspaceId;
  const isPersonal = activeWorkspace?.type === "PERSONAL";
  const rawFilter = (params.get("filter") || "all").toLowerCase();
  const isAssignedMentionsView =
    !isPersonal &&
    (rawFilter === "assigned_mentions" ||
      rawFilter === "assignments" ||
      rawFilter === "mentions");
  const tabs = isAssignedMentionsView
    ? ASSIGNED_MENTIONS_TABS
    : isPersonal
    ? PERSONAL_TABS
    : TEAM_TABS;
  const activeFilter = tabs.some((t) => t.id === rawFilter)
    ? rawFilter
    : isAssignedMentionsView
    ? "assigned_mentions"
    : "all";

  const { data: items = [], isLoading } = useQuery({
    queryKey: ["inbox", wid, activeFilter],
    queryFn: () =>
      api.get<InboxItemDTO[]>(`/workspaces/${wid}/inbox?filter=${encodeURIComponent(activeFilter)}`),
    enabled: Boolean(wid),
  });

  const { data: unreadItems = [] } = useQuery({
    queryKey: ["inbox", wid, "unread"],
    queryFn: () => api.get<{ id: string }[]>(`/workspaces/${wid}/inbox?filter=unread`),
    enabled: Boolean(wid),
  });

  const unreadCount = unreadItems.length;

  const markReadMutation = useMutation({
    mutationFn: ({ id, isRead }: { id: string; isRead: boolean }) =>
      api.patch(`/workspaces/${wid}/inbox/${id}/read`, { isRead }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["inbox", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const readAllMutation = useMutation({
    mutationFn: () => api.post(`/workspaces/${wid}/inbox/read-all`, {}),
    onSuccess: () => {
      toast.success("All caught up");
      qc.invalidateQueries({ queryKey: ["inbox", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => api.patch(`/workspaces/${wid}/inbox/${id}/archive`, {}),
    onSuccess: () => {
      toast.success("Archived");
      qc.invalidateQueries({ queryKey: ["inbox", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  function handleTabClick(id: string) {
    if (id === "all") {
      setParams({});
    } else {
      setParams({ filter: id });
    }
  }

  function handleOpenItem(item: InboxItemDTO) {
    if (!item.isRead) {
      markReadMutation.mutate({ id: item.id, isRead: true });
    }
    if (item.taskId) {
      openTask(item.taskId);
    } else if (item.meetingId) {
      navigate("/app/meetings");
    } else if (item.channelId) {
      navigate(`/app/chat?channel=${item.channelId}`);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2.5">
            <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#0f172a] dark:text-white">
              {isAssignedMentionsView ? "Assigned & mentions" : "Inbox"}
            </h1>
            {!isAssignedMentionsView && unreadCount > 0 && (
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#111113] px-1.5 text-[10.5px] font-semibold tabular-nums text-white dark:bg-white dark:text-[#0a0a0a]">
                {unreadCount}
              </span>
            )}
          </div>
          <p className="mt-1 text-[13px] text-[#71717a] dark:text-[#a1a1aa]">
            {isAssignedMentionsView
              ? "Tasks assigned to you and @mentions across channels."
              : isPersonal
              ? "Reminders, upcoming deadlines, and workspace updates."
              : "Triage notifications, overdue alerts, meetings, and archived items."}
          </p>
        </div>

        <button
          type="button"
          onClick={() => readAllMutation.mutate()}
          disabled={unreadCount === 0 || readAllMutation.isPending}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[8px] border border-[#e5e7eb] bg-white px-3 text-[12.5px] font-medium text-[#374151] transition hover:bg-[#f2f3f5] disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#27272c] dark:bg-[#141418] dark:text-[#e4e4e7] dark:hover:bg-[#1e1e24]"
        >
          <HIcon icon={Tick02Icon} size={14} />
          Mark all read
        </button>
      </div>

      {/* Filter Tabs (normal case, zero ALL-CAPS) */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-[#e6e7eb] dark:border-[#232327]">
        {tabs.map((tab) => {
          const active = activeFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleTabClick(tab.id)}
              className={cn(
                "relative shrink-0 px-3 py-2.5 text-[12.5px] font-medium transition-colors",
                active
                  ? "text-[#0f172a] dark:text-white"
                  : "text-[#71717a] hover:text-[#0f172a] dark:text-[#8e8e96] dark:hover:text-white"
              )}
            >
              {tab.label}
              {active && (
                <span className="absolute bottom-[-1px] left-0 right-0 h-[2px] rounded-full bg-[#0f172a] dark:bg-white" />
              )}
            </button>
          );
        })}
      </div>

      {/* Feed List */}
      {isLoading ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-[68px] animate-pulse rounded-[12px] border border-[#eceef1] bg-[#fafafa] dark:border-[#232327] dark:bg-[#16161b]"
            />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-[14px] border border-dashed border-[#e5e7eb] px-6 py-20 text-center dark:border-[#27272c]">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-[10px] border border-[#e5e7eb] bg-[#fafafa] text-[#71717a] dark:border-[#27272c] dark:bg-[#17171b]">
            <HIcon icon={InboxDownloadIcon} size={18} />
          </div>
          <p className="text-[14px] font-semibold text-[#0f172a] dark:text-white">
            {activeFilter === "unread"
              ? "You're all caught up"
              : activeFilter === "archived"
              ? "No archived items"
              : "Nothing here yet"}
          </p>
          <p className="mt-1 max-w-sm text-[12.5px] text-[#8b8f98]">
            {isPersonal
              ? "Task reminders and deadline updates will appear here automatically."
              : "Comments, mentions, assignments, and meeting updates will appear here in real time."}
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-[14px] border border-[#e6e7eb] bg-white dark:border-[#232327] dark:bg-[#131317]">
          {items.map((item) => {
            const meta = TYPE_META[item.type] ?? TYPE_META.SYSTEM;
            return (
              <div
                key={item.id}
                onClick={() => handleOpenItem(item)}
                className={cn(
                  "group flex cursor-pointer items-start gap-3 border-b border-[#f1f3f5] px-4 py-3.5 transition last:border-b-0 hover:bg-[#fafafa] dark:border-[#1e1e24] dark:hover:bg-[#19191f]",
                  !item.isRead && "bg-[#fafafa]/70 dark:bg-[#16161c]/70"
                )}
              >
                {/* Unread Indicator + Avatar/Icon */}
                <div className="mt-0.5 flex shrink-0 items-center gap-2.5">
                  <span
                    className={cn(
                      "h-1.5 w-1.5 rounded-full",
                      item.isRead ? "bg-transparent" : "bg-[#0b6ef6]"
                    )}
                  />
                  {item.actor ? (
                    <UserAvatar user={item.actor} size="xs" />
                  ) : (
                    <div className="flex h-7 w-7 items-center justify-center rounded-full border border-[#e5e7eb] bg-[#f6f6f5] text-[#52525b] dark:border-[#27272c] dark:bg-[#1c1c22] dark:text-[#a1a1aa]">
                      <HIcon icon={meta.icon} size={13} />
                    </div>
                  )}
                </div>

                {/* Content */}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        "truncate text-[13px]",
                        item.isRead
                          ? "font-medium text-[#374151] dark:text-[#d4d4d8]"
                          : "font-semibold text-[#0f172a] dark:text-white"
                      )}
                    >
                      {item.title}
                    </span>
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded-[5px] px-1.5 py-0.5 text-[10.5px] font-medium",
                        meta.pillClass
                      )}
                    >
                      {meta.label}
                    </span>
                  </div>
                  {(item.subtitle || item.body) && (
                    <p className="mt-0.5 line-clamp-1 text-[12px] text-[#6b7280] dark:text-[#9ca3af]">
                      {item.subtitle || item.body}
                    </p>
                  )}
                </div>

                {/* Timestamp + Quick Hover Actions */}
                <div
                  className="flex shrink-0 items-center gap-1.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  <span className="text-[11px] tabular-nums text-[#9ca3af] group-hover:hidden">
                    {timeAgo(item.createdAt)}
                  </span>
                  <div className="hidden items-center gap-1 group-hover:flex">
                    <button
                      type="button"
                      title={item.isRead ? "Mark unread" : "Mark read"}
                      onClick={() =>
                        markReadMutation.mutate({ id: item.id, isRead: !item.isRead })
                      }
                      className="flex h-7 w-7 items-center justify-center rounded-[7px] border border-[#e5e7eb] bg-white text-[#52525b] transition hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:border-[#2a2a30] dark:bg-[#111114] dark:text-[#a1a1aa]"
                    >
                      <HIcon icon={item.isRead ? MailOpen01Icon : Tick02Icon} size={13} />
                    </button>
                    {!item.isArchived && (
                      <button
                        type="button"
                        title="Archive"
                        onClick={() => archiveMutation.mutate(item.id)}
                        className="flex h-7 w-7 items-center justify-center rounded-[7px] border border-[#e5e7eb] bg-white text-[#52525b] transition hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:border-[#2a2a30] dark:bg-[#111114] dark:text-[#a1a1aa]"
                      >
                        <HIcon icon={Archive02Icon} size={13} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
