import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  AddCircleIcon,
  Calendar01Icon,
  Cancel01Icon,
  CheckListIcon,
  Comment01Icon,
  Copy01Icon,
  Flag02Icon,
  Tick02Icon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import {
  TASK_PRIORITIES,
  type ProjectDTO,
  type TaskDTO,
  type TaskPriority,
  type TaskStatus,
  type WorkspaceMemberDTO,
} from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import { Checkbox, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/primitives";
import { DateRangePicker } from "@/components/ui/date-picker";
import { ActionTooltip, TooltipProvider } from "@/components/ui/tooltip";
import { UserAvatar } from "@/components/shared";
import {
  TaskDraftAttachments,
  copyToClipboard,
  uploadTaskDrafts,
  type DraftLink,
} from "@/components/tasks/TaskDraftAttachments";

interface DraftCheckItem {
  id: string;
  title: string;
  isCompleted: boolean;
}

const BOARD_STATUSES: { value: TaskStatus; label: string }[] = [
  { value: "TODO", label: "To Do" },
  { value: "IN_PROGRESS", label: "In Progress" },
  { value: "IN_REVIEW", label: "Review" },
  { value: "DONE", label: "Completed" },
];

const PRIORITY_LABELS: Record<TaskPriority, { label: string; dot: string }> = {
  LOW: { label: "Normal", dot: "text-[#16a34a]" },
  MEDIUM: { label: "Medium", dot: "text-[#eab308]" },
  HIGH: { label: "High", dot: "text-[#ef4444]" },
  URGENT: { label: "Urgent", dot: "text-[#dc2626]" },
};

function HIcon({ icon, size = 14, className }: { icon: IconSvgElement; size?: number; className?: string }) {
  return <HugeiconsIcon icon={icon} size={size} strokeWidth={1.65} className={className} />;
}

export function BoardTaskModal({
  open,
  onOpenChange,
  defaultStatus = "TODO",
  defaultProjectId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultStatus?: TaskStatus;
  defaultProjectId?: string;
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
  const [status, setStatus] = useState<TaskStatus>(defaultStatus);
  const [priority, setPriority] = useState<TaskPriority>("MEDIUM");
  const [startDate, setStartDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [links, setLinks] = useState<DraftLink[]>([]);
  const [copiedBoard, setCopiedBoard] = useState(false);
  const [chatNote, setChatNote] = useState("");
  const [checkInput, setCheckInput] = useState("");
  const [checklist, setChecklist] = useState<DraftCheckItem[]>([]);

  useEffect(() => {
    if (open) {
      setTitle("");
      setDescription("");
      setStatus(defaultStatus);
      setPriority("MEDIUM");
      setStartDate("");
      setDueDate("");
      setFiles([]);
      setLinks([]);
      setCopiedBoard(false);
      setChatNote("");
      setCheckInput("");
      setChecklist([]);
      setAssigneeId(user?.id || "");
      setProjectId(defaultProjectId || "");
    }
  }, [open, defaultStatus, defaultProjectId, user?.id]);

  useEffect(() => {
    if (open && !projectId && projects.length > 0) {
      setProjectId(defaultProjectId || projects[0].id);
    }
  }, [open, projectId, defaultProjectId, projects]);

  const doneCount = checklist.filter((c) => c.isCompleted).length;
  const progressPct = checklist.length ? Math.round((doneCount / checklist.length) * 100) : 0;

  const addChecklistItem = () => {
    const trimmed = checkInput.trim();
    if (!trimmed) return;
    setChecklist((prev) => [
      ...prev,
      { id: `${Date.now()}-${Math.random()}`, title: trimmed, isCompleted: false },
    ]);
    setCheckInput("");
  };

  const createMutation = useMutation({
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
      });

      const { failedFiles, failedLinks } = await uploadTaskDrafts(
        wid!,
        created.id,
        files,
        links
      );

      // Persist checklist subtasks directly to PostgreSQL
      for (const item of checklist) {
        const sub = await api.post<{ id: string }>(
          `/workspaces/${wid}/tasks/${created.id}/subtasks`,
          { title: item.title }
        );
        if (item.isCompleted) {
          await api.patch(`/workspaces/${wid}/tasks/${created.id}/subtasks/${sub.id}`, {
            isCompleted: true,
          });
        }
      }

      // Persist optional initial chat/comment message
      if (chatNote.trim()) {
        await api.post(`/workspaces/${wid}/tasks/${created.id}/comments`, {
          body: chatNote.trim(),
        });
      }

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
      qc.invalidateQueries({ queryKey: ["activities", wid] });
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
      {/* Strictly zero-scroll clean compact modal */}
      <DialogContent className="w-[calc(100%-2rem)] max-w-[700px] gap-0 overflow-hidden rounded-[16px] border border-[#e5e7eb] bg-white p-0 shadow-none dark:border-[#26262c] dark:bg-[#111114]">
        <div className="flex h-12 items-center justify-between border-b border-[#eceef1] pl-5 pr-12 dark:border-[#232327]">
          <div className="flex items-center gap-2.5">
            <DialogTitle className="text-[14.5px] font-semibold tracking-[-0.01em] text-[#0f172a] dark:text-white">
              Create Task
            </DialogTitle>
            <span className="rounded-full bg-[#f2f3f5] px-2 py-0.5 text-[10.5px] font-medium text-[#52525b] dark:bg-[#1e1e24] dark:text-[#d4d4d8]">
              {BOARD_STATUSES.find((s) => s.value === status)?.label ?? status}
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
            if (!title.trim()) return;
            createMutation.mutate();
          }}
        >
          <div className="grid gap-4 p-5 md:grid-cols-12">
            {/* Left Column: Title, Description, Progress Checklist */}
            <div className="space-y-3 md:col-span-7">
              <div>
                <label className="mb-1 block text-[11.5px] font-medium text-[#52525b] dark:text-[#a1a1aa]">
                  Title
                </label>
                <input
                  autoFocus
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Enter task title"
                  required
                  className="h-9 w-full rounded-[9px] border border-[#e2e5ea] bg-white px-3 text-[13px] text-[#0f172a] outline-none transition placeholder:text-[#a3aab5] focus:border-[#a1a1aa] focus:ring-1 focus:ring-[#a1a1aa]/30 dark:border-[#27272c] dark:bg-[#17171b] dark:text-white dark:focus:border-[#52525b]"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11.5px] font-medium text-[#52525b] dark:text-[#a1a1aa]">
                  Description
                </label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Brief goal or acceptance notes"
                  rows={2}
                  className="w-full resize-none rounded-[9px] border border-[#e2e5ea] bg-white px-3 py-2 text-[12.5px] text-[#0f172a] outline-none transition placeholder:text-[#a3aab5] focus:border-[#a1a1aa] focus:ring-1 focus:ring-[#a1a1aa]/30 dark:border-[#27272c] dark:bg-[#17171b] dark:text-white dark:focus:border-[#52525b]"
                />
              </div>

              {/* Checklist / Subtasks for live card progress bar */}
              <div className="rounded-[10px] border border-[#eceef1] bg-[#fafafa] p-3 dark:border-[#232327] dark:bg-[#15151a]">
                <div className="mb-2 flex items-center justify-between text-[11.5px]">
                  <span className="inline-flex items-center gap-1.5 font-medium text-[#374151] dark:text-[#e4e4e7]">
                    <HIcon icon={CheckListIcon} size={13} />
                    Checklist
                  </span>
                  <span className="tabular-nums text-[#71717a]">
                    {doneCount}/{checklist.length}
                  </span>
                </div>
                <div className="mb-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#e5e7eb] dark:bg-[#27272c]">
                  <div
                    className="h-full rounded-full bg-[#0b6ef6] transition-all"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                {checklist.length > 0 && (
                  <div className="mb-2 space-y-1">
                    {checklist.slice(0, 4).map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 rounded-[7px] bg-white px-2 py-1 text-[12px] border border-[#eceef1] dark:border-[#25252b] dark:bg-[#111114]"
                      >
                        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                          <Checkbox
                            checked={item.isCompleted}
                            onCheckedChange={(v) =>
                              setChecklist((prev) =>
                                prev.map((c) =>
                                  c.id === item.id ? { ...c, isCompleted: Boolean(v) } : c
                                )
                              )
                            }
                            className="h-3.5 w-3.5"
                          />
                          <span
                            className={cn(
                              "truncate",
                              item.isCompleted && "line-through text-[#9ca3af]"
                            )}
                          >
                            {item.title}
                          </span>
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setChecklist((prev) => prev.filter((c) => c.id !== item.id))
                          }
                          className="text-[#9ca3af] hover:text-rose-500"
                        >
                          <HIcon icon={Cancel01Icon} size={12} />
                        </button>
                      </div>
                    ))}
                    {checklist.length > 4 && (
                      <p className="text-[10.5px] text-[#8b8f98]">
                        +{checklist.length - 4} more item(s) added
                      </p>
                    )}
                  </div>
                )}
                <div className="flex gap-1.5">
                  <input
                    value={checkInput}
                    onChange={(e) => setCheckInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addChecklistItem();
                      }
                    }}
                    placeholder="Add subtask step..."
                    className="h-8 flex-1 rounded-[8px] border border-[#e2e5ea] bg-white px-2.5 text-[12px] outline-none placeholder:text-[#a3aab5] focus:border-[#a1a1aa] focus:ring-1 focus:ring-[#a1a1aa]/30 dark:border-[#27272c] dark:bg-[#111114] dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={addChecklistItem}
                    className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-dashed border-[#cbd2dc] bg-white px-2.5 text-[11.5px] font-medium text-[#374151] transition hover:border-[#9ca3af] dark:border-[#32323a] dark:bg-[#111114] dark:text-[#d4d4d8]"
                  >
                    <HIcon icon={AddCircleIcon} size={13} />
                    Add
                  </button>
                </div>
              </div>
            </div>

            {/* Right Column: Project, Status, Date, Priority, Assignee (Team only), Links, Initial Comment */}
            <div className="space-y-2.5 md:col-span-5">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11.5px] font-medium text-[#52525b] dark:text-[#a1a1aa]">
                    Project
                  </label>
                  <Select value={projectId} onValueChange={setProjectId}>
                    <SelectTrigger className="h-8 text-[12px]">
                      <SelectValue placeholder="Project" />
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
                  <label className="mb-1 block text-[11.5px] font-medium text-[#52525b] dark:text-[#a1a1aa]">
                    Status
                  </label>
                  <Select value={status} onValueChange={(v) => setStatus(v as TaskStatus)}>
                    <SelectTrigger className="h-8 text-[12px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {BOARD_STATUSES.map((s) => (
                        <SelectItem key={s.value} value={s.value}>
                          {s.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div>
                <label className="mb-1 flex items-center gap-1 text-[11.5px] font-medium text-[#52525b] dark:text-[#a1a1aa]">
                  <HIcon icon={Calendar01Icon} size={12} />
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

              <div className="grid grid-cols-1 gap-2">
                <div>
                  <label className="mb-1 flex items-center gap-1 text-[11.5px] font-medium text-[#52525b] dark:text-[#a1a1aa]">
                    <HIcon icon={Flag02Icon} size={12} />
                    Priority
                  </label>
                  <Select value={priority} onValueChange={(v) => setPriority(v as TaskPriority)}>
                    <SelectTrigger className="h-8 text-[12px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {TASK_PRIORITIES.map((p) => (
                        <SelectItem key={p} value={p}>
                          <span className="inline-flex items-center gap-1.5">
                            <HIcon icon={Flag02Icon} size={12} className={PRIORITY_LABELS[p].dot} />
                            {PRIORITY_LABELS[p].label}
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Assigned for — ONLY in Team workspace */}
              {isTeam && (
                <div>
                  <label className="mb-1 block text-[11.5px] font-medium text-[#52525b] dark:text-[#a1a1aa]">
                    Assigned for
                  </label>
                  <Select
                    value={assigneeId}
                    onValueChange={setAssigneeId}
                    disabled={!canAssignAny}
                  >
                    <SelectTrigger className="h-9 text-[12px]">
                      <div className="flex items-center gap-2 truncate">
                        <UserAvatar user={selectedMember} size="xs" className="h-5 w-5" />
                        <span className="truncate">{selectedMember?.name || "Select member"}</span>
                      </div>
                    </SelectTrigger>
                    <SelectContent>
                      {members.map((m) => (
                        <SelectItem key={m.userId} value={m.userId}>
                          <div className="flex items-center gap-2">
                            <UserAvatar user={m.user} size="xs" className="h-5 w-5" />
                            <span>{m.user.name}</span>
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <TaskDraftAttachments
                files={files}
                onFilesChange={setFiles}
                links={links}
                onLinksChange={setLinks}
              />

              <div>
                <label className="mb-1 flex items-center gap-1 text-[11.5px] font-medium text-[#52525b] dark:text-[#a1a1aa]">
                  <HIcon icon={Comment01Icon} size={12} />
                  Initial chat / comment
                </label>
                <input
                  value={chatNote}
                  onChange={(e) => setChatNote(e.target.value)}
                  placeholder="Kickoff note for the thread..."
                  className="h-8 w-full rounded-[9px] border border-[#e2e5ea] bg-white px-2.5 text-[12px] outline-none placeholder:text-[#a3aab5] focus:border-[#a1a1aa] focus:ring-1 focus:ring-[#a1a1aa]/30 dark:border-[#27272c] dark:bg-[#17171b] dark:text-white"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[#eceef1] bg-[#fafafa] px-5 py-3 dark:border-[#232327] dark:bg-[#141418]">
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="h-8 rounded-[8px] border border-[#e2e5ea] bg-white px-3.5 text-[12.5px] font-medium text-[#374151] transition hover:bg-[#f5f6f8] dark:border-[#2a2a30] dark:bg-[#111114] dark:text-[#d4d4d8]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createMutation.isPending || !projects.length}
              className="h-8 rounded-[8px] bg-[#0b6ef6] px-4 text-[12.5px] font-medium text-white transition hover:bg-[#095bd1] disabled:opacity-60"
            >
              {createMutation.isPending ? "Saving..." : "Create Task"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
    </TooltipProvider>
  );
}
