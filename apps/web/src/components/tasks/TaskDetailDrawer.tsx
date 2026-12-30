import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  Activity01Icon,
  AddCircleIcon,
  Attachment01Icon,
  Cancel01Icon,
  CheckListIcon,
  CheckmarkCircle02Icon,
  Comment01Icon,
  Copy01Icon,
  Delete01Icon,
  Download01Icon,
  Flag02Icon,
  GitBranchIcon,
  Link01Icon,
  LinkSquare01Icon,
  SentIcon,
  Shield01Icon,
  Target02Icon,
  Tick02Icon,
  Upload01Icon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  type MilestoneDTO,
  type ProjectDTO,
  type TaskDetailDTO,
  type TaskDTO,
  type TaskPriority,
  type TaskStatus,
  type WorkspaceMemberDTO,
} from "@taskly/shared";
import { api, getAccessToken } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { cn, formatBytes, timeAgo } from "@/lib/utils";
import { DatePicker } from "@/components/ui/date-picker";
import { ActionTooltip, TooltipProvider } from "@/components/ui/tooltip";
import { copyToClipboard } from "@/components/tasks/TaskDraftAttachments";
import {
  Checkbox,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/primitives";
import { UserAvatar } from "@/components/shared";

type DrawerTab = "checklist" | "comments" | "files" | "deps" | "review" | "activity";

const STATUS_LABELS: Record<TaskStatus, string> = {
  BACKLOG: "Backlog",
  TODO: "To Do",
  IN_PROGRESS: "In Progress",
  IN_REVIEW: "Review",
  DONE: "Completed",
  BLOCKED: "Blocked",
};

const PRIORITY_UI: Record<TaskPriority, { label: string; color: string }> = {
  LOW: { label: "Normal", color: "text-[#16a34a]" },
  MEDIUM: { label: "Medium", color: "text-[#eab308]" },
  HIGH: { label: "High", color: "text-[#ef4444]" },
  URGENT: { label: "Urgent", color: "text-[#dc2626]" },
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

export function TaskDetailDrawer({
  taskId,
  onClose,
}: {
  taskId: string | null;
  onClose: () => void;
}) {
  const { activeWorkspace, can } = useAuth();
  const qc = useQueryClient();
  const wid = activeWorkspace?.workspaceId;
  const isTeam = activeWorkspace?.type === "TEAM";
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [tab, setTab] = useState<DrawerTab>("checklist");
  const [subtaskTitle, setSubtaskTitle] = useState("");
  const [commentBody, setCommentBody] = useState("");
  const [reviewNote, setReviewNote] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [linkTitle, setLinkTitle] = useState("");
  const [depTaskId, setDepTaskId] = useState("");
  const [copiedTaskLink, setCopiedTaskLink] = useState(false);

  useEffect(() => {
    setTab("checklist");
    setSubtaskTitle("");
    setCommentBody("");
    setReviewNote("");
    setLinkUrl("");
    setLinkTitle("");
    setDepTaskId("");
  }, [taskId]);

  const { data: task, isLoading } = useQuery({
    queryKey: ["task", wid, taskId],
    queryFn: () => api.get<TaskDetailDTO>(`/workspaces/${wid}/tasks/${taskId}`),
    enabled: Boolean(wid && taskId),
  });

  const { data: spaces = [] } = useQuery({
    queryKey: ["projects", wid],
    queryFn: () => api.get<ProjectDTO[]>(`/workspaces/${wid}/projects`),
    enabled: Boolean(wid && taskId),
  });

  const { data: members = [] } = useQuery({
    queryKey: ["members", wid],
    queryFn: () => api.get<WorkspaceMemberDTO[]>(`/workspaces/${wid}/members`),
    enabled: Boolean(wid && taskId && isTeam),
  });

  const { data: milestones = [] } = useQuery({
    queryKey: ["milestones", wid, task?.projectId],
    queryFn: () =>
      api.get<MilestoneDTO[]>(`/workspaces/${wid}/projects/${task!.projectId}/milestones`),
    enabled: Boolean(wid && task?.projectId),
  });

  const { data: workspaceTasks = [] } = useQuery({
    queryKey: ["tasks", wid, ""],
    queryFn: () => api.get<TaskDTO[]>(`/workspaces/${wid}/tasks`),
    enabled: Boolean(wid && taskId && tab === "deps"),
  });

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ["task", wid, taskId] });
    qc.invalidateQueries({ queryKey: ["tasks", wid] });
    qc.invalidateQueries({ queryKey: ["projects", wid] });
    qc.invalidateQueries({ queryKey: ["activities", wid] });
    qc.invalidateQueries({ queryKey: ["inbox", wid] });
  };

  const updateMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api.patch(`/workspaces/${wid}/tasks/${taskId}`, body),
    onSuccess: () => {
      invalidateAll();
      toast.success("Task updated");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const submitReviewMutation = useMutation({
    mutationFn: () =>
      api.post(`/workspaces/${wid}/tasks/${taskId}/submit-review`, {
        note: reviewNote.trim() || undefined,
      }),
    onSuccess: () => {
      setReviewNote("");
      invalidateAll();
      toast.success("Submitted for review");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const reviewDecisionMutation = useMutation({
    mutationFn: (decision: "APPROVE" | "CHANGES_REQUESTED") =>
      api.post(`/workspaces/${wid}/tasks/${taskId}/review`, {
        decision,
        comment: reviewNote.trim() || undefined,
      }),
    onSuccess: (_, decision) => {
      setReviewNote("");
      invalidateAll();
      toast.success(decision === "APPROVE" ? "Approved & completed" : "Changes requested");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const addSubtaskMutation = useMutation({
    mutationFn: (title: string) =>
      api.post(`/workspaces/${wid}/tasks/${taskId}/subtasks`, { title }),
    onSuccess: () => {
      setSubtaskTitle("");
      invalidateAll();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const toggleSubtaskMutation = useMutation({
    mutationFn: ({ sid, isCompleted }: { sid: string; isCompleted: boolean }) =>
      api.patch<{ taskMovedToReview?: boolean }>(
        `/workspaces/${wid}/tasks/${taskId}/subtasks/${sid}`,
        { isCompleted }
      ),
    onSuccess: (res) => {
      invalidateAll();
      if (res?.taskMovedToReview) {
        toast.info("All checklist items checked — moved to Review");
      }
    },
  });

  const commentMutation = useMutation({
    mutationFn: (body: string) =>
      api.post(`/workspaces/${wid}/tasks/${taskId}/comments`, { body }),
    onSuccess: () => {
      setCommentBody("");
      invalidateAll();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const uploadMutation = useMutation({
    mutationFn: (file: File) => {
      const fd = new FormData();
      fd.append("file", file);
      return api.post(`/workspaces/${wid}/tasks/${taskId}/attachments`, fd);
    },
    onSuccess: () => {
      invalidateAll();
      toast.success("File attached");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const addLinkMutation = useMutation({
    mutationFn: () => {
      const normalized =
        linkUrl.trim().startsWith("http://") || linkUrl.trim().startsWith("https://")
          ? linkUrl.trim()
          : `https://${linkUrl.trim()}`;
      return api.post(`/workspaces/${wid}/tasks/${taskId}/links`, {
        url: normalized,
        title: linkTitle.trim() || undefined,
      });
    },
    onSuccess: () => {
      setLinkUrl("");
      setLinkTitle("");
      invalidateAll();
      toast.success("Link added");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteLinkMutation = useMutation({
    mutationFn: (lid: string) => api.delete(`/workspaces/${wid}/tasks/${taskId}/links/${lid}`),
    onSuccess: () => {
      invalidateAll();
      toast.success("Link removed");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const addDepMutation = useMutation({
    mutationFn: () =>
      api.post(`/workspaces/${wid}/tasks/${taskId}/dependencies`, {
        dependsOnTaskId: depTaskId,
      }),
    onSuccess: () => {
      setDepTaskId("");
      invalidateAll();
      toast.success("Dependency added");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteDepMutation = useMutation({
    mutationFn: (did: string) =>
      api.delete(`/workspaces/${wid}/tasks/${taskId}/dependencies/${did}`),
    onSuccess: () => {
      invalidateAll();
      toast.success("Dependency removed");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: () => api.delete(`/workspaces/${wid}/tasks/${taskId}`),
    onSuccess: () => {
      invalidateAll();
      toast.success("Task deleted");
      onClose();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  if (!taskId) return null;

  const doneCount = task ? task.subtasks.filter((s) => s.isCompleted).length : 0;
  const totalCount = task ? task.subtasks.length : 0;
  const progressPct = totalCount ? Math.round((doneCount / totalCount) * 100) : 0;

  const tabs: { id: DrawerTab; label: string; count?: number; icon: IconSvgElement }[] = [
    { id: "checklist", label: "Checklist", count: totalCount, icon: CheckListIcon },
    { id: "comments", label: "Chat", count: task?.comments.length ?? 0, icon: Comment01Icon },
    {
      id: "files",
      label: "Links",
      count: (task?.links.length ?? 0) + (task?.attachments.length ?? 0),
      icon: Attachment01Icon,
    },
    {
      id: "deps",
      label: "Deps",
      count: (task?.blockedBy.length ?? 0) + (task?.blocking.length ?? 0),
      icon: GitBranchIcon,
    },
    ...(isTeam ? [{ id: "review" as const, label: "Review", icon: Shield01Icon }] : []),
    { id: "activity", label: "Activity", icon: Activity01Icon },
  ];

  return (
    <TooltipProvider delayDuration={120} skipDelayDuration={200}>
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="fixed inset-0 bg-black/15" onClick={onClose} />
      <aside className="relative z-10 m-[5px] flex h-[calc(100vh-10px)] w-[calc(100%-10px)] max-w-[460px] flex-col overflow-hidden rounded-[16px] border border-[#e5e7eb] bg-white shadow-none dark:border-[#24242a] dark:bg-[#111114]">
        {/* Compact Top Header */}
        <div className="flex h-[48px] shrink-0 items-center justify-between border-b border-[#eceef1] px-4 dark:border-[#232327]">
          <div className="flex min-w-0 items-center gap-2">
            {task && (
              <>
                <span className="shrink-0 rounded-[6px] bg-[#f1f2f4] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#374151] dark:bg-[#1f1f25] dark:text-[#d4d4d8]">
                  {task.code}
                </span>
                <Select
                  value={task.projectId}
                  onValueChange={(nextPid) => {
                    if (nextPid !== task.projectId) {
                      updateMutation.mutate({ projectId: nextPid });
                    }
                  }}
                  disabled={!can("tasks:edit_own") || spaces.length < 2}
                >
                  <SelectTrigger className="h-7 w-auto max-w-[180px] gap-1.5 rounded-[7px] border-transparent bg-transparent px-2 text-[12px] text-[#52525b] hover:border-[#e5e7eb] hover:bg-[#f9f9f8] dark:text-[#a1a1aa] dark:hover:border-[#27272c] dark:hover:bg-[#17171b]">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span
                        className="h-2 w-2 shrink-0 rounded-[3px]"
                        style={{ backgroundColor: task.project.color }}
                      />
                      <span className="truncate">{task.project.name}</span>
                    </div>
                  </SelectTrigger>
                  <SelectContent>
                    {spaces
                      .filter((s) => s.status !== "ARCHIVED" || s.id === task.projectId)
                      .map((s) => (
                        <SelectItem key={s.id} value={s.id} className="text-[12px]">
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className="h-2 w-2 rounded-[3px]"
                              style={{ backgroundColor: s.color }}
                            />
                            {s.name}
                          </span>
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {task && (
              <ActionTooltip
                label={copiedTaskLink ? "Copied" : "Copy task link"}
                side="bottom"
              >
                <button
                  type="button"
                  aria-label="Copy task link"
                  onClick={() => {
                    const url = `${window.location.origin}/app/tasks?project=${encodeURIComponent(
                      task.projectId
                    )}&task=${encodeURIComponent(task.id)}`;
                    void copyToClipboard(url).then((ok) => {
                      if (!ok) {
                        toast.error("Could not copy task link");
                        return;
                      }
                      setCopiedTaskLink(true);
                      toast.success("Task link copied");
                      window.setTimeout(() => setCopiedTaskLink(false), 1600);
                    });
                  }}
                  className="flex h-7 w-7 items-center justify-center rounded-[7px] text-[#71717a] transition hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:hover:bg-[#1e1e24] dark:hover:text-white"
                >
                  <HIcon icon={copiedTaskLink ? Tick02Icon : Copy01Icon} size={14} />
                </button>
              </ActionTooltip>
            )}
            {can("tasks:delete_any") && task && (
              <ActionTooltip label="Delete task" side="bottom">
                <button
                  type="button"
                  aria-label="Delete task"
                  onClick={() => {
                    if (confirm(`Delete "${task.title}"?`)) deleteMutation.mutate();
                  }}
                  className="flex h-7 w-7 items-center justify-center rounded-[7px] text-[#71717a] transition hover:bg-[#f2f3f5] hover:text-rose-600 dark:hover:bg-[#1e1e24]"
                >
                  <HIcon icon={Delete01Icon} size={15} />
                </button>
              </ActionTooltip>
            )}
            <ActionTooltip label="Close" side="bottom">
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="flex h-7 w-7 items-center justify-center rounded-[7px] text-[#71717a] transition hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:hover:bg-[#1e1e24] dark:hover:text-white"
              >
                <HIcon icon={Cancel01Icon} size={15} />
              </button>
            </ActionTooltip>
          </div>
        </div>

        {/* Fixed Compact Details Area (zero outer scroll) */}
        {isLoading || !task ? (
          <div className="flex flex-1 items-center justify-center text-[12.5px] text-[#8b8f98]">
            Loading task...
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col">
            {/* Title + Description */}
            <div className="shrink-0 space-y-2.5 px-4 pt-3.5 pb-3">
              <div>
                <h2 className="line-clamp-2 text-[16px] font-semibold leading-snug tracking-[-0.015em] text-[#0f172a] dark:text-white">
                  {task.title}
                </h2>
                {task.description && (
                  <p className="mt-1 line-clamp-2 whitespace-pre-wrap text-[12px] leading-[1.45] text-[#6b7280] dark:text-[#9ca3af]">
                    {task.description}
                  </p>
                )}
              </div>

              {/* Compact 2x2 Meta Box */}
              <div className="grid grid-cols-2 gap-2.5 rounded-[12px] border border-[#eceef1] bg-[#f9f9f8] p-2.5 dark:border-[#232327] dark:bg-[#15151a]">
                <div>
                  <span className="mb-1 block text-[10.5px] font-medium text-[#8b8f98]">
                    Status
                  </span>
                  <Select
                    value={task.status}
                    onValueChange={(v) => updateMutation.mutate({ status: v as TaskStatus })}
                    disabled={!can("tasks:edit_own")}
                  >
                    <SelectTrigger className="h-8 rounded-[8px] bg-white px-2.5 text-[12px] dark:bg-[#111114]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {TASK_STATUSES.map((s) => (
                        <SelectItem key={s} value={s} className="text-[12.5px]">
                          {STATUS_LABELS[s]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <span className="mb-1 block text-[10.5px] font-medium text-[#8b8f98]">
                    Priority
                  </span>
                  <Select
                    value={task.priority}
                    onValueChange={(v) => updateMutation.mutate({ priority: v as TaskPriority })}
                    disabled={!can("tasks:edit_own")}
                  >
                    <SelectTrigger className="h-8 rounded-[8px] bg-white px-2.5 text-[12px] dark:bg-[#111114]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {TASK_PRIORITIES.map((p) => (
                        <SelectItem key={p} value={p} className="text-[12.5px]">
                          <span className="inline-flex items-center gap-1.5">
                            <HIcon icon={Flag02Icon} size={12} className={PRIORITY_UI[p].color} />
                            {PRIORITY_UI[p].label}
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <span className="mb-1 block text-[10.5px] font-medium text-[#8b8f98]">
                    Due date
                  </span>
                  <DatePicker
                    value={task.dueDate ? task.dueDate.slice(0, 10) : ""}
                    onChange={(iso) => updateMutation.mutate({ dueDate: iso || null })}
                    className="h-8 rounded-[8px]"
                  />
                </div>

                {isTeam ? (
                  <div>
                    <span className="mb-1 block text-[10.5px] font-medium text-[#8b8f98]">
                      Assigned for
                    </span>
                    <Select
                      value={task.assignee?.id || ""}
                      onValueChange={(v) => updateMutation.mutate({ assigneeId: v })}
                      disabled={!can("tasks:assign_any")}
                    >
                      <SelectTrigger className="h-8 rounded-[8px] bg-white px-2 text-[12px] dark:bg-[#111114]">
                        <div className="flex min-w-0 items-center gap-1.5">
                          {task.assignee ? (
                            <>
                              <UserAvatar user={task.assignee} size="xs" className="h-4 w-4" />
                              <span className="truncate">{task.assignee.name}</span>
                            </>
                          ) : (
                            <span className="text-[#9ca3af]">Unassigned</span>
                          )}
                        </div>
                      </SelectTrigger>
                      <SelectContent>
                        {members.map((m) => (
                          <SelectItem key={m.userId} value={m.userId} className="text-[12.5px]">
                            <div className="flex items-center gap-2">
                              <UserAvatar user={m.user} size="xs" className="h-5 w-5" />
                              <span>{m.user.name}</span>
                            </div>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : (
                  <div>
                    <span className="mb-1 block text-[10.5px] font-medium text-[#8b8f98]">
                      Progress
                    </span>
                    <div className="flex h-8 flex-col justify-center rounded-[8px] border border-[#e2e5ea] bg-white px-2.5 dark:border-[#27272c] dark:bg-[#111114]">
                      <div className="mb-1 flex items-center justify-between text-[10.5px] text-[#52525b] dark:text-[#a1a1aa]">
                        <span>{progressPct}%</span>
                        <span className="tabular-nums">
                          {doneCount}/{totalCount}
                        </span>
                      </div>
                      <div className="h-[3px] w-full overflow-hidden rounded-full bg-[#eceef2] dark:bg-[#24242b]">
                        <div
                          className="h-full rounded-full bg-[#0b6ef6] transition-all"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {milestones.length > 0 && (
                <div className="flex items-center justify-between gap-2 rounded-[10px] border border-[#eceef1] bg-[#f9f9f8] px-2.5 py-1.5 dark:border-[#232327] dark:bg-[#15151a]">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#71717a]">
                    <HIcon icon={Target02Icon} size={12} />
                    Milestone
                  </span>
                  <Select
                    value={task.milestoneId || "NONE"}
                    onValueChange={(v) =>
                      updateMutation.mutate({ milestoneId: v === "NONE" ? null : v })
                    }
                    disabled={!can("tasks:edit_own")}
                  >
                    <SelectTrigger className="h-7 w-[190px] rounded-[7px] bg-white px-2 text-[11.5px] dark:bg-[#111114]">
                      <SelectValue placeholder="None" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="NONE" className="text-[12px]">
                        No milestone
                      </SelectItem>
                      {milestones.map((m) => (
                        <SelectItem key={m.id} value={m.id} className="text-[12px]">
                          {m.title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            {/* Compact Underline Tabs (eliminates long vertical scroll) */}
            <div className="flex shrink-0 items-center gap-1 border-y border-[#eceef1] px-3 dark:border-[#232327]">
              {tabs.map((item) => {
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={cn(
                      "relative flex items-center gap-1 px-2 py-2.5 text-[12px] font-medium transition-colors",
                      active
                        ? "text-[#0f172a] dark:text-white"
                        : "text-[#71717a] hover:text-[#0f172a] dark:text-[#8e8e96] dark:hover:text-white"
                    )}
                  >
                    <HIcon icon={item.icon} size={13} />
                    <span>{item.label}</span>
                    {item.count !== undefined && (
                      <span className="text-[10.5px] tabular-nums text-[#9ca3af]">
                        {item.count}
                      </span>
                    )}
                    {active && (
                      <span className="absolute bottom-[-1px] left-0 right-0 h-[2px] rounded-full bg-[#0f172a] dark:bg-white" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Active Tab Body (fills remaining fixed drawer height cleanly) */}
            <div className="flex min-h-0 flex-1 flex-col p-4">
              {tab === "checklist" && (
                <div className="flex min-h-0 flex-1 flex-col gap-2.5">
                  <div className="shrink-0 space-y-1">
                    <div className="flex items-center justify-between text-[11.5px]">
                      <span className="text-[#52525b] dark:text-[#a1a1aa]">Completion</span>
                      <span className="font-medium tabular-nums text-[#374151] dark:text-[#d4d4d8]">
                        {doneCount}/{totalCount}
                      </span>
                    </div>
                    <div className="h-[4px] w-full overflow-hidden rounded-full bg-[#eceef2] dark:bg-[#24242b]">
                      <div
                        className="h-full rounded-full bg-[#0b6ef6] transition-all"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5">
                    {task.subtasks.map((s) => (
                      <label
                        key={s.id}
                        className="flex cursor-pointer items-center gap-2.5 rounded-[9px] border border-[#eceef1] bg-white px-2.5 py-2 text-[12.5px] transition hover:bg-[#fafafa] dark:border-[#232327] dark:bg-[#15151a] dark:hover:bg-[#1a1a20]"
                      >
                        <Checkbox
                          checked={s.isCompleted}
                          onCheckedChange={(checked) =>
                            toggleSubtaskMutation.mutate({
                              sid: s.id,
                              isCompleted: Boolean(checked),
                            })
                          }
                          className="h-3.5 w-3.5"
                        />
                        <span
                          className={cn(
                            "flex-1 truncate",
                            s.isCompleted && "text-[#9ca3af] line-through"
                          )}
                        >
                          {s.title}
                        </span>
                      </label>
                    ))}
                    {!task.subtasks.length && (
                      <p className="py-8 text-center text-[12px] text-[#9ca3af]">
                        No checklist items yet.
                      </p>
                    )}
                  </div>

                  {can("tasks:edit_own") && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!subtaskTitle.trim()) return;
                        addSubtaskMutation.mutate(subtaskTitle.trim());
                      }}
                      className="flex shrink-0 gap-1.5 pt-1"
                    >
                      <input
                        value={subtaskTitle}
                        onChange={(e) => setSubtaskTitle(e.target.value)}
                        placeholder="Add checklist step..."
                        className="h-8 flex-1 rounded-[8px] border border-[#e2e5ea] bg-white px-2.5 text-[12px] outline-none placeholder:text-[#a3aab5] focus:border-[#a1a1aa] focus:ring-1 focus:ring-[#a1a1aa]/30 dark:border-[#27272c] dark:bg-[#17171b] dark:text-white"
                      />
                      <button
                        type="submit"
                        disabled={addSubtaskMutation.isPending}
                        className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-dashed border-[#cbd2dc] bg-white px-2.5 text-[11.5px] font-medium text-[#374151] transition hover:border-[#9ca3af] dark:border-[#32323a] dark:bg-[#111114] dark:text-[#d4d4d8]"
                      >
                        <HIcon icon={AddCircleIcon} size={13} />
                        Add
                      </button>
                    </form>
                  )}
                </div>
              )}

              {tab === "comments" && (
                <div className="flex min-h-0 flex-1 flex-col gap-2.5">
                  <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-0.5">
                    {task.comments.map((c) => (
                      <div key={c.id} className="flex gap-2">
                        <UserAvatar user={c.author} size="xs" />
                        <div className="min-w-0 flex-1 rounded-[10px] border border-[#eceef1] bg-[#f9f9f8] px-3 py-2 dark:border-[#232327] dark:bg-[#16161b]">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-[11.5px] font-semibold text-[#0f172a] dark:text-white">
                              {c.author.name}
                            </span>
                            <span className="shrink-0 text-[10px] text-[#9ca3af]">
                              {timeAgo(c.createdAt)}
                            </span>
                          </div>
                          <p className="mt-0.5 whitespace-pre-wrap text-[12px] leading-[1.45] text-[#374151] dark:text-[#d4d4d8]">
                            {c.body}
                          </p>
                        </div>
                      </div>
                    ))}
                    {!task.comments.length && (
                      <p className="py-8 text-center text-[12px] text-[#9ca3af]">
                        No messages yet. Start the thread below.
                      </p>
                    )}
                  </div>

                  {can("chat:send") && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!commentBody.trim()) return;
                        commentMutation.mutate(commentBody.trim());
                      }}
                      className="flex shrink-0 gap-1.5 pt-1"
                    >
                      <input
                        value={commentBody}
                        onChange={(e) => setCommentBody(e.target.value)}
                        placeholder="Write a comment..."
                        className="h-8 flex-1 rounded-[8px] border border-[#e2e5ea] bg-white px-2.5 text-[12px] outline-none placeholder:text-[#a3aab5] focus:border-[#a1a1aa] focus:ring-1 focus:ring-[#a1a1aa]/30 dark:border-[#27272c] dark:bg-[#17171b] dark:text-white"
                      />
                      <button
                        type="submit"
                        disabled={commentMutation.isPending}
                        aria-label="Send comment"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-[#111113] text-white transition hover:bg-[#27272a] disabled:opacity-50 dark:bg-white dark:text-[#0a0a0a]"
                      >
                        <HIcon icon={SentIcon} size={13} />
                      </button>
                    </form>
                  )}
                </div>
              )}

              {tab === "files" && (
                <div className="flex min-h-0 flex-1 flex-col gap-2.5">
                  <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-0.5">
                    {task.links.length > 0 && (
                      <div className="space-y-1.5">
                        {task.links.map((l) => (
                          <div
                            key={l.id}
                            className="flex items-center justify-between gap-2 rounded-[9px] border border-[#eceef1] bg-white px-3 py-2 dark:border-[#232327] dark:bg-[#15151a]"
                          >
                            <a
                              href={l.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex min-w-0 flex-1 items-center gap-2 text-left"
                            >
                              <HIcon icon={Link01Icon} size={13} className="shrink-0 text-[#71717a]" />
                              <div className="min-w-0">
                                <p className="truncate text-[12px] font-medium text-[#0f172a] hover:underline dark:text-white">
                                  {l.title}
                                </p>
                                <p className="truncate text-[10.5px] text-[#8b8f98]">{l.url}</p>
                              </div>
                            </a>
                            <div className="flex shrink-0 items-center gap-0.5">
                              <a
                                href={l.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Open link"
                                className="flex h-6 w-6 items-center justify-center rounded-[6px] text-[#71717a] hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:hover:bg-[#232329]"
                              >
                                <HIcon icon={LinkSquare01Icon} size={13} />
                              </a>
                              {can("tasks:edit_own") && (
                                <button
                                  type="button"
                                  onClick={() => deleteLinkMutation.mutate(l.id)}
                                  title="Remove link"
                                  className="flex h-6 w-6 items-center justify-center rounded-[6px] text-[#71717a] hover:bg-[#f2f3f5] hover:text-rose-600 dark:hover:bg-[#232329]"
                                >
                                  <HIcon icon={Delete01Icon} size={12} />
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {task.attachments.map((a) => (
                      <div
                        key={a.id}
                        className="flex items-center justify-between gap-2 rounded-[9px] border border-[#eceef1] bg-white px-3 py-2 dark:border-[#232327] dark:bg-[#15151a]"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-[12px] font-medium text-[#0f172a] dark:text-white">
                            {a.fileName}
                          </p>
                          <p className="text-[10.5px] text-[#8b8f98]">
                            {formatBytes(a.sizeBytes)} · {a.uploadedBy.name}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const token = getAccessToken();
                              const resp = await fetch(
                                api.downloadUrl(
                                  `/workspaces/${wid}/attachments/${a.id}/download`
                                ),
                                {
                                  headers: token ? { Authorization: `Bearer ${token}` } : {},
                                  credentials: "include",
                                }
                              );
                              if (!resp.ok) throw new Error("Download failed");
                              const blob = await resp.blob();
                              const url = URL.createObjectURL(blob);
                              const link = document.createElement("a");
                              link.href = url;
                              link.download = a.fileName;
                              link.click();
                              URL.revokeObjectURL(url);
                            } catch (err) {
                              toast.error(err instanceof Error ? err.message : "Download failed");
                            }
                          }}
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] text-[#52525b] transition hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:bg-[#232329]"
                          title="Download"
                        >
                          <HIcon icon={Download01Icon} size={14} />
                        </button>
                      </div>
                    ))}
                    {!task.links.length && !task.attachments.length && (
                      <p className="py-8 text-center text-[12px] text-[#9ca3af]">
                        No links or files attached yet.
                      </p>
                    )}
                  </div>

                  {can("tasks:edit_own") && (
                    <div className="shrink-0 space-y-1.5 pt-1">
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (!linkUrl.trim()) return;
                          addLinkMutation.mutate();
                        }}
                        className="flex gap-1.5"
                      >
                        <input
                          value={linkUrl}
                          onChange={(e) => setLinkUrl(e.target.value)}
                          placeholder="Paste link (https://...)"
                          className="h-8 flex-1 rounded-[8px] border border-[#e2e5ea] bg-white px-2.5 text-[12px] outline-none placeholder:text-[#a3aab5] focus:border-[#a1a1aa] focus:ring-1 focus:ring-[#a1a1aa]/30 dark:border-[#27272c] dark:bg-[#17171b] dark:text-white"
                        />
                        <input
                          value={linkTitle}
                          onChange={(e) => setLinkTitle(e.target.value)}
                          placeholder="Label"
                          className="h-8 w-24 rounded-[8px] border border-[#e2e5ea] bg-white px-2 text-[12px] outline-none placeholder:text-[#a3aab5] focus:border-[#a1a1aa] focus:ring-1 focus:ring-[#a1a1aa]/30 dark:border-[#27272c] dark:bg-[#17171b] dark:text-white"
                        />
                        <button
                          type="submit"
                          disabled={addLinkMutation.isPending}
                          className="inline-flex h-8 shrink-0 items-center rounded-[8px] bg-[#111113] px-2.5 text-[11.5px] font-medium text-white transition hover:bg-[#27272a] disabled:opacity-50 dark:bg-white dark:text-[#0a0a0a]"
                        >
                          Add
                        </button>
                      </form>
                      <input
                        ref={fileRef}
                        type="file"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) uploadMutation.mutate(f);
                          e.target.value = "";
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => fileRef.current?.click()}
                        disabled={uploadMutation.isPending}
                        className="flex h-8 w-full items-center justify-center gap-1.5 rounded-[8px] border border-dashed border-[#cbd2dc] bg-white text-[12px] font-medium text-[#374151] transition hover:border-[#9ca3af] hover:bg-[#fafafa] dark:border-[#32323a] dark:bg-transparent dark:text-[#d4d4d8]"
                      >
                        <HIcon icon={Upload01Icon} size={13} />
                        {uploadMutation.isPending ? "Uploading..." : "Attach file"}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {tab === "review" && isTeam && (
                <div className="space-y-3">
                  <div className="rounded-[12px] border border-[#eceef1] bg-[#f9f9f8] p-3 dark:border-[#232327] dark:bg-[#16161b]">
                    <p className="text-[12px] font-medium text-[#0f172a] dark:text-white">
                      Team lead review
                    </p>
                    <p className="mt-0.5 text-[11.5px] text-[#71717a] dark:text-[#9ca3af]">
                      {task.reviewNote
                        ? `Latest note: ${task.reviewNote}`
                        : "Submit work for approval or record requested changes."}
                    </p>
                  </div>

                  <textarea
                    value={reviewNote}
                    onChange={(e) => setReviewNote(e.target.value)}
                    rows={3}
                    placeholder={
                      can("tasks:review") && task.status === "IN_REVIEW"
                        ? "Approval note or requested changes..."
                        : "Optional handoff note..."
                    }
                    className="w-full resize-none rounded-[9px] border border-[#e2e5ea] bg-white px-3 py-2 text-[12px] outline-none placeholder:text-[#a3aab5] focus:border-[#a1a1aa] focus:ring-1 focus:ring-[#a1a1aa]/30 dark:border-[#27272c] dark:bg-[#17171b] dark:text-white"
                  />

                  <div className="flex flex-wrap gap-2">
                    {can("tasks:edit_own") &&
                      task.status !== "IN_REVIEW" &&
                      task.status !== "DONE" && (
                        <button
                          type="button"
                          onClick={() => submitReviewMutation.mutate()}
                          disabled={submitReviewMutation.isPending}
                          className="h-8 rounded-[8px] bg-[#111113] px-3.5 text-[12px] font-medium text-white transition hover:bg-[#27272a] disabled:opacity-50 dark:bg-white dark:text-[#0a0a0a]"
                        >
                          Submit for review
                        </button>
                      )}
                    {can("tasks:review") && task.status === "IN_REVIEW" && (
                      <>
                        <button
                          type="button"
                          onClick={() => reviewDecisionMutation.mutate("APPROVE")}
                          disabled={reviewDecisionMutation.isPending}
                          className="inline-flex h-8 items-center gap-1.5 rounded-[8px] bg-[#0b6ef6] px-3.5 text-[12px] font-medium text-white transition hover:bg-[#095bd1] disabled:opacity-50"
                        >
                          <HIcon icon={CheckmarkCircle02Icon} size={13} />
                          Approve &amp; complete
                        </button>
                        <button
                          type="button"
                          onClick={() => reviewDecisionMutation.mutate("CHANGES_REQUESTED")}
                          disabled={reviewDecisionMutation.isPending}
                          className="h-8 rounded-[8px] border border-[#e2e5ea] bg-white px-3 text-[12px] font-medium text-[#374151] transition hover:bg-[#f2f3f5] dark:border-[#2a2a30] dark:bg-[#111114] dark:text-[#d4d4d8]"
                        >
                          Request changes
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}

              {tab === "deps" && (
                <div className="flex min-h-0 flex-1 flex-col gap-3">
                  <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-0.5">
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-medium text-[#8b8f98]">
                        Blocked by ({task.blockedBy.length})
                      </p>
                      {task.blockedBy.map((d) => (
                        <div
                          key={d.id}
                          className="flex items-center justify-between gap-2 rounded-[9px] border border-[#eceef1] bg-white px-2.5 py-2 dark:border-[#232327] dark:bg-[#15151a]"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="shrink-0 font-mono text-[10.5px] font-semibold text-[#b91c1c]">
                              {d.code}
                            </span>
                            <span className="truncate text-[12px] text-[#374151] dark:text-[#d4d4d8]">
                              {d.title}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <span className="text-[10.5px] text-[#8b8f98]">
                              {STATUS_LABELS[d.status]}
                            </span>
                            {can("tasks:edit_own") && (
                              <button
                                type="button"
                                onClick={() => deleteDepMutation.mutate(d.id)}
                                className="flex h-5 w-5 items-center justify-center rounded text-[#71717a] hover:bg-[#f2f3f5] hover:text-rose-600"
                              >
                                <HIcon icon={Cancel01Icon} size={11} />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                      {task.blockedBy.length === 0 && (
                        <p className="text-[11.5px] text-[#9ca3af]">No blockers.</p>
                      )}
                    </div>

                    <div className="space-y-1.5 border-t border-[#eceef1] pt-2.5 dark:border-[#232327]">
                      <p className="text-[11px] font-medium text-[#8b8f98]">
                        Blocking ({task.blocking.length})
                      </p>
                      {task.blocking.map((d) => (
                        <div
                          key={d.id}
                          className="flex items-center justify-between gap-2 rounded-[9px] border border-[#eceef1] bg-[#fafafa] px-2.5 py-2 dark:border-[#232327] dark:bg-[#16161b]"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="shrink-0 font-mono text-[10.5px] font-semibold text-[#52525b]">
                              {d.code}
                            </span>
                            <span className="truncate text-[12px] text-[#374151] dark:text-[#d4d4d8]">
                              {d.title}
                            </span>
                          </div>
                          <span className="shrink-0 text-[10.5px] text-[#8b8f98]">
                            {STATUS_LABELS[d.status]}
                          </span>
                        </div>
                      ))}
                      {task.blocking.length === 0 && (
                        <p className="text-[11.5px] text-[#9ca3af]">Not blocking other tasks.</p>
                      )}
                    </div>
                  </div>

                  {can("tasks:edit_own") && (
                    <div className="flex shrink-0 gap-1.5 pt-1">
                      <Select value={depTaskId} onValueChange={setDepTaskId}>
                        <SelectTrigger className="h-8 flex-1 text-[12px]">
                          <SelectValue placeholder="Mark blocked by task..." />
                        </SelectTrigger>
                        <SelectContent>
                          {workspaceTasks
                            .filter(
                              (t) =>
                                t.id !== task.id &&
                                !task.blockedBy.some((b) => b.taskId === t.id)
                            )
                            .map((t) => (
                              <SelectItem key={t.id} value={t.id} className="text-[12px]">
                                {t.code} · {t.title}
                              </SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                      <button
                        type="button"
                        disabled={!depTaskId || addDepMutation.isPending}
                        onClick={() => addDepMutation.mutate()}
                        className="h-8 shrink-0 rounded-[8px] bg-[#111113] px-3 text-[11.5px] font-medium text-white disabled:opacity-50 dark:bg-white dark:text-[#0a0a0a]"
                      >
                        Add
                      </button>
                    </div>
                  )}
                </div>
              )}

              {tab === "activity" && (
                <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-0.5">
                  {task.activities.map((a) => (
                    <div
                      key={a.id}
                      className="flex items-start gap-2.5 border-b border-[#f1f3f5] pb-2.5 last:border-b-0 dark:border-[#1e1e23]"
                    >
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#cbd2dc] dark:bg-[#3f3f46]" />
                      <div className="min-w-0 flex-1">
                        <p className="text-[12px] text-[#374151] dark:text-[#d4d4d8]">
                          {a.summary}
                        </p>
                        <span className="text-[10.5px] text-[#9ca3af]">
                          {timeAgo(a.createdAt)}
                        </span>
                      </div>
                    </div>
                  ))}
                  {!task.activities.length && (
                    <p className="py-8 text-center text-[12px] text-[#9ca3af]">
                      No activity recorded yet.
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </aside>
    </div>
    </TooltipProvider>
  );
}
