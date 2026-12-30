import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  Calendar01Icon,
  Copy01Icon,
  Flag02Icon,
  Tag01Icon,
  Tick02Icon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  type ProjectDTO,
  type TaskDTO,
  type TaskPriority,
  type TaskStatus,
  type WorkspaceMemberDTO,
} from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { DateRangePicker } from "@/components/ui/date-picker";
import { TimePicker } from "@/components/ui/time-picker";
import { ActionTooltip, TooltipProvider } from "@/components/ui/tooltip";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/primitives";
import { UserAvatar } from "@/components/shared";
import {
  TaskDraftAttachments,
  copyToClipboard,
  uploadTaskDrafts,
  type DraftLink,
} from "@/components/tasks/TaskDraftAttachments";

const STATUS_LABELS: Record<TaskStatus, string> = {
  BACKLOG: "Backlog",
  TODO: "To Do",
  IN_PROGRESS: "In Progress",
  IN_REVIEW: "Review",
  BLOCKED: "Blocked",
  DONE: "Completed",
};

const PRIORITY_META: Record<TaskPriority, { label: string; dot: string }> = {
  LOW: { label: "Low", dot: "text-[#16a34a]" },
  MEDIUM: { label: "Medium", dot: "text-[#eab308]" },
  HIGH: { label: "High", dot: "text-[#f97316]" },
  URGENT: { label: "Urgent", dot: "text-[#dc2626]" },
};

function HIcon({
  icon,
  size = 13,
  className,
}: {
  icon: IconSvgElement;
  size?: number;
  className?: string;
}) {
  return <HugeiconsIcon icon={icon} size={size} strokeWidth={1.7} className={className} />;
}

export function QuickTaskModal({
  open,
  onOpenChange,
  defaultProjectId,
  defaultDueDate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultProjectId?: string;
  defaultDueDate?: string;
}) {
  const { activeWorkspace, user, can } = useAuth();
  const qc = useQueryClient();
  const wid = activeWorkspace?.workspaceId;
  const isTeam = activeWorkspace?.type === "TEAM";
  const canAssignAny = can("tasks:assign_any");

  const { data: projects = [] } = useQuery({
    queryKey: ["projects", wid],
    queryFn: () => api.get<ProjectDTO[]>(`/workspaces/${wid}/projects`),
    enabled: Boolean(wid && open),
  });

  const { data: members = [] } = useQuery({
    queryKey: ["members", wid],
    queryFn: () => api.get<WorkspaceMemberDTO[]>(`/workspaces/${wid}/members`),
    enabled: Boolean(wid && open && isTeam),
  });

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [projectId, setProjectId] = useState("");
  const [status, setStatus] = useState<TaskStatus>("TODO");
  const [priority, setPriority] = useState<TaskPriority>("MEDIUM");
  const [assigneeId, setAssigneeId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [dueTime, setDueTime] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [links, setLinks] = useState<DraftLink[]>([]);
  const [copiedBoard, setCopiedBoard] = useState(false);

  const prevOpenRef = useRef(false);

  useEffect(() => {
    if (open && !prevOpenRef.current) {
      setTitle("");
      setDescription("");
      setStatus("TODO");
      setPriority("MEDIUM");
      setStartDate(defaultDueDate || "");
      setDueDate(defaultDueDate || "");
      setDueTime("");
      setTagsText("");
      setFiles([]);
      setLinks([]);
      setCopiedBoard(false);
      setAssigneeId(user?.id || "");
      setProjectId(defaultProjectId || projects[0]?.id || "");
    }
    prevOpenRef.current = open;
  }, [open, defaultProjectId, defaultDueDate, user?.id, projects]);

  useEffect(() => {
    if (open && !projectId && projects.length > 0) {
      setProjectId(defaultProjectId || projects[0].id);
    }
  }, [open, projectId, defaultProjectId, projects]);

  const mutation = useMutation({
    mutationFn: async () => {
      if (!projectId) throw new Error("Create a project first before adding tasks.");
      const created = await api.post<TaskDTO>(`/workspaces/${wid}/tasks`, {
        projectId,
        title: title.trim(),
        description: description.trim() || undefined,
        status,
        priority,
        assigneeId: isTeam && canAssignAny ? assigneeId || user?.id : user?.id,
        startDate: startDate || null,
        dueDate: dueDate || null,
        dueTime: dueTime || null,
        tags: tagsText
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
      });

      const { failedFiles, failedLinks } = await uploadTaskDrafts(
        wid!,
        created.id,
        files,
        links
      );
      return { created, failedFiles, failedLinks };
    },
    onSuccess: ({ created, failedFiles, failedLinks }) => {
      const taskUrl = `${window.location.origin}/app/tasks?project=${encodeURIComponent(
        created.projectId
      )}&task=${encodeURIComponent(created.id)}`;
      if (failedFiles || failedLinks) {
        toast.warning(
          `Task created (${failedFiles} file(s), ${failedLinks} link(s) failed)`
        );
      } else {
        toast.success(`Created ${created.code}`, {
          action: {
            label: "Copy link",
            onClick: () => {
              void copyToClipboard(taskUrl).then((ok) => {
                if (ok) toast.success("Task link copied");
              });
            },
          },
        });
      }
      qc.invalidateQueries({ queryKey: ["tasks", wid] });
      qc.invalidateQueries({ queryKey: ["projects", wid] });
      qc.invalidateQueries({ queryKey: ["dashboard", wid] });
      qc.invalidateQueries({ queryKey: ["calendar", wid] });
      onOpenChange(false);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const handleCopyBoardLink = async () => {
    const pid = projectId || projects[0]?.id;
    const url = pid
      ? `${window.location.origin}/app/tasks?project=${encodeURIComponent(pid)}`
      : `${window.location.origin}/app/tasks`;
    const ok = await copyToClipboard(url);
    if (!ok) {
      toast.error("Could not copy link");
      return;
    }
    setCopiedBoard(true);
    toast.success("Board link copied");
    window.setTimeout(() => setCopiedBoard(false), 1600);
  };

  const selectedMember = members.find((m) => m.userId === assigneeId)?.user ?? user;

  return (
    <TooltipProvider delayDuration={120} skipDelayDuration={200}>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="w-[calc(100%-2rem)] max-w-[700px] gap-0 overflow-hidden rounded-[16px] border border-[#e5e7eb] bg-white p-0 shadow-none dark:border-[#26262c] dark:bg-[#111114]">
          {/* Compact header */}
          <div className="flex h-12 items-center justify-between border-b border-[#eceef1] pl-5 pr-12 dark:border-[#232327]">
            <div className="flex min-w-0 items-center gap-2">
              <DialogTitle className="text-[14.5px] font-semibold tracking-[-0.01em] text-[#0f172a] dark:text-white">
                New task
              </DialogTitle>
              <span className="rounded-full bg-[#f2f3f5] px-2 py-0.5 text-[10.5px] font-medium text-[#52525b] dark:bg-[#1e1e24] dark:text-[#d4d4d8]">
                {STATUS_LABELS[status]}
              </span>
            </div>
            <ActionTooltip label={copiedBoard ? "Copied" : "Copy board link"} side="left">
              <button
                type="button"
                aria-label="Copy board link"
                onClick={() => void handleCopyBoardLink()}
                className="flex h-7 w-7 items-center justify-center rounded-[7px] text-[#71717a] transition hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:hover:bg-[#1e1e24] dark:hover:text-white"
              >
                <HIcon icon={copiedBoard ? Tick02Icon : Copy01Icon} size={14} />
              </button>
            </ActionTooltip>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!title.trim() || !projectId) return;
              mutation.mutate();
            }}
          >
            <div className="grid gap-4 p-4 md:grid-cols-12">
              {/* Left: Title, Description, Files & Supporting Docs */}
              <div className="space-y-2.5 md:col-span-7">
                <input
                  autoFocus
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Task title"
                  required
                  className="h-9 w-full rounded-[9px] border border-[#e2e5ea] bg-white px-3 text-[13.5px] font-medium text-[#0f172a] outline-none transition placeholder:font-normal placeholder:text-[#a3aab5] focus:border-[#a1a1aa] focus:ring-1 focus:ring-[#a1a1aa]/30 dark:border-[#27272c] dark:bg-[#17171b] dark:text-white dark:focus:border-[#52525b]"
                />

                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Description, goals, or acceptance notes..."
                  rows={2}
                  className="w-full resize-none rounded-[9px] border border-[#e2e5ea] bg-white px-3 py-2 text-[12px] leading-relaxed text-[#0f172a] outline-none transition placeholder:text-[#a3aab5] focus:border-[#a1a1aa] focus:ring-1 focus:ring-[#a1a1aa]/30 dark:border-[#27272c] dark:bg-[#17171b] dark:text-white dark:focus:border-[#52525b]"
                />

                <TaskDraftAttachments
                  files={files}
                  onFilesChange={setFiles}
                  links={links}
                  onLinksChange={setLinks}
                />
              </div>

              {/* Right: Project, Status, Start→End Date Range, Time, Priority, Assignee, Tags */}
              <div className="space-y-2.5 md:col-span-5">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#71717a] dark:text-[#a1a1aa]">
                      Project
                    </label>
                    <Select value={projectId} onValueChange={setProjectId}>
                      <SelectTrigger className="h-8 text-[12px]">
                        <SelectValue placeholder="Select" />
                      </SelectTrigger>
                      <SelectContent>
                        {projects.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#71717a] dark:text-[#a1a1aa]">
                      Status
                    </label>
                    <Select value={status} onValueChange={(v) => setStatus(v as TaskStatus)}>
                      <SelectTrigger className="h-8 text-[12px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {TASK_STATUSES.map((s) => (
                          <SelectItem key={s} value={s}>
                            {STATUS_LABELS[s]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div>
                  <label className="mb-1 flex items-center gap-1 text-[11px] font-medium text-[#71717a] dark:text-[#a1a1aa]">
                    <HIcon icon={Calendar01Icon} size={11.5} />
                    Start → End date
                  </label>
                  <DateRangePicker
                    startDate={startDate}
                    endDate={dueDate}
                    onChange={(s, e) => {
                      setStartDate(s);
                      setDueDate(e);
                    }}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#71717a] dark:text-[#a1a1aa]">
                      Time
                    </label>
                    <TimePicker
                      value={dueTime}
                      onChange={setDueTime}
                      clearable
                      className="h-8 text-[12px]"
                    />
                  </div>

                  <div>
                    <label className="mb-1 flex items-center gap-1 text-[11px] font-medium text-[#71717a] dark:text-[#a1a1aa]">
                      <HIcon icon={Flag02Icon} size={11.5} />
                      Priority
                    </label>
                    <Select
                      value={priority}
                      onValueChange={(v) => setPriority(v as TaskPriority)}
                    >
                      <SelectTrigger className="h-8 text-[12px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {TASK_PRIORITIES.map((p) => (
                          <SelectItem key={p} value={p}>
                            <span className="inline-flex items-center gap-1.5">
                              <HIcon
                                icon={Flag02Icon}
                                size={12}
                                className={PRIORITY_META[p].dot}
                              />
                              {PRIORITY_META[p].label}
                            </span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {isTeam && (
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#71717a] dark:text-[#a1a1aa]">
                      Assignee
                    </label>
                    <Select
                      value={assigneeId}
                      onValueChange={setAssigneeId}
                      disabled={!canAssignAny}
                    >
                      <SelectTrigger className="h-8 text-[12px]">
                        <div className="flex items-center gap-2 truncate">
                          <UserAvatar user={selectedMember} size="xs" className="h-4 w-4" />
                          <span className="truncate">
                            {selectedMember?.name || "Select member"}
                          </span>
                        </div>
                      </SelectTrigger>
                      <SelectContent>
                        {members.map((m) => (
                          <SelectItem key={m.userId} value={m.userId}>
                            <div className="flex items-center gap-2">
                              <UserAvatar user={m.user} size="xs" className="h-4 w-4" />
                              <span>{m.user.name}</span>
                            </div>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                <div>
                  <label className="mb-1 flex items-center gap-1 text-[11px] font-medium text-[#71717a] dark:text-[#a1a1aa]">
                    <HIcon icon={Tag01Icon} size={11.5} />
                    Tags
                  </label>
                  <input
                    value={tagsText}
                    onChange={(e) => setTagsText(e.target.value)}
                    placeholder="frontend, auth, sprint-1"
                    className="h-8 w-full rounded-[9px] border border-[#e2e5ea] bg-white px-2.5 text-[12px] text-[#0f172a] outline-none placeholder:text-[#a3aab5] focus:border-[#a1a1aa] focus:ring-1 focus:ring-[#a1a1aa]/30 dark:border-[#27272c] dark:bg-[#17171b] dark:text-white dark:focus:border-[#52525b]"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-[#eceef1] bg-[#fafafa] px-4 py-2.5 dark:border-[#232327] dark:bg-[#141418]">
              <span className="text-[11px] text-[#8b8f98]">
                {files.length + links.length > 0
                  ? `${files.length} file(s) · ${links.length} link(s) ready`
                  : canAssignAny
                    ? "Assign to any teammate"
                    : "Assigned to you"}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenChange(false)}
                  className="h-8 rounded-[8px] border border-[#e2e5ea] bg-white px-3 text-[12px] font-medium text-[#374151] transition hover:bg-[#f5f6f8] dark:border-[#2a2a30] dark:bg-[#111114] dark:text-[#d4d4d8]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={mutation.isPending || !projects.length || !title.trim()}
                  className="h-8 rounded-[8px] bg-[#0b6ef6] px-4 text-[12px] font-medium text-white transition hover:bg-[#095bd1] disabled:opacity-55"
                >
                  {mutation.isPending ? "Saving..." : "Create task"}
                </button>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </TooltipProvider>
  );
}
