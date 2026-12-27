import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { addDays, format, isBefore, isSameDay, startOfDay } from "date-fns";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  AlertCircleIcon,
  Archive02Icon,
  ArrowRight01Icon,
  AtIcon,
  Calendar01Icon,
  Cancel01Icon,
  CheckmarkSquare02Icon,
  Clock01Icon,
  MailOpen01Icon,
  Message01Icon,
  Notification02Icon,
  PlusSignIcon,
  Tick02Icon,
  UserCheck01Icon,
  Video01Icon,
  WorkUpdateIcon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import type {
  CalendarEventDTO,
  InboxItemDTO,
  InboxItemType,
  TaskDTO,
} from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { cn, timeAgo } from "@/lib/utils";
import { UserAvatar } from "@/components/shared";

type DrawerTab = "all" | "unread" | "mentions" | "replies" | "overdue" | "scheduled";

const TYPE_META: Record<
  InboxItemType,
  { label: string; icon: IconSvgElement; cls: string }
> = {
  ASSIGNMENT: {
    label: "Assignment",
    icon: UserCheck01Icon,
    cls: "bg-[#f1f2f4] text-[#374151] dark:bg-[#1f1f25] dark:text-[#d4d4d8]",
  },
  REVIEW: {
    label: "Review",
    icon: CheckmarkSquare02Icon,
    cls: "bg-[#f0ecfd] text-[#6d28d9] dark:bg-violet-950/50 dark:text-violet-300",
  },
  MENTION: {
    label: "Mention",
    icon: AtIcon,
    cls: "bg-[#e8f4fe] text-[#0369a1] dark:bg-sky-950/50 dark:text-sky-300",
  },
  COMMENT: {
    label: "Reply",
    icon: Message01Icon,
    cls: "bg-[#f1f2f4] text-[#374151] dark:bg-[#1f1f25] dark:text-[#d4d4d8]",
  },
  OVERDUE: {
    label: "Overdue",
    icon: Clock01Icon,
    cls: "bg-[#fdecec] text-[#b91c1c] dark:bg-rose-950/50 dark:text-rose-300",
  },
  MEETING: {
    label: "Meeting",
    icon: Video01Icon,
    cls: "bg-[#fef4e6] text-[#b45309] dark:bg-amber-950/50 dark:text-amber-300",
  },
  UPDATE: {
    label: "Update",
    icon: WorkUpdateIcon,
    cls: "bg-[#eaf8f0] text-[#15803d] dark:bg-emerald-950/50 dark:text-emerald-300",
  },
  SYSTEM: {
    label: "Reminder",
    icon: AlertCircleIcon,
    cls: "bg-[#f1f2f4] text-[#52525b] dark:bg-[#1f1f25] dark:text-[#a1a1aa]",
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

export function NotificationsDrawer({
  open,
  onClose,
  onOpenTask,
}: {
  open: boolean;
  onClose: () => void;
  onOpenTask: (taskId: string) => void;
}) {
  const { activeWorkspace, user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const wid = activeWorkspace?.workspaceId;
  const isPersonal = activeWorkspace?.type === "PERSONAL";
  const [tab, setTab] = useState<DrawerTab>("all");
  const [addingReminder, setAddingReminder] = useState(false);
  const [remTitle, setRemTitle] = useState("");
  const [remWhen, setRemWhen] = useState("");

  const { data: items = [], isLoading } = useQuery({
    queryKey: ["inbox", wid, "all"],
    queryFn: () => api.get<InboxItemDTO[]>(`/workspaces/${wid}/inbox?filter=all`),
    enabled: Boolean(wid && open),
  });

  const { data: tasks = [] } = useQuery({
    queryKey: ["tasks", wid, ""],
    queryFn: () => api.get<TaskDTO[]>(`/workspaces/${wid}/tasks`),
    enabled: Boolean(wid && open),
  });

  const { data: calendarEvents = [] } = useQuery({
    queryKey: ["calendar", wid],
    queryFn: () => api.get<CalendarEventDTO[]>(`/workspaces/${wid}/calendar`),
    enabled: Boolean(wid && open),
  });

  const markRead = useMutation({
    mutationFn: ({ id, isRead }: { id: string; isRead: boolean }) =>
      api.patch(`/workspaces/${wid}/inbox/${id}/read`, { isRead }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["inbox", wid] }),
  });

  const markAllRead = useMutation({
    mutationFn: () => api.post(`/workspaces/${wid}/inbox/read-all`),
    onSuccess: () => {
      toast.success("All notifications marked as read");
      qc.invalidateQueries({ queryKey: ["inbox", wid] });
    },
  });

  const archiveItem = useMutation({
    mutationFn: (id: string) => api.patch(`/workspaces/${wid}/inbox/${id}/archive`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["inbox", wid] }),
  });

  const createReminder = useMutation({
    mutationFn: () =>
      api.post(`/workspaces/${wid}/inbox/reminders`, {
        title: remTitle.trim(),
        when: remWhen.trim() || undefined,
      }),
    onSuccess: () => {
      setRemTitle("");
      setRemWhen("");
      setAddingReminder(false);
      toast.success("Reminder added");
      qc.invalidateQueries({ queryKey: ["inbox", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const todayStart = startOfDay(new Date());
  const nextWeekEnd = addDays(todayStart, 7);

  const overdueTasks = useMemo(
    () =>
      tasks
        .filter((t) => {
          if (t.status === "DONE" || !t.dueDate) return false;
          if (!isPersonal && t.assignee && t.assignee.id !== user?.id) return false;
          return isBefore(startOfDay(new Date(t.dueDate)), todayStart);
        })
        .slice(0, 8),
    [tasks, isPersonal, user?.id, todayStart]
  );

  const scheduledEvents = useMemo(
    () =>
      calendarEvents
        .filter((ev) => {
          if (ev.status === "DONE" || ev.status === "CANCELLED") return false;
          const d = startOfDay(new Date(ev.start));
          return !isBefore(d, todayStart) && d.getTime() <= nextWeekEnd.getTime();
        })
        .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime())
        .slice(0, 8),
    [calendarEvents, todayStart, nextWeekEnd]
  );

  const filteredInbox = useMemo(() => {
    switch (tab) {
      case "unread":
        return items.filter((i) => !i.isRead);
      case "mentions":
        return items.filter((i) => i.type === "MENTION");
      case "replies":
        return items.filter((i) => i.type === "COMMENT" || i.type === "REVIEW");
      case "overdue":
        return items.filter((i) => i.type === "OVERDUE");
      case "scheduled":
        return items.filter(
          (i) => i.type === "MEETING" || i.subtitle?.toLowerCase().startsWith("reminder")
        );
      default:
        return items;
    }
  }, [items, tab]);

  const unreadCount = items.filter((i) => !i.isRead).length;
  const showOverdueBlock = (tab === "all" || tab === "overdue") && overdueTasks.length > 0;
  const showScheduledBlock =
    (tab === "all" || tab === "scheduled") && scheduledEvents.length > 0;

  if (!open) return null;

  const handleOpenItem = (item: InboxItemDTO) => {
    if (!item.isRead) markRead.mutate({ id: item.id, isRead: true });
    if (item.taskId) {
      onOpenTask(item.taskId);
      onClose();
    } else if (item.channelId) {
      navigate(`/app/chat?channel=${item.channelId}`);
      onClose();
    } else if (item.meetingId) {
      navigate("/app/meetings");
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="fixed inset-0 bg-black/20" onClick={onClose} />
      <aside className="relative z-10 flex h-full w-full max-w-[392px] flex-col border-l border-[#e5e7eb] bg-white dark:border-[#232327] dark:bg-[#111114]">
        {/* Header */}
        <div className="flex h-[54px] shrink-0 items-center justify-between gap-2 border-b border-[#e5e7eb] px-4 dark:border-[#232327]">
          <div className="flex items-center gap-2">
            <HIcon icon={Notification02Icon} size={15} className="text-[#0f172a] dark:text-white" />
            <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-[#0f172a] dark:text-white">
              Notifications
            </h2>
            {unreadCount > 0 && (
              <span className="rounded-full bg-[#111113] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-white dark:bg-white dark:text-[#0a0a0a]">
                {unreadCount}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setAddingReminder((v) => !v)}
              title="Add reminder"
              className="inline-flex h-7 items-center gap-1 rounded-[7px] border border-[#e5e7eb] bg-white px-2 text-[11.5px] font-medium text-[#374151] transition hover:bg-[#f2f3f5] dark:border-[#27272c] dark:bg-[#17171b] dark:text-[#d4d4d8]"
            >
              <HIcon icon={PlusSignIcon} size={12} />
              Remind
            </button>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => markAllRead.mutate()}
                title="Mark all read"
                className="flex h-7 w-7 items-center justify-center rounded-[7px] text-[#71717a] transition hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:hover:bg-[#1e1e24]"
              >
                <HIcon icon={Tick02Icon} size={14} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications"
              className="flex h-7 w-7 items-center justify-center rounded-[7px] text-[#71717a] transition hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:hover:bg-[#1e1e24]"
            >
              <HIcon icon={Cancel01Icon} size={15} />
            </button>
          </div>
        </div>

        {/* Inline quick reminder form */}
        {addingReminder && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!remTitle.trim()) return;
              createReminder.mutate();
            }}
            className="shrink-0 space-y-2 border-b border-[#eceef1] bg-[#fafafa] px-4 py-3 dark:border-[#232327] dark:bg-[#16161b]"
          >
            <input
              autoFocus
              value={remTitle}
              onChange={(e) => setRemTitle(e.target.value)}
              placeholder="Reminder note (e.g. Review PR #14)"
              className="h-8 w-full rounded-[8px] border border-[#e2e5ea] bg-white px-2.5 text-[12.5px] outline-none focus:border-[#a1a1aa] focus:ring-1 focus:ring-[#a1a1aa]/30 dark:border-[#27272c] dark:bg-[#111114] dark:text-white"
            />
            <div className="flex items-center gap-2">
              <input
                value={remWhen}
                onChange={(e) => setRemWhen(e.target.value)}
                placeholder="When (e.g. Today 5 PM)"
                className="h-8 flex-1 rounded-[8px] border border-[#e2e5ea] bg-white px-2.5 text-[12px] outline-none focus:border-[#a1a1aa] dark:border-[#27272c] dark:bg-[#111114] dark:text-white"
              />
              <button
                type="submit"
                disabled={!remTitle.trim() || createReminder.isPending}
                className="h-8 shrink-0 rounded-[8px] bg-[#111113] px-3 text-[12px] font-medium text-white disabled:opacity-45 dark:bg-white dark:text-[#0a0a0a]"
              >
                Save
              </button>
            </div>
          </form>
        )}

        {/* Filter pills */}
        <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-[#eceef1] px-3 py-2 dark:border-[#232327]">
          {(
            [
              { id: "all", label: "All" },
              { id: "unread", label: "Unread" },
              { id: "mentions", label: "Mentions" },
              { id: "replies", label: "Replies" },
              { id: "overdue", label: "Overdue" },
              { id: "scheduled", label: "Scheduled" },
            ] as { id: DrawerTab; label: string }[]
          ).map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={cn(
                  "shrink-0 rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-colors",
                  active
                    ? "bg-[#111113] text-white dark:bg-white dark:text-[#0a0a0a]"
                    : "text-[#52525b] hover:bg-[#f2f3f5] dark:text-[#a1a1aa] dark:hover:bg-[#1e1e24]"
                )}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3 py-3">
          {/* Live Overdue Tasks */}
          {showOverdueBlock && (
            <div className="space-y-1.5">
              <p className="px-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                Overdue ({overdueTasks.length})
              </p>
              {overdueTasks.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    onOpenTask(t.id);
                    onClose();
                  }}
                  className="flex w-full items-start justify-between gap-2 rounded-[10px] border border-rose-200/70 bg-rose-50/50 px-3 py-2 text-left transition hover:bg-rose-50 dark:border-rose-900/40 dark:bg-rose-950/20"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[12.5px] font-medium text-[#0f172a] dark:text-white">
                      <span className="mr-1.5 font-mono text-[11px] text-[#71717a]">
                        {t.code}
                      </span>
                      {t.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-rose-700 dark:text-rose-300">
                      Was due {t.dueDate ? format(new Date(t.dueDate), "MMM d") : "earlier"} ·{" "}
                      {t.project.name}
                    </p>
                  </div>
                  <HIcon icon={Clock01Icon} size={13} className="mt-0.5 shrink-0 text-rose-500" />
                </button>
              ))}
            </div>
          )}

          {/* Live Scheduled / Upcoming */}
          {showScheduledBlock && (
            <div className="space-y-1.5">
              <p className="px-1 text-[11px] font-medium text-[#71717a]">
                Scheduled (next 7 days)
              </p>
              {scheduledEvents.map((ev) => {
                const d = new Date(ev.start);
                const whenLabel = isSameDay(d, todayStart) ? "Today" : format(d, "EEE, MMM d");
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => {
                      if (ev.kind === "TASK") onOpenTask(ev.entityId);
                      else if (ev.kind === "MEETING") navigate("/app/meetings");
                      else navigate("/app/calendar");
                      onClose();
                    }}
                    className="flex w-full items-start justify-between gap-2 rounded-[10px] border border-[#eceef1] bg-[#fafafa] px-3 py-2 text-left transition hover:bg-[#f2f3f5] dark:border-[#232327] dark:bg-[#17171b] dark:hover:bg-[#1d1d22]"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[12.5px] font-medium text-[#0f172a] dark:text-white">
                        {ev.title}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#71717a]">
                        {whenLabel} · {ev.kind === "MEETING" ? "Meeting" : ev.kind === "MILESTONE" ? "Milestone" : "Due"}
                        {ev.meta ? ` · ${ev.meta}` : ""}
                      </p>
                    </div>
                    <HIcon
                      icon={ev.kind === "MEETING" ? Video01Icon : Calendar01Icon}
                      size={13}
                      className="mt-0.5 shrink-0 text-[#71717a]"
                    />
                  </button>
                );
              })}
            </div>
          )}

          {/* Inbox Stream (Mentions, Replies, Assignments, Reviews, Reminders) */}
          <div className="space-y-1.5">
            {(showOverdueBlock || showScheduledBlock) && (
              <p className="px-1 text-[11px] font-medium text-[#71717a]">Activity &amp; alerts</p>
            )}
            {isLoading ? (
              <p className="py-8 text-center text-[12.5px] text-[#8b8f98]">
                Loading notifications...
              </p>
            ) : filteredInbox.length === 0 ? (
              !showOverdueBlock &&
              !showScheduledBlock && (
                <div className="py-10 text-center">
                  <div className="mx-auto mb-2.5 flex h-9 w-9 items-center justify-center rounded-[10px] border border-[#e5e7eb] bg-[#fafafa] text-[#71717a] dark:border-[#27272c] dark:bg-[#17171b]">
                    <HIcon icon={MailOpen01Icon} size={16} />
                  </div>
                  <p className="text-[13px] font-medium text-[#0f172a] dark:text-white">
                    You&apos;re all caught up
                  </p>
                  <p className="mt-0.5 text-[12px] text-[#8b8f98]">
                    Mentions, replies, overdue tasks, and reminders show up here live.
                  </p>
                </div>
              )
            ) : (
              filteredInbox.map((item) => {
                const meta = TYPE_META[item.type] ?? TYPE_META.SYSTEM;
                return (
                  <div
                    key={item.id}
                    className={cn(
                      "group rounded-[10px] border px-3 py-2.5 transition",
                      item.isRead
                        ? "border-[#eceef1] bg-white hover:bg-[#fafafa] dark:border-[#232327] dark:bg-[#141418] dark:hover:bg-[#18181d]"
                        : "border-[#d4d4d8] bg-[#f9f9f8] hover:bg-[#f2f3f5] dark:border-[#3f3f46] dark:bg-[#18181d]"
                    )}
                  >
                    <div className="flex items-start gap-2.5">
                      <UserAvatar user={item.actor} size="xs" className="mt-0.5" />
                      <button
                        type="button"
                        onClick={() => handleOpenItem(item)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-1.5">
                          {!item.isRead && (
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#0b6ef6]" />
                          )}
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium",
                              meta.cls
                            )}
                          >
                            <HIcon icon={meta.icon} size={10} />
                            {item.subtitle?.startsWith("Reminder") ? "Reminder" : meta.label}
                          </span>
                          <span className="text-[10.5px] text-[#8b8f98]">
                            {timeAgo(item.createdAt)}
                          </span>
                        </div>
                        <p className="mt-1 text-[12.5px] font-medium leading-snug text-[#0f172a] dark:text-white">
                          {item.title}
                        </p>
                        {item.body && (
                          <p className="mt-0.5 line-clamp-2 text-[11.5px] text-[#71717a] dark:text-[#8e8e96]">
                            {item.body}
                          </p>
                        )}
                      </button>
                      <button
                        type="button"
                        title="Archive"
                        onClick={() => archiveItem.mutate(item.id)}
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] text-[#9ca3af] opacity-0 transition hover:bg-[#e5e7eb] hover:text-[#374151] group-hover:opacity-100 dark:hover:bg-[#27272c]"
                      >
                        <HIcon icon={Archive02Icon} size={12} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="shrink-0 border-t border-[#e5e7eb] px-4 py-2.5 dark:border-[#232327]">
          <button
            type="button"
            onClick={() => {
              navigate("/app/inbox");
              onClose();
            }}
            className="flex w-full items-center justify-center gap-1.5 rounded-[8px] border border-[#e5e7eb] bg-[#fafafa] py-1.5 text-[12px] font-medium text-[#374151] transition hover:bg-[#f2f3f5] dark:border-[#27272c] dark:bg-[#17171b] dark:text-[#d4d4d8]"
          >
            Open full Inbox
            <HIcon icon={ArrowRight01Icon} size={13} />
          </button>
        </div>
      </aside>
    </div>
  );
}
