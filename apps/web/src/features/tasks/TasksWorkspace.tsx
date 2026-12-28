import { useEffect, useMemo, useState } from "react";
import { useNavigate, useOutletContext, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  DndContext,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  startOfMonth,
  startOfWeek,
  subMonths,
} from "date-fns";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  Activity01Icon,
  AddCircleIcon,
  AlertCircleIcon,
  ArrowDown01Icon,
  ArrowUp01Icon,
  Calendar01Icon,
  Cancel01Icon,
  CheckListIcon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  Comment01Icon,
  Copy01Icon,
  CopyLinkIcon,
  Delete01Icon,
  Download01Icon,
  File01Icon,
  FilterHorizontalIcon,
  Flag02Icon,
  GridViewIcon,
  HashtagIcon,
  InformationCircleIcon,
  LeftToRightListBulletIcon,
  Link01Icon,
  LockIcon,
  MoreHorizontalCircle01Icon,
  PencilEdit01Icon,
  Plug01Icon,
  PlusSignIcon,
  SlidersHorizontalIcon,
  Target02Icon,
  TimeScheduleIcon,
  UserGroupIcon,
  ViewOffIcon,
  WorkflowSquare01Icon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import {
  WORKSPACE_ROLES,
  type ProjectDTO,
  type TaskDTO,
  type TaskPriority,
  type TaskStatus,
  type UserSummary,
  type WorkspaceMemberDTO,
  type WorkspaceRole,
} from "@taskly/shared";
import { ROLE_LABELS } from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { cn, timeAgo } from "@/lib/utils";
import type { OutletContextValue } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/primitives";
import { UserAvatar } from "@/components/shared";
import { BoardTaskModal } from "@/components/tasks/BoardTaskModal";
import { SpaceActivityView } from "@/components/tasks/SpaceActivityView";
import { SpaceChannelsView } from "@/components/tasks/SpaceChannelsView";
import { SpaceDocsView } from "@/components/tasks/SpaceDocsView";
import { SpaceMilestonesView } from "@/components/tasks/SpaceMilestonesView";
import { SpacePluginsView } from "@/components/tasks/SpacePluginsView";
import { SpaceTeamsView } from "@/components/tasks/SpaceTeamsView";

interface ActivityEntry {
  id: string;
  action: string;
  summary: string;
  actor: UserSummary | null;
  task: { id: string; code: string; title: string } | null;
  createdAt: string;
}

type ViewMode =
  | "channels"
  | "board"
  | "teams"
  | "timeline"
  | "activity"
  | "mindmap"
  | "overview"
  | "docs"
  | "milestones"
  | "plugins";

const STATUS_GROUPS: {
  status: TaskStatus;
  label: string;
  pillClass: string;
  icon: IconSvgElement;
}[] = [
  {
    status: "DONE",
    label: "Done",
    pillClass: "bg-[#eaf8f0] text-[#15803d] dark:bg-emerald-950/50 dark:text-emerald-300",
    icon: CheckmarkCircle02Icon,
  },
  {
    status: "IN_REVIEW",
    label: "Review",
    pillClass: "bg-[#f0ecfd] text-[#6d28d9] dark:bg-violet-950/50 dark:text-violet-300",
    icon: AlertCircleIcon,
  },
  {
    status: "IN_PROGRESS",
    label: "In Development",
    pillClass: "bg-[#e8f4fe] text-[#0369a1] dark:bg-sky-950/50 dark:text-sky-300",
    icon: Clock01Icon,
  },
  {
    status: "TODO",
    label: "To Do",
    pillClass: "bg-[#fef4e6] text-[#c2410c] dark:bg-amber-950/50 dark:text-amber-300",
    icon: PencilEdit01Icon,
  },
  {
    status: "BLOCKED",
    label: "Blocked",
    pillClass: "bg-[#fdecec] text-[#b91c1c] dark:bg-rose-950/50 dark:text-rose-300",
    icon: AlertCircleIcon,
  },
  {
    status: "BACKLOG",
    label: "Backlog",
    pillClass: "bg-[#f1f3f5] text-[#4b5563] dark:bg-zinc-800 dark:text-zinc-300",
    icon: LeftToRightListBulletIcon,
  },
];

const PRIORITY_UI: Record<TaskPriority, { label: string; color: string }> = {
  URGENT: { label: "Urgent", color: "text-[#dc2626]" },
  HIGH: { label: "High", color: "text-[#ef4444]" },
  MEDIUM: { label: "Medium", color: "text-[#eab308]" },
  LOW: { label: "Normal", color: "text-[#16a34a]" },
};

const TAG_PALETTE = [
  "bg-[#e8f4fe] text-[#0369a1] dark:bg-sky-950/50 dark:text-sky-300",
  "bg-[#eaf8f0] text-[#15803d] dark:bg-emerald-950/50 dark:text-emerald-300",
  "bg-[#f0ecfd] text-[#6d28d9] dark:bg-violet-950/50 dark:text-violet-300",
  "bg-[#fef4e6] text-[#b45309] dark:bg-amber-950/50 dark:text-amber-300",
  "bg-[#fdecec] text-[#be123c] dark:bg-rose-950/50 dark:text-rose-300",
];

function tagClass(tag: string): string {
  let hash = 0;
  for (let i = 0; i < tag.length; i++) hash = (hash * 31 + tag.charCodeAt(i)) | 0;
  return TAG_PALETTE[Math.abs(hash) % TAG_PALETTE.length];
}

function formatDueDay(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const diff = differenceInCalendarDays(d, new Date());
  if (diff >= 0 && diff <= 6) return format(d, "EEEE");
  return format(d, "MMM d");
}

function HIcon({
  icon,
  size = 14,
  className,
}: {
  icon: IconSvgElement;
  size?: number;
  className?: string;
}) {
  return <HugeiconsIcon icon={icon} size={size} strokeWidth={1.7} className={className} />;
}

const BOARD_COLUMNS: {
  status: TaskStatus;
  label: string;
  countClass: string;
}[] = [
  {
    status: "TODO",
    label: "To Do",
    countClass: "bg-[#111113] text-white dark:bg-white dark:text-[#0a0a0a]",
  },
  {
    status: "IN_PROGRESS",
    label: "In Progress",
    countClass: "bg-[#facc15] text-[#111827]",
  },
  {
    status: "IN_REVIEW",
    label: "Review",
    countClass: "bg-[#6366f1] text-white",
  },
  {
    status: "DONE",
    label: "Completed",
    countClass: "bg-[#16a34a] text-white",
  },
];

function formatSlashDate(iso?: string | null): string {
  if (!iso) return "No date";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "No date";
  return format(d, "dd/MM/yyyy");
}

function BoardCard({
  task,
  isTeam,
  showSpaceBadge,
  onOpen,
  onMove,
  onDelete,
}: {
  task: TaskDTO;
  isTeam: boolean;
  showSpaceBadge: boolean;
  onOpen: () => void;
  onMove: (status: TaskStatus) => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: task.id,
  });

  const total = task.subtaskCount;
  const done = task.subtaskDoneCount;
  const pct =
    task.status === "DONE"
      ? 100
      : total > 0
      ? Math.round((done / total) * 100)
      : 0;

  const progressLabel =
    task.status === "DONE"
      ? "Completed"
      : total > 0 && done === total
      ? "Review"
      : done > 0 || task.status === "IN_PROGRESS"
      ? "Progress"
      : "Not Started";

  return (
    <div
      ref={setNodeRef}
      style={
        transform
          ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` }
          : undefined
      }
      {...listeners}
      {...attributes}
      onClick={onOpen}
      className={cn(
        "min-w-0 cursor-grab rounded-[14px] border border-[#e6e7eb] bg-white p-3.5 transition-colors hover:border-[#cbd2dc] active:cursor-grabbing dark:border-[#24242a] dark:bg-[#131317] dark:hover:border-[#3f3f46]",
        isDragging && "z-50 opacity-85 border-[#a1a1aa]"
      )}
    >
      {/* Space key badge on cross-space views (My Tasks / Today) */}
      {showSpaceBadge && (
        <div className="mb-2 flex items-center gap-1.5">
          <span
            className="h-2 w-2 rounded-[3px]"
            style={{ backgroundColor: task.project.color }}
          />
          <span className="text-[10.5px] font-medium text-[#71717a] dark:text-[#9ca3af]">
            {task.project.name}
          </span>
        </div>
      )}

      {/* Title + 3-dot popup menu */}
      <div className="flex items-start justify-between gap-2">
        <h3 className="min-w-0 text-[13.5px] font-semibold leading-snug tracking-[-0.01em] text-[#0f172a] dark:text-white">
          {task.title}
        </h3>
        <div onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="Card options"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[#71717a] transition hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:hover:bg-[#1e1e24]"
              >
                <HIcon icon={MoreHorizontalCircle01Icon} size={15} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44 border-[#e5e7eb] shadow-none">
              <DropdownMenuItem onClick={onOpen}>Open Details</DropdownMenuItem>
              {BOARD_COLUMNS.filter((c) => c.status !== task.status).map((c) => (
                <DropdownMenuItem key={c.status} onClick={() => onMove(c.status)}>
                  Move to {c.label}
                </DropdownMenuItem>
              ))}
              <DropdownMenuItem
                onClick={onDelete}
                className="text-rose-600 focus:text-rose-600"
              >
                <HIcon icon={Delete01Icon} size={13} /> Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Description */}
      {task.description && (
        <p className="mt-1.5 line-clamp-2 text-[12px] leading-[1.45] text-[#6b7280] dark:text-[#9ca3af]">
          {task.description}
        </p>
      )}
      {Boolean(task.blockedCount && task.blockedCount > 0) && (
        <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-[#fdecec] px-2 py-0.5 text-[10px] font-medium text-[#b91c1c] dark:bg-rose-950/50 dark:text-rose-300">
          <HIcon icon={AlertCircleIcon} size={10} />
          Blocked ({task.blockedCount})
        </span>
      )}

      {/* Checklist Progress Bar */}
      <div className="mt-4 space-y-1.5">
        <div className="flex items-center justify-between text-[11.5px]">
          <span className="inline-flex items-center gap-1.5 text-[#52525b] dark:text-[#a1a1aa]">
            <HIcon icon={CheckListIcon} size={13} />
            {progressLabel}
          </span>
          <span className="font-medium tabular-nums text-[#374151] dark:text-[#d4d4d8]">
            {done}/{total}
          </span>
        </div>
        <div className="h-[4px] w-full overflow-hidden rounded-full bg-[#eceef2] dark:bg-[#24242b]">
          <div
            className="h-full rounded-full bg-[#0b6ef6] transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {/* Assigned for (Team workspaces only) */}
      {isTeam && (
        <div className="mt-3.5 flex items-center justify-between text-[11.5px]">
          <span className="text-[#71717a] dark:text-[#8e8e96]">Assigned for</span>
          {task.assignee ? (
            <UserAvatar user={task.assignee} size="xs" />
          ) : (
            <span className="text-[11px] text-[#9ca3af]">Unassigned</span>
          )}
        </div>
      )}

      {/* Bottom Footer: Date + Checklist / Links-Attachments / Comments */}
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#f1f3f5] pt-2.5 text-[10.5px] text-[#6b7280] dark:border-[#202026] dark:text-[#9ca3af]">
        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap tabular-nums">
          <HIcon icon={Calendar01Icon} size={12} />
          {formatSlashDate(task.dueDate)}
        </span>
        <div className="flex shrink-0 items-center gap-2 tabular-nums">
          <span className="inline-flex items-center gap-0.5" title="Checklist items">
            <HIcon icon={CheckListIcon} size={11.5} />
            {task.subtaskCount}
          </span>
          <span className="inline-flex items-center gap-0.5" title="Links & files">
            <HIcon icon={Link01Icon} size={11.5} />
            {task.linkCount + task.attachmentCount}
          </span>
          <span className="inline-flex items-center gap-0.5" title="Comments">
            <HIcon icon={Comment01Icon} size={11.5} />
            {task.commentCount}
          </span>
        </div>
      </div>
    </div>
  );
}

function BoardColumn({
  column,
  tasks,
  isTeam,
  showSpaceBadge,
  canCreate,
  onOpenTask,
  onAdd,
  onMove,
  onDelete,
}: {
  column: (typeof BOARD_COLUMNS)[number];
  tasks: TaskDTO[];
  isTeam: boolean;
  showSpaceBadge: boolean;
  canCreate: boolean;
  onOpenTask: (id: string) => void;
  onAdd: () => void;
  onMove: (taskId: string, status: TaskStatus) => void;
  onDelete: (taskId: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: column.status });

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "flex min-h-[340px] min-w-0 flex-col gap-3 rounded-[14px] p-1 transition-colors",
        isOver && "bg-[#f5f6f8] ring-1 ring-inset ring-[#d4d4d8] dark:bg-[#16161b] dark:ring-[#3f3f46]"
      )}
    >
      {/* Column Header: Title + Solid Colored Count Pill + 3-dot Menu */}
      <div className="flex items-center justify-between gap-2 px-0.5 pt-0.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate whitespace-nowrap text-[13px] font-medium text-[#0f172a] dark:text-white">
            {column.label}
          </span>
          <span
            className={cn(
              "inline-flex h-[20px] min-w-[20px] items-center justify-center rounded-full px-1.5 text-[10.5px] font-semibold tabular-nums leading-none",
              column.countClass
            )}
          >
            {tasks.length}
          </span>
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={`${column.label} menu`}
              className="flex h-6 w-6 items-center justify-center rounded-md text-[#71717a] transition hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:hover:bg-[#1e1e24]"
            >
              <HIcon icon={MoreHorizontalCircle01Icon} size={15} />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-40 border-[#e5e7eb] shadow-none">
            {canCreate && (
              <DropdownMenuItem onClick={onAdd}>
                <HIcon icon={AddCircleIcon} size={13} /> Add New
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onClick={() => toast.info(`${tasks.length} task(s) in ${column.label}`)}>
              Count: {tasks.length}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Cards (strictly real PostgreSQL tasks — zero mock cards!) */}
      {tasks.map((t) => (
        <BoardCard
          key={t.id}
          task={t}
          isTeam={isTeam}
          showSpaceBadge={showSpaceBadge}
          onOpen={() => onOpenTask(t.id)}
          onMove={(status) => onMove(t.id, status)}
          onDelete={() => onDelete(t.id)}
        />
      ))}

      {/* Clean Dotted Add New Button matching screenshot */}
      {canCreate && (
        <button
          type="button"
          onClick={onAdd}
          className="flex h-10 w-full items-center justify-center gap-1.5 rounded-[10px] border border-dashed border-[#d1d5db] bg-white text-[12.5px] font-medium text-[#374151] transition hover:border-[#9ca3af] hover:bg-[#fafafa] dark:border-[#2e2e36] dark:bg-transparent dark:text-[#d4d4d8] dark:hover:border-[#52525b] dark:hover:bg-[#16161b]"
        >
          <HIcon icon={AddCircleIcon} size={15} />
          Add New
        </button>
      )}
    </div>
  );
}

export function TasksWorkspace() {
  const { activeWorkspace, user, can } = useAuth();
  const { openTask, openQuickTask, openCreateProject, searchQuery } =
    useOutletContext<OutletContextValue>();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const qc = useQueryClient();
  const wid = activeWorkspace?.workspaceId;
  const projectId = params.get("project") || "";
  const scope = params.get("scope") || "";
  const viewParam = params.get("view") || "";

  const [view, setView] = useState<ViewMode>(() => {
    const allowed: ViewMode[] = [
      "channels",
      "board",
      "teams",
      "timeline",
      "activity",
      "mindmap",
      "overview",
      "docs",
      "milestones",
      "plugins",
    ];
    return allowed.includes(viewParam as ViewMode) ? (viewParam as ViewMode) : "board";
  });

  useEffect(() => {
    const allowed: ViewMode[] = [
      "channels",
      "board",
      "teams",
      "timeline",
      "activity",
      "mindmap",
      "overview",
      "docs",
      "milestones",
      "plugins",
    ];
    if (viewParam && allowed.includes(viewParam as ViewMode)) {
      setView(viewParam as ViewMode);
    }
  }, [viewParam]);

  const selectView = (nextView: ViewMode) => {
    setView(nextView);
    const next = new URLSearchParams(params);
    if (nextView === "board") next.delete("view");
    else next.set("view", nextView);
    setParams(next, { replace: true });
  };
  const [ownerFilter, setOwnerFilter] = useState<"mine" | "all">("mine");
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | "ALL">("ALL");
  const [assigneeFilter, setAssigneeFilter] = useState<string>("ALL");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [boardModalOpen, setBoardModalOpen] = useState(false);
  const [boardModalStatus, setBoardModalStatus] = useState<TaskStatus>("TODO");
  const [expanded, setExpanded] = useState<Record<TaskStatus, boolean>>({
    DONE: true,
    IN_REVIEW: true,
    IN_PROGRESS: true,
    TODO: true,
    BLOCKED: false,
    BACKLOG: false,
  });

  const [columns, setColumns] = useState({
    assignee: true,
    dueDate: true,
    priority: true,
    tags: true,
  });

  const [inlineAddStatus, setInlineAddStatus] = useState<TaskStatus | null>(null);
  const [inlineTitle, setInlineTitle] = useState("");
  const [activityOpen, setActivityOpen] = useState(false);
  const [memberOpen, setMemberOpen] = useState(false);
  const [inviteRole, setInviteRole] = useState<WorkspaceRole>("MEMBER");
  const [inviteEmail, setInviteEmail] = useState("");
  const [generatedCode, setGeneratedCode] = useState<string | null>(null);
  const [calendarMonth, setCalendarMonth] = useState(new Date());

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const { data: projects = [] } = useQuery({
    queryKey: ["projects", wid],
    queryFn: () => api.get<ProjectDTO[]>(`/workspaces/${wid}/projects`),
    enabled: Boolean(wid),
  });

  const activeProject = projects.find((p) => p.id === projectId) ?? null;

  const { data: tasks = [], isLoading } = useQuery({
    queryKey: ["tasks", wid, projectId],
    queryFn: () =>
      api.get<TaskDTO[]>(
        `/workspaces/${wid}/tasks${projectId ? `?projectId=${projectId}` : ""}`
      ),
    enabled: Boolean(wid),
  });

  const { data: members = [] } = useQuery({
    queryKey: ["members", wid],
    queryFn: () => api.get<WorkspaceMemberDTO[]>(`/workspaces/${wid}/members`),
    enabled: Boolean(wid),
  });

  const { data: activities = [] } = useQuery({
    queryKey: ["activities", wid, projectId],
    queryFn: () =>
      api.get<ActivityEntry[]>(
        `/workspaces/${wid}/activities${projectId ? `?projectId=${projectId}` : ""}`
      ),
    enabled: Boolean(wid && activityOpen),
  });

  const isTeam = activeWorkspace?.type === "TEAM";
  const isMyTasksView = !activeProject && scope !== "today";

  const activeFilterCount =
    (priorityFilter !== "ALL" ? 1 : 0) +
    (isTeam && assigneeFilter !== "ALL" ? 1 : 0) +
    (overdueOnly ? 1 : 0);

  const filteredTasks = useMemo(() => {
    const today = new Date();
    const endOfYesterday = new Date();
    endOfYesterday.setHours(0, 0, 0, 0);
    let list = tasks;

    if (scope === "today") {
      list = list.filter((t) => {
        if (t.status === "DONE" || !t.dueDate) return false;
        if (isTeam && t.assignee?.id !== user?.id) return false;
        const due = new Date(t.dueDate);
        return !Number.isNaN(due.getTime()) && isSameDay(due, today);
      });
    } else if (isMyTasksView && isTeam && ownerFilter === "mine") {
      list = list.filter((t) => t.assignee?.id === user?.id);
    }

    if (priorityFilter !== "ALL") {
      list = list.filter((t) => t.priority === priorityFilter);
    }
    if (isTeam && assigneeFilter !== "ALL") {
      list = list.filter((t) => t.assignee?.id === assigneeFilter);
    }
    if (overdueOnly) {
      list = list.filter((t) => {
        if (t.status === "DONE" || !t.dueDate) return false;
        const due = new Date(t.dueDate);
        return !Number.isNaN(due.getTime()) && due.getTime() < endOfYesterday.getTime();
      });
    }

    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.code.toLowerCase().includes(q) ||
        t.tags.some((tag) => tag.toLowerCase().includes(q)) ||
        (t.assignee?.name.toLowerCase().includes(q) ?? false)
    );
  }, [
    tasks,
    searchQuery,
    scope,
    isTeam,
    isMyTasksView,
    ownerFilter,
    priorityFilter,
    assigneeFilter,
    overdueOnly,
    user?.id,
  ]);

  const inlineCreateMutation = useMutation({
    mutationFn: ({ title, status }: { title: string; status: TaskStatus }) => {
      const targetProjectId = activeProject?.id || projects[0]?.id;
      if (!targetProjectId) throw new Error("Create a project first.");
      return api.post(`/workspaces/${wid}/tasks`, {
        projectId: targetProjectId,
        title,
        status,
        priority: "MEDIUM",
        assigneeId: user?.id,
      });
    },
    onSuccess: () => {
      setInlineTitle("");
      setInlineAddStatus(null);
      qc.invalidateQueries({ queryKey: ["tasks", wid] });
      qc.invalidateQueries({ queryKey: ["projects", wid] });
      qc.invalidateQueries({ queryKey: ["activities", wid] });
      toast.success("Task added");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const moveMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: TaskStatus }) =>
      api.post(`/workspaces/${wid}/tasks/${id}/move`, { status, position: 0 }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tasks", wid] });
      qc.invalidateQueries({ queryKey: ["projects", wid] });
      qc.invalidateQueries({ queryKey: ["activities", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteProjectMutation = useMutation({
    mutationFn: (pid: string) => api.delete(`/workspaces/${wid}/projects/${pid}`),
    onSuccess: () => {
      toast.success("Project deleted");
      qc.invalidateQueries({ queryKey: ["projects", wid] });
      qc.invalidateQueries({ queryKey: ["tasks", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const inviteMutation = useMutation({
    mutationFn: () => {
      const raw = inviteEmail.trim();
      const isEmail = raw.includes("@") && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw);
      return api.post<{ code: string }>(`/workspaces/${wid}/invites`, {
        role: inviteRole,
        ...(raw
          ? isEmail
            ? { email: raw.toLowerCase() }
            : { recipientUsername: raw.replace(/^@/, "").toLowerCase() }
          : {}),
      });
    },
    onSuccess: (res) => {
      setGeneratedCode(res.code);
      const sentTarget = Boolean(inviteEmail.trim());
      setInviteEmail("");
      toast.success(
        sentTarget
          ? "Invite sent (double opt-in) and link ready"
          : "Invite code generated"
      );
      qc.invalidateQueries({ queryKey: ["invites", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteTaskMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/workspaces/${wid}/tasks/${id}`),
    onSuccess: () => {
      toast.success("Task deleted");
      qc.invalidateQueries({ queryKey: ["tasks", wid] });
      qc.invalidateQueries({ queryKey: ["projects", wid] });
      qc.invalidateQueries({ queryKey: ["activities", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const bulkMutation = useMutation({
    mutationFn: (payload: { action: "status" | "delete"; status?: TaskStatus }) =>
      api.post<{ count: number }>(`/workspaces/${wid}/tasks/bulk`, {
        taskIds: selectedIds,
        ...payload,
      }),
    onSuccess: (res, vars) => {
      toast.success(
        vars.action === "delete"
          ? `Deleted ${res.count} task(s)`
          : `Updated ${res.count} task(s)`
      );
      setSelectedIds([]);
      qc.invalidateQueries({ queryKey: ["tasks", wid] });
      qc.invalidateQueries({ queryKey: ["projects", wid] });
      qc.invalidateQueries({ queryKey: ["activities", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const projectOnlyViews: ViewMode[] = [
    "channels",
    "teams",
    "activity",
    "mindmap",
    "overview",
    "docs",
    "milestones",
    "plugins",
  ];
  const effectiveView: ViewMode =
    (!activeProject && projectOnlyViews.includes(view)) ||
    (!isTeam && view === "teams")
      ? "board"
      : view;
  const isTaskBoardOrTimeline =
    effectiveView === "board" || effectiveView === "timeline";

  const onDragEnd = (e: DragEndEvent) => {
    const id = String(e.active.id);
    const next = e.over?.id as TaskStatus | undefined;
    if (!next || !BOARD_COLUMNS.some((g) => g.status === next)) return;
    const t = tasks.find((x) => x.id === id);
    if (!t || t.status === next) return;
    moveMutation.mutate({ id, status: next });
  };

  function exportCsv() {
    const header = ["Code", "Title", "Status", "Priority", "Assignee", "Due Date", "Tags"];
    const rows = filteredTasks.map((t) => [
      t.code,
      `"${t.title.replace(/"/g, '""')}"`,
      t.status,
      t.priority,
      `"${t.assignee?.name ?? ""}"`,
      t.dueDate ? t.dueDate.slice(0, 10) : "",
      `"${t.tags.join(", ")}"`,
    ]);
    const csv = [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeProject?.key || activeWorkspace?.slug || "taskly"}-tasks.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // Timeline window (21 days from earliest task or today - 3 days)
  const timelineStart = addDays(new Date(), -3);
  const timelineDays = eachDayOfInterval({
    start: timelineStart,
    end: addDays(timelineStart, 20),
  });

  // Calendar grid
  const monthStart = startOfMonth(calendarMonth);
  const calDays = eachDayOfInterval({
    start: startOfWeek(monthStart),
    end: endOfWeek(endOfMonth(calendarMonth)),
  });

  const visibleGroups = STATUS_GROUPS.filter((g) => {
    const count = filteredTasks.filter((t) => t.status === g.status).length;
    return count > 0 || ["DONE", "IN_REVIEW", "IN_PROGRESS", "TODO"].includes(g.status);
  });

  return (
    <div className="space-y-5">
      {/* Header Row matching exact Oripio layout — actions locked top-right */}
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h1
              title={
                scope === "today"
                  ? "Today"
                  : activeProject
                  ? activeProject.name
                  : "My Tasks"
              }
              className="truncate text-[22px] font-semibold tracking-[-0.02em] text-[#0f172a] dark:text-white"
            >
              {scope === "today"
                ? "Today"
                : activeProject
                ? activeProject.name
                : "My Tasks"}
            </h1>
            {activeProject?.isPrivate && (
              <span
                title="Private space"
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#e5e7eb] bg-[#f9f9f8] px-2 py-0.5 text-[11px] font-medium text-[#52525b] dark:border-[#27272c] dark:bg-[#17171b] dark:text-[#d4d4d8]"
              >
                <HIcon icon={LockIcon} size={11} />
                Private
              </span>
            )}
            {isMyTasksView && isTeam && (
              <div className="inline-flex shrink-0 items-center rounded-full border border-[#e5e7eb] bg-[#f9f9f8] p-0.5 dark:border-[#27272c] dark:bg-[#16161b]">
                <button
                  type="button"
                  onClick={() => setOwnerFilter("mine")}
                  className={cn(
                    "rounded-full px-2.5 py-0.5 text-[11px] font-medium transition",
                    ownerFilter === "mine"
                      ? "bg-white text-[#0f172a] border border-[#e5e7eb] dark:border-[#303038] dark:bg-[#111114] dark:text-white"
                      : "text-[#71717a] hover:text-[#0f172a] dark:hover:text-white"
                  )}
                >
                  Mine
                </button>
                <button
                  type="button"
                  onClick={() => setOwnerFilter("all")}
                  className={cn(
                    "rounded-full px-2.5 py-0.5 text-[11px] font-medium transition",
                    ownerFilter === "all"
                      ? "bg-white text-[#0f172a] border border-[#e5e7eb] dark:border-[#303038] dark:bg-[#111114] dark:text-white"
                      : "text-[#71717a] hover:text-[#0f172a] dark:hover:text-white"
                  )}
                >
                  All
                </button>
              </div>
            )}
            {scope === "today" && (
              <button
                type="button"
                onClick={() => {
                  const next = new URLSearchParams(params);
                  next.delete("scope");
                  setParams(next);
                }}
                className="shrink-0 rounded-full border border-[#e5e7eb] bg-white px-2.5 py-0.5 text-[11.5px] font-medium text-[#52525b] transition hover:bg-[#f2f3f5] dark:border-[#27272c] dark:bg-[#141418] dark:text-[#d4d4d8]"
              >
                Show all
              </button>
            )}
            <span
              title={
                scope === "today"
                  ? "Incomplete tasks due today"
                  : activeProject?.description ||
                    "Tasks assigned to you across your Work Spaces"
              }
              className="shrink-0 text-[#9ca3af]"
            >
              <HIcon icon={InformationCircleIcon} size={15} />
            </span>
          </div>
          <p className="mt-1 line-clamp-2 max-w-[680px] text-[13px] leading-[1.45] text-[#71717a] dark:text-[#a1a1aa]">
            {scope === "today"
              ? `Tasks with a deadline of ${format(new Date(), "dd/MM/yyyy")}.`
              : activeProject
              ? activeProject.description ||
                "Manage this space by assigning owners, setting timelines, and tracking progress."
              : isTeam && ownerFilter === "mine"
              ? "Tasks assigned to you across all Work Spaces."
              : "All tasks across your Work Spaces."}
          </p>
          {activeProject && (
            <div className="mt-2 flex flex-wrap items-center gap-3 text-[11.5px] text-[#71717a] dark:text-[#a1a1aa]">
              <div className="flex items-center gap-2">
                <div className="h-[4px] w-24 overflow-hidden rounded-full bg-[#eceef2] dark:bg-[#24242b]">
                  <div
                    className="h-full rounded-full bg-[#0b6ef6] transition-all"
                    style={{ width: `${activeProject.progress}%` }}
                  />
                </div>
                <span className="tabular-nums font-medium text-[#374151] dark:text-[#d4d4d8]">
                  {activeProject.progress}% ({activeProject.completedCount}/{activeProject.taskCount})
                </span>
              </div>
              {(activeProject.startDate || activeProject.dueDate) && (
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <HIcon icon={Calendar01Icon} size={12} />
                  {activeProject.startDate ? formatSlashDate(activeProject.startDate) : "—"} →{" "}
                  {activeProject.dueDate ? formatSlashDate(activeProject.dueDate) : "—"}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {activeProject && isTeam && activeProject.linkedChannelId && (
            <button
              type="button"
              onClick={() => navigate(`/app/chat?channel=${activeProject.linkedChannelId}`)}
              className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[#e5e7eb] bg-white px-3 text-[12.5px] font-medium text-[#374151] transition hover:bg-[#f5f6f8] dark:border-[#27272c] dark:bg-[#141418] dark:text-[#e4e4e7]"
            >
              <HIcon icon={HashtagIcon} size={13} />
              Channel
            </button>
          )}
          <button
            type="button"
            onClick={() => setActivityOpen(true)}
            className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[#e5e7eb] bg-white px-3 text-[12.5px] font-medium text-[#374151] transition hover:bg-[#f5f6f8] dark:border-[#27272c] dark:bg-[#141418] dark:text-[#e4e4e7]"
          >
            <HIcon icon={Activity01Icon} size={14} />
            Activity
          </button>

          {activeWorkspace?.type === "TEAM" && (
            <button
              type="button"
              onClick={() => {
                setGeneratedCode(null);
                setMemberOpen(true);
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[#e5e7eb] bg-white px-3 text-[12.5px] font-medium text-[#374151] transition hover:bg-[#f5f6f8] dark:border-[#27272c] dark:bg-[#141418] dark:text-[#e4e4e7]"
            >
              <HIcon icon={UserGroupIcon} size={14} />
              Member
            </button>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="More options"
                className="flex h-8 w-8 items-center justify-center rounded-[8px] border border-[#e5e7eb] bg-white text-[#52525b] transition hover:bg-[#f5f6f8] dark:border-[#27272c] dark:bg-[#141418]"
              >
                <HIcon icon={MoreHorizontalCircle01Icon} size={15} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44 border-[#e5e7eb] shadow-none">
              <DropdownMenuItem onClick={exportCsv}>
                <HIcon icon={Download01Icon} size={14} /> Export CSV
              </DropdownMenuItem>
              {activeProject && can("projects:manage") && (
                <DropdownMenuItem
                  onClick={() => {
                    if (confirm(`Delete project "${activeProject.name}" and its tasks?`)) {
                      deleteProjectMutation.mutate(activeProject.id);
                    }
                  }}
                  className="text-rose-600 focus:text-rose-600"
                >
                  <HIcon icon={Delete01Icon} size={14} /> Delete Project
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* View Tabs Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e6e7eb] dark:border-[#232327]">
        <div className="flex flex-wrap items-center gap-0.5">
          {(activeProject
            ? [
                { id: "channels" as ViewMode, label: "Channels", icon: HashtagIcon },
                { id: "board" as ViewMode, label: "Board", icon: GridViewIcon },
                ...(isTeam
                  ? [{ id: "teams" as ViewMode, label: "Teams", icon: UserGroupIcon }]
                  : []),
                { id: "timeline" as ViewMode, label: "Timeline", icon: TimeScheduleIcon },
                { id: "activity" as ViewMode, label: "Activity", icon: Activity01Icon },
                { id: "mindmap" as ViewMode, label: "Mind Map", icon: WorkflowSquare01Icon },
                { id: "overview" as ViewMode, label: "Project Overview", icon: File01Icon },
              ]
            : [
                { id: "board" as ViewMode, label: "Board", icon: GridViewIcon },
                { id: "timeline" as ViewMode, label: "Timeline", icon: TimeScheduleIcon },
              ]
          ).map((t) => {
            const active = effectiveView === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => selectView(t.id)}
                className={cn(
                  "relative flex items-center gap-1.5 whitespace-nowrap px-3 py-2.5 text-[12.5px] font-medium transition-colors",
                  active
                    ? "text-[#0f172a] dark:text-white"
                    : "text-[#71717a] hover:text-[#0f172a] dark:text-[#8e8e96] dark:hover:text-white"
                )}
              >
                <HIcon icon={t.icon} size={14} />
                {t.label}
                {active && (
                  <span className="absolute bottom-[-1px] left-0 right-0 h-[2px] rounded-full bg-[#0f172a] dark:bg-white" />
                )}
              </button>
            );
          })}
          {activeProject && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className={cn(
                    "relative flex items-center gap-1 whitespace-nowrap px-3 py-2.5 text-[12.5px] font-medium transition-colors",
                    effectiveView === "milestones" ||
                      effectiveView === "docs" ||
                      effectiveView === "plugins"
                      ? "text-[#0f172a] dark:text-white"
                      : "text-[#71717a] hover:text-[#0f172a] dark:text-[#8e8e96] dark:hover:text-white"
                  )}
                >
                  <HIcon icon={PlusSignIcon} size={13} />
                  {effectiveView === "milestones"
                    ? "Milestones"
                    : effectiveView === "docs"
                    ? "Docs"
                    : effectiveView === "plugins"
                    ? "Plugins"
                    : "View"}
                  {(effectiveView === "milestones" ||
                    effectiveView === "docs" ||
                    effectiveView === "plugins") && (
                    <span className="absolute bottom-[-1px] left-0 right-0 h-[2px] rounded-full bg-[#0f172a] dark:bg-white" />
                  )}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-40 border-[#e5e7eb] shadow-none">
                <DropdownMenuItem onClick={() => selectView("milestones")}>
                  <HIcon icon={Target02Icon} size={14} /> Milestones
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => selectView("docs")}>
                  <HIcon icon={File01Icon} size={14} /> Docs
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => selectView("plugins")}>
                  <HIcon icon={Plug01Icon} size={14} /> Plugins
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {can("tasks:create") && isTaskBoardOrTimeline && (
            <button
              type="button"
              onClick={() =>
                openQuickTask(activeProject ? { projectId: activeProject.id } : undefined)
              }
              title="Quick add task"
              className="ml-1 flex h-7 w-7 items-center justify-center rounded-full text-[#71717a] transition hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:hover:bg-[#1c1c20]"
            >
              <HIcon icon={PlusSignIcon} size={14} />
            </button>
          )}
        </div>

        {isTaskBoardOrTimeline && (
          <div className="flex items-center gap-2 pb-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-full border bg-white px-3 text-[12.5px] font-medium transition hover:bg-[#f5f6f8] dark:bg-[#141418] dark:text-[#e4e4e7]",
                  activeFilterCount > 0
                    ? "border-[#111113] text-[#0f172a] dark:border-white"
                    : "border-[#e5e7eb] text-[#374151] dark:border-[#27272c]"
                )}
              >
                <HIcon icon={FilterHorizontalIcon} size={13} />
                Filter
                {activeFilterCount > 0 && (
                  <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#111113] px-1 text-[10px] font-semibold text-white dark:bg-white dark:text-[#0a0a0a]">
                    {activeFilterCount}
                  </span>
                )}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56 space-y-2 border-[#e5e7eb] p-2.5 shadow-none">
              <div className="space-y-1">
                <p className="px-1 text-[10.5px] font-medium text-[#8b8f98]">Priority</p>
                <div className="flex flex-wrap gap-1">
                  {(["ALL", "URGENT", "HIGH", "MEDIUM", "LOW"] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPriorityFilter(p)}
                      className={cn(
                        "rounded-full border px-2 py-0.5 text-[11px] font-medium transition",
                        priorityFilter === p
                          ? "border-[#111113] bg-[#111113] text-white dark:border-white dark:bg-white dark:text-[#0a0a0a]"
                          : "border-[#e5e7eb] text-[#52525b] hover:bg-[#f2f3f5] dark:border-[#27272c] dark:text-[#a1a1aa]"
                      )}
                    >
                      {p === "ALL" ? "All" : PRIORITY_UI[p].label}
                    </button>
                  ))}
                </div>
              </div>
              {isTeam && members.length > 0 && (
                <div className="space-y-1 border-t border-[#eceef1] pt-2 dark:border-[#232327]">
                  <p className="px-1 text-[10.5px] font-medium text-[#8b8f98]">Assignee</p>
                  <select
                    value={assigneeFilter}
                    onChange={(e) => setAssigneeFilter(e.target.value)}
                    className="h-8 w-full rounded-[8px] border border-[#e5e7eb] bg-white px-2 text-[12px] outline-none dark:border-[#27272c] dark:bg-[#17171b]"
                  >
                    <option value="ALL">Anyone</option>
                    {members.map((m) => (
                      <option key={m.userId} value={m.userId}>
                        {m.user.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="flex items-center justify-between border-t border-[#eceef1] pt-2 dark:border-[#232327]">
                <label className="flex cursor-pointer items-center gap-2 text-[12px] text-[#374151] dark:text-[#d4d4d8]">
                  <input
                    type="checkbox"
                    checked={overdueOnly}
                    onChange={(e) => setOverdueOnly(e.target.checked)}
                    className="h-3.5 w-3.5 rounded accent-[#111113]"
                  />
                  Overdue only
                </label>
                {activeFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setPriorityFilter("ALL");
                      setAssigneeFilter("ALL");
                      setOverdueOnly(false);
                    }}
                    className="text-[11px] font-medium text-[#71717a] hover:text-[#0f172a] dark:hover:text-white"
                  >
                    Clear
                  </button>
                )}
              </div>
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#e5e7eb] bg-white px-3 text-[12.5px] font-medium text-[#374151] transition hover:bg-[#f5f6f8] dark:border-[#27272c] dark:bg-[#141418] dark:text-[#e4e4e7]"
              >
                <HIcon icon={SlidersHorizontalIcon} size={13} />
                Customize
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44 border-[#e5e7eb] shadow-none">
              {(
                [
                  ["tags", "Show Tags"],
                  ["assignee", "Show Assignee"],
                  ["dueDate", "Show Due Date"],
                  ["priority", "Show Priority"],
                ] as const
              ).map(([key, label]) => (
                <DropdownMenuItem
                  key={key}
                  onClick={() => setColumns((c) => ({ ...c, [key]: !c[key] }))}
                  className="justify-between"
                >
                  <span>{label}</span>
                  <span
                    className={cn(
                      "h-2 w-2 rounded-full",
                      columns[key] ? "bg-[#0b6ef6]" : "bg-[#e5e7eb]"
                    )}
                  />
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {can("projects:manage") && (
            <button
              type="button"
              onClick={openCreateProject}
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#0b6ef6] px-3.5 text-[12.5px] font-medium text-white transition hover:bg-[#095bd1]"
            >
              <HIcon icon={PlusSignIcon} size={13} />
              New Project
            </button>
          )}
          </div>
        )}
      </div>

      {/* Empty state if zero projects exist */}
      {!isLoading && projects.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-[14px] border border-dashed border-[#e5e7eb] py-20 text-center dark:border-[#27272c]">
          <p className="text-[14px] font-semibold text-[#0f172a] dark:text-white">
            No projects yet
          </p>
          <p className="mt-1 text-[12.5px] text-[#8b8f98]">
            Create your first project to start organizing tasks across Board, Timeline, and
            Channels views.
          </p>
          {can("projects:manage") && (
            <button
              type="button"
              onClick={openCreateProject}
              className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-full bg-[#0b6ef6] px-4 text-[12.5px] font-medium text-white hover:bg-[#095bd1]"
            >
              <HIcon icon={PlusSignIcon} size={14} />
              New Project
            </button>
          )}
        </div>
      ) : effectiveView === "channels" && activeProject ? (
        <SpaceChannelsView project={activeProject} />
      ) : effectiveView === "teams" && activeProject && isTeam ? (
        <SpaceTeamsView
          project={activeProject}
          wsMembers={members}
          onOpenInvite={() => {
            setGeneratedCode(null);
            setMemberOpen(true);
          }}
        />
      ) : effectiveView === "activity" && activeProject ? (
        <SpaceActivityView project={activeProject} onOpenTask={openTask} />
      ) : effectiveView === "mindmap" && activeProject ? (
        <div className="flex flex-col items-center justify-center rounded-[14px] border border-dashed border-[#e5e7eb] bg-white px-6 py-24 text-center dark:border-[#27272c] dark:bg-[#141418]">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-[10px] border border-[#e5e7eb] bg-[#fafafa] text-[#71717a] dark:border-[#27272c] dark:bg-[#17171b]">
            <HIcon icon={WorkflowSquare01Icon} size={18} />
          </div>
          <p className="text-[14px] font-semibold text-[#0f172a] dark:text-white">
            Mind Map
          </p>
          <p className="mt-1 max-w-sm text-[12.5px] text-[#8b8f98]">
            Coming soon — visual idea and task mapping for {activeProject.name}.
          </p>
        </div>
      ) : effectiveView === "overview" && activeProject ? (
        <div className="flex flex-col items-center justify-center rounded-[14px] border border-dashed border-[#e5e7eb] bg-white px-6 py-24 text-center dark:border-[#27272c] dark:bg-[#141418]">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-[10px] border border-[#e5e7eb] bg-[#fafafa] text-[#71717a] dark:border-[#27272c] dark:bg-[#17171b]">
            <HIcon icon={File01Icon} size={18} />
          </div>
          <p className="text-[14px] font-semibold text-[#0f172a] dark:text-white">
            Project Overview
          </p>
          <p className="mt-1 max-w-sm text-[12.5px] text-[#8b8f98]">
            Coming soon — dedicated goals, summary, and key links for {activeProject.name}.
          </p>
        </div>
      ) : effectiveView === "docs" && activeProject ? (
        <SpaceDocsView projectId={activeProject.id} />
      ) : effectiveView === "milestones" && activeProject ? (
        <SpaceMilestonesView projectId={activeProject.id} />
      ) : effectiveView === "plugins" && activeProject ? (
        <SpacePluginsView project={activeProject} />
      ) : effectiveView === "list" as ViewMode ? (
        /* ---------- LIST VIEW (exact Oripio grouped collapsible cards + bulk actions) ---------- */
        <div className="space-y-4">
          {selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#e5e7eb] bg-[#f9f9f8] px-3.5 py-2 dark:border-[#27272c] dark:bg-[#16161b]">
              <span className="text-[12.5px] font-medium text-[#0f172a] dark:text-white">
                {selectedIds.length} selected
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {BOARD_COLUMNS.map((c) => (
                  <button
                    key={c.status}
                    type="button"
                    disabled={bulkMutation.isPending}
                    onClick={() => bulkMutation.mutate({ action: "status", status: c.status })}
                    className="h-7 rounded-[7px] border border-[#e5e7eb] bg-white px-2.5 text-[11.5px] font-medium text-[#374151] hover:bg-[#f2f3f5] dark:border-[#2a2a30] dark:bg-[#111114] dark:text-[#d4d4d8]"
                  >
                    {c.label}
                  </button>
                ))}
                {can("tasks:delete_any") && (
                  <button
                    type="button"
                    disabled={bulkMutation.isPending}
                    onClick={() => {
                      if (confirm(`Delete ${selectedIds.length} selected task(s)?`)) {
                        bulkMutation.mutate({ action: "delete" });
                      }
                    }}
                    className="h-7 rounded-[7px] border border-rose-200 bg-white px-2.5 text-[11.5px] font-medium text-rose-600 hover:bg-rose-50 dark:border-rose-900/50 dark:bg-[#111114]"
                  >
                    Delete
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="h-7 px-2 text-[11.5px] text-[#71717a] hover:text-[#0f172a]"
                >
                  Clear
                </button>
              </div>
            </div>
          )}
          {visibleGroups.map((group) => {
            const groupTasks = filteredTasks.filter((t) => t.status === group.status);
            const isOpen = expanded[group.status];

            return (
              <div key={group.status} className="space-y-2">
                {/* Group Header */}
                <div className="flex items-center justify-between px-0.5">
                  <button
                    type="button"
                    onClick={() =>
                      setExpanded((prev) => ({ ...prev, [group.status]: !prev[group.status] }))
                    }
                    className="flex items-center gap-2"
                  >
                    <HIcon
                      icon={isOpen ? ArrowUp01Icon : ArrowDown01Icon}
                      size={13}
                      className="text-[#8b8f98]"
                    />
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11.5px] font-medium",
                        group.pillClass
                      )}
                    >
                      <HIcon icon={group.icon} size={12} />
                      {group.label}
                    </span>
                    <span className="rounded-[5px] bg-[#f1f3f5] px-1.5 py-0.5 text-[10.5px] font-medium tabular-nums text-[#52525b] dark:bg-[#1f1f24] dark:text-[#a1a1aa]">
                      {groupTasks.length}
                    </span>
                  </button>

                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        className="flex h-6 w-6 items-center justify-center rounded-md text-[#9ca3af] hover:bg-[#f2f3f5] hover:text-[#111827] dark:hover:bg-[#1c1c20]"
                      >
                        <HIcon icon={MoreHorizontalCircle01Icon} size={14} />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-40 border-[#e5e7eb] shadow-none">
                      <DropdownMenuItem
                        onClick={() =>
                          setExpanded((prev) => ({ ...prev, [group.status]: !prev[group.status] }))
                        }
                      >
                        {isOpen ? "Hide Tasks" : "View Tasks"}
                      </DropdownMenuItem>
                      {can("tasks:create") && (
                        <DropdownMenuItem
                          onClick={() => {
                            setExpanded((prev) => ({ ...prev, [group.status]: true }));
                            setInlineAddStatus(group.status);
                          }}
                        >
                          <HIcon icon={PlusSignIcon} size={13} /> Add Task
                        </DropdownMenuItem>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                {/* Collapsed Hidden Bar */}
                {!isOpen ? (
                  <div className="flex items-center justify-between rounded-[10px] border border-[#e5e7eb] bg-[#fafafa] px-4 py-2.5 dark:border-[#232327] dark:bg-[#121216]">
                    <span className="flex items-center gap-2 text-[12px] text-[#71717a]">
                      <HIcon icon={ViewOffIcon} size={14} />
                      {groupTasks.length} {groupTasks.length === 1 ? "task is" : "tasks are"} hidden
                      in this view
                    </span>
                    <button
                      type="button"
                      onClick={() => setExpanded((prev) => ({ ...prev, [group.status]: true }))}
                      className="rounded-[7px] border border-[#e5e7eb] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#374151] transition hover:bg-[#f5f6f8] dark:border-[#2a2a30] dark:bg-[#17171b] dark:text-[#e4e4e7]"
                    >
                      View Task
                    </button>
                  </div>
                ) : (
                  /* Expanded Table Card */
                  <div className="overflow-x-auto rounded-[12px] border border-[#e5e7eb] bg-white dark:border-[#232327] dark:bg-[#111114]">
                    <table className="w-full min-w-[680px] border-collapse text-left">
                      <thead>
                        <tr className="border-b border-[#e5e7eb] bg-[#fafafa] text-[11.5px] font-medium text-[#6b7280] dark:border-[#232327] dark:bg-[#16161a] dark:text-[#9ca3af]">
                          <th className="px-4 py-2.5 font-medium">Project</th>
                          {columns.assignee && (
                            <th className="w-36 px-3 py-2.5 font-medium">Assignee</th>
                          )}
                          {columns.dueDate && (
                            <th className="w-36 px-3 py-2.5 font-medium">Due Date</th>
                          )}
                          {columns.priority && (
                            <th className="w-32 px-3 py-2.5 font-medium">Priority</th>
                          )}
                          <th className="w-10 px-2 py-2.5 text-center">
                            {can("tasks:create") && (
                              <button
                                type="button"
                                onClick={() => setInlineAddStatus(group.status)}
                                className="inline-flex h-5 w-5 items-center justify-center rounded text-[#8b8f98] hover:bg-[#e5e7eb]"
                              >
                                <HIcon icon={PlusSignIcon} size={12} />
                              </button>
                            )}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {groupTasks.map((task) => {
                          const pUi = PRIORITY_UI[task.priority];
                          const checked = selectedIds.includes(task.id);
                          return (
                            <tr
                              key={task.id}
                              onClick={() => openTask(task.id)}
                              className={cn(
                                "cursor-pointer border-b border-[#f1f3f5] transition last:border-b-0 hover:bg-[#fafafa] dark:border-[#1e1e23] dark:hover:bg-[#17171c]",
                                checked && "bg-[#f6f6f5] dark:bg-[#1a1a20]"
                              )}
                            >
                              <td className="px-4 py-2.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onClick={(e) => e.stopPropagation()}
                                    onChange={(e) =>
                                      setSelectedIds((prev) =>
                                        e.target.checked
                                          ? [...prev, task.id]
                                          : prev.filter((id) => id !== task.id)
                                      )
                                    }
                                    className="h-3.5 w-3.5 shrink-0 accent-[#111113]"
                                  />
                                  <span className="text-[13px] font-medium text-[#0f172a] dark:text-[#f4f4f5]">
                                    {task.title}
                                  </span>
                                  {Boolean(task.blockedCount && task.blockedCount > 0) && (
                                    <span className="rounded-full bg-[#fdecec] px-1.5 py-0.5 text-[10px] font-medium text-[#b91c1c] dark:bg-rose-950/50 dark:text-rose-300">
                                      Blocked
                                    </span>
                                  )}
                                  {columns.tags &&
                                    task.tags.slice(0, 2).map((tag) => (
                                      <span
                                        key={tag}
                                        className={cn(
                                          "rounded-[5px] px-1.5 py-0.5 text-[10.5px] font-medium",
                                          tagClass(tag)
                                        )}
                                      >
                                        {tag}
                                      </span>
                                    ))}
                                  {columns.tags && task.tags.length > 2 && (
                                    <span className="rounded-[5px] bg-[#f1f3f5] px-1.5 py-0.5 text-[10px] font-medium text-[#6b7280] dark:bg-[#232329]">
                                      +{task.tags.length - 2}
                                    </span>
                                  )}
                                </div>
                              </td>
                              {columns.assignee && (
                                <td className="px-3 py-2.5">
                                  {task.assignee ? (
                                    <UserAvatar user={task.assignee} size="xs" />
                                  ) : (
                                    <span className="text-[11.5px] text-[#9ca3af]">Unassigned</span>
                                  )}
                                </td>
                              )}
                              {columns.dueDate && (
                                <td className="px-3 py-2.5 text-[12.5px] text-[#374151] dark:text-[#d4d4d8]">
                                  {formatDueDay(task.dueDate)}
                                </td>
                              )}
                              {columns.priority && (
                                <td className="px-3 py-2.5">
                                  <span
                                    className={cn(
                                      "inline-flex items-center gap-1.5 text-[12.5px] font-medium",
                                      pUi.color
                                    )}
                                  >
                                    <HIcon icon={Flag02Icon} size={13} />
                                    <span className="text-[#374151] dark:text-[#d4d4d8]">
                                      {pUi.label}
                                    </span>
                                  </span>
                                </td>
                              )}
                              <td className="px-2 py-2.5" />
                            </tr>
                          );
                        })}

                        {/* Inline Add Row */}
                        {can("tasks:create") && (
                          <tr className="border-t border-[#f1f3f5] dark:border-[#1e1e23]">
                            <td colSpan={5} className="px-4 py-2">
                              {inlineAddStatus === group.status ? (
                                <form
                                  onSubmit={(e) => {
                                    e.preventDefault();
                                    if (!inlineTitle.trim()) return;
                                    inlineCreateMutation.mutate({
                                      title: inlineTitle.trim(),
                                      status: group.status,
                                    });
                                  }}
                                  className="flex items-center gap-2"
                                >
                                  <input
                                    autoFocus
                                    value={inlineTitle}
                                    onChange={(e) => setInlineTitle(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === "Escape") {
                                        setInlineAddStatus(null);
                                        setInlineTitle("");
                                      }
                                    }}
                                    placeholder="Task title — press Enter to save"
                                    className="h-8 flex-1 rounded-[8px] border border-[#e5e7eb] bg-white px-2.5 text-[12.5px] outline-none focus:border-[#a1a1aa] focus:ring-1 focus:ring-[#a1a1aa]/30 dark:border-[#2a2a30] dark:bg-[#17171b]"
                                  />
                                  <Button type="submit" size="sm" className="h-8">
                                    Save
                                  </Button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setInlineAddStatus(null);
                                      setInlineTitle("");
                                    }}
                                    className="flex h-8 w-8 items-center justify-center rounded-[8px] text-[#71717a] hover:bg-[#f2f3f5]"
                                  >
                                    <HIcon icon={Cancel01Icon} size={14} />
                                  </button>
                                </form>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setInlineAddStatus(group.status)}
                                  className="inline-flex items-center gap-1.5 text-[12px] text-[#8b8f98] transition hover:text-[#0f172a] dark:hover:text-white"
                                >
                                  <HIcon icon={PlusSignIcon} size={13} />
                                  Add New
                                </button>
                              )}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : effectiveView === "board" ? (
        /* ---------- BOARD VIEW (exact 4-column Oripio layout, side by side) ---------- */
        <DndContext sensors={sensors} onDragEnd={onDragEnd}>
          <div className="w-full overflow-x-auto pb-2">
            <div className="grid min-w-[760px] grid-cols-4 gap-3">
              {BOARD_COLUMNS.map((col) => (
                <BoardColumn
                  key={col.status}
                  column={col}
                  tasks={filteredTasks.filter((t) => t.status === col.status)}
                  isTeam={activeWorkspace?.type === "TEAM"}
                  showSpaceBadge={!activeProject}
                  canCreate={can("tasks:create")}
                  onOpenTask={openTask}
                  onAdd={() => {
                    setBoardModalStatus(col.status);
                    setBoardModalOpen(true);
                  }}
                  onMove={(taskId, status) => moveMutation.mutate({ id: taskId, status })}
                  onDelete={(taskId) => deleteTaskMutation.mutate(taskId)}
                />
              ))}
            </div>
          </div>
        </DndContext>
      ) : effectiveView === ("calendar" as ViewMode) ? (
        /* ---------- CALENDAR VIEW ---------- */
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[14px] font-semibold">{format(calendarMonth, "MMMM yyyy")}</h2>
            <div className="flex gap-1.5">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCalendarMonth((m) => subMonths(m, 1))}
              >
                Prev
              </Button>
              <Button variant="outline" size="sm" onClick={() => setCalendarMonth(new Date())}>
                Today
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCalendarMonth((m) => addMonths(m, 1))}
              >
                Next
              </Button>
            </div>
          </div>
          <div className="overflow-hidden rounded-[12px] border border-[#e5e7eb] dark:border-[#232327]">
            <div className="grid grid-cols-7 border-b border-[#e5e7eb] bg-[#fafafa] text-center text-[11px] font-medium text-[#6b7280] dark:border-[#232327] dark:bg-[#16161a]">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                <div key={d} className="py-2">{d}</div>
              ))}
            </div>
            <div className="grid grid-cols-7">
              {calDays.map((day) => {
                const items = filteredTasks.filter(
                  (t) => t.dueDate && isSameDay(new Date(t.dueDate), day)
                );
                return (
                  <div
                    key={day.toISOString()}
                    className={cn(
                      "min-h-[92px] border-b border-r border-[#f1f3f5] p-1.5 dark:border-[#1e1e23]",
                      !isSameMonth(day, calendarMonth) && "bg-[#fafafa]/60 opacity-45 dark:bg-[#111114]"
                    )}
                  >
                    <div className="flex items-center justify-between px-1">
                      <span
                        className={cn(
                          "flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-medium",
                          isSameDay(day, new Date()) && "bg-[#0b6ef6] text-white"
                        )}
                      >
                        {format(day, "d")}
                      </span>
                      {can("tasks:create") && (
                        <button
                          type="button"
                          onClick={() =>
                            openQuickTask({
                              projectId: activeProject?.id,
                              dueDate: format(day, "yyyy-MM-dd"),
                            })
                          }
                          className="text-[#9ca3af] opacity-0 hover:text-[#0f172a] [div:hover>&]:opacity-100"
                        >
                          <HIcon icon={PlusSignIcon} size={11} />
                        </button>
                      )}
                    </div>
                    <div className="mt-1 space-y-1">
                      {items.slice(0, 3).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => openTask(t.id)}
                          className="block w-full truncate rounded-[5px] bg-[#e8f4fe] px-1.5 py-0.5 text-left text-[10.5px] font-medium text-[#0369a1] dark:bg-sky-950/60 dark:text-sky-300"
                        >
                          {t.title}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        /* ---------- TIMELINE VIEW (real Gantt bars from startDate/createdAt -> dueDate) ---------- */
        <div className="overflow-x-auto rounded-[12px] border border-[#e5e7eb] dark:border-[#232327]">
          <div className="min-w-[860px]">
            <div className="grid grid-cols-[220px_1fr] border-b border-[#e5e7eb] bg-[#fafafa] text-[11px] font-medium text-[#6b7280] dark:border-[#232327] dark:bg-[#16161a]">
              <div className="border-r border-[#e5e7eb] px-3 py-2 dark:border-[#232327]">Task</div>
              <div className="grid" style={{ gridTemplateColumns: `repeat(${timelineDays.length}, minmax(0, 1fr))` }}>
                {timelineDays.map((d) => (
                  <div
                    key={d.toISOString()}
                    className={cn(
                      "border-r border-[#f1f3f5] py-2 text-center text-[10px] dark:border-[#1e1e23]",
                      isSameDay(d, new Date()) && "bg-[#e8f4fe]/70 font-semibold text-[#0b6ef6]"
                    )}
                  >
                    {format(d, "d")}
                  </div>
                ))}
              </div>
            </div>
            {filteredTasks.filter((t) => t.dueDate).map((t) => {
              const s = new Date(t.startDate || t.createdAt);
              const e = new Date(t.dueDate!);
              const startIdx = Math.max(0, differenceInCalendarDays(s, timelineStart));
              const endIdx = Math.min(timelineDays.length - 1, Math.max(startIdx, differenceInCalendarDays(e, timelineStart)));
              const widthPct = ((endIdx - startIdx + 1) / timelineDays.length) * 100;
              const leftPct = (startIdx / timelineDays.length) * 100;
              return (
                <div
                  key={t.id}
                  className="grid grid-cols-[220px_1fr] border-b border-[#f1f3f5] last:border-b-0 dark:border-[#1e1e23]"
                >
                  <button
                    type="button"
                    onClick={() => openTask(t.id)}
                    className="truncate border-r border-[#e5e7eb] px-3 py-2.5 text-left text-[12.5px] font-medium hover:bg-[#fafafa] dark:border-[#232327]"
                  >
                    {t.title}
                  </button>
                  <div className="relative flex items-center py-2">
                    <button
                      type="button"
                      onClick={() => openTask(t.id)}
                      style={{
                        left: `${leftPct}%`,
                        width: `${Math.max(widthPct, 5)}%`,
                        backgroundColor: t.project.color,
                      }}
                      className="absolute h-6 truncate rounded-[6px] px-2 text-left text-[10.5px] font-medium text-white"
                    >
                      {t.code}
                    </button>
                  </div>
                </div>
              );
            })}
            {filteredTasks.filter((t) => t.dueDate).length === 0 && (
              <p className="py-10 text-center text-[12.5px] text-[#8b8f98]">
                Add due dates to tasks to plot them on the Timeline.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Activity Slide-Over Drawer (live PostgreSQL ActivityLog) */}
      {activityOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="fixed inset-0 bg-black/20" onClick={() => setActivityOpen(false)} />
          <aside className="relative z-10 flex h-full w-full max-w-sm flex-col border-l border-[#e5e7eb] bg-white dark:border-[#232327] dark:bg-[#111114]">
            <div className="flex h-[54px] items-center justify-between border-b border-[#e5e7eb] px-4 dark:border-[#232327]">
              <h3 className="text-[14px] font-semibold">Activity</h3>
              <button
                type="button"
                onClick={() => setActivityOpen(false)}
                className="flex h-7 w-7 items-center justify-center rounded-md text-[#71717a] hover:bg-[#f2f3f5]"
              >
                <HIcon icon={Cancel01Icon} size={15} />
              </button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {activities.map((a) => (
                <div
                  key={a.id}
                  className="flex items-start gap-2.5 border-b border-[#f1f3f5] pb-3 last:border-b-0 dark:border-[#1e1e23]"
                >
                  <UserAvatar user={a.actor} size="xs" />
                  <div className="min-w-0 flex-1 text-[12.5px]">
                    <p className="text-[#0f172a] dark:text-[#f4f4f5]">{a.summary}</p>
                    <p className="mt-0.5 text-[11px] text-[#8b8f98]">{timeAgo(a.createdAt)}</p>
                  </div>
                </div>
              ))}
              {activities.length === 0 && (
                <p className="py-10 text-center text-[12.5px] text-[#8b8f98]">
                  No activity recorded yet.
                </p>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Members & Invite Dialog */}
      <Dialog open={memberOpen} onOpenChange={setMemberOpen}>
        <DialogContent className="border-[#e5e7eb] shadow-none">
          <DialogHeader>
            <DialogTitle>Members ({members.length})</DialogTitle>
            <DialogDescription>Manage access roles and invite teammates.</DialogDescription>
          </DialogHeader>
          <div className="max-h-60 space-y-2 overflow-y-auto">
            {members.map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between rounded-[9px] border border-[#f1f3f5] px-3 py-2 dark:border-[#232327]"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <UserAvatar user={m.user} size="xs" />
                  <div className="min-w-0">
                    <p className="truncate text-[12.5px] font-medium">{m.user.name}</p>
                    <p className="truncate text-[11px] text-muted-foreground">{m.user.email}</p>
                  </div>
                </div>
                <span className="rounded-full bg-[#f2f3f5] px-2 py-0.5 text-[10.5px] font-medium text-[#374151] dark:bg-[#232329] dark:text-[#d4d4d8]">
                  {ROLE_LABELS[m.role]}
                </span>
              </div>
            ))}
          </div>

          {can("members:invite") && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                inviteMutation.mutate();
              }}
              className="space-y-2.5 border-t pt-4"
            >
              <input
                type="text"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="Email or @username (optional — double opt-in)"
                className="h-9 w-full rounded-[9px] border border-[#e2e5ea] bg-background px-3 text-[12.5px] outline-none placeholder:text-muted-foreground focus:border-[#a1a1aa] focus:ring-1 focus:ring-[#a1a1aa]/30 dark:border-[#27272c]"
              />
              <div className="flex gap-2">
                <Select
                  value={inviteRole}
                  onValueChange={(v) => setInviteRole(v as WorkspaceRole)}
                >
                  <SelectTrigger className="h-9 flex-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {WORKSPACE_ROLES.filter((r) => r !== "OWNER").map((r) => (
                      <SelectItem key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  type="submit"
                  size="sm"
                  className="h-9"
                  disabled={inviteMutation.isPending}
                >
                  {inviteMutation.isPending ? "Creating..." : "Invite"}
                </Button>
              </div>
              {generatedCode && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[9px] border border-[#e5e7eb] bg-[#fafafa] px-3 py-2 dark:border-[#27272c] dark:bg-[#17171b]">
                  <span className="font-mono text-[13px] font-semibold tracking-wider">
                    {generatedCode}
                  </span>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        const url = `${window.location.origin}/join/${encodeURIComponent(generatedCode)}`;
                        navigator.clipboard.writeText(url);
                        toast.success("Invite link copied");
                      }}
                      className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#0f172a] hover:underline dark:text-white"
                    >
                      <HIcon icon={CopyLinkIcon} size={13} /> Copy link
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(generatedCode);
                        toast.success("Copied invite code");
                      }}
                      className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#52525b] hover:text-[#0f172a] dark:text-[#a1a1aa]"
                    >
                      <HIcon icon={Copy01Icon} size={13} /> Code
                    </button>
                  </div>
                </div>
              )}
            </form>
          )}
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setMemberOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Clean Zero-Scroll Board Task Create Modal */}
      <BoardTaskModal
        open={boardModalOpen}
        onOpenChange={setBoardModalOpen}
        defaultStatus={boardModalStatus}
        defaultProjectId={activeProject?.id}
      />
    </div>
  );
}
