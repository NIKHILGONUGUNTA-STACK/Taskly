import { useState } from "react";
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
  HiOutlineChatBubbleLeftRight,
  HiOutlineFolder,
  HiOutlineFolderPlus,
  HiOutlinePlus,
  HiOutlineSquares2X2,
  HiOutlineListBullet,
} from "react-icons/hi2";
import { toast } from "sonner";
import {
  type FolderDTO,
  type ProjectDTO,
  type TaskDTO,
  type TaskStatus,
  type TeamDTO,
} from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { formatShortDate } from "@/lib/utils";
import type { OutletContextValue } from "@/components/layout/AppShell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Progress, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/primitives";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState, PriorityBadge, StatusBadge, UserAvatar } from "@/components/shared";

const COLUMNS: { status: TaskStatus; label: string; dot: string }[] = [
  { status: "BACKLOG", label: "Backlog", dot: "bg-slate-400" },
  { status: "TODO", label: "To Do", dot: "bg-primary" },
  { status: "IN_PROGRESS", label: "In Progress", dot: "bg-amber-500" },
  { status: "IN_REVIEW", label: "In Review", dot: "bg-indigo-500" },
  { status: "DONE", label: "Done", dot: "bg-emerald-500" },
];

function KanbanCard({ task, onOpen }: { task: TaskDTO; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: task.id,
  });
  const style = transform
    ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` }
    : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      onClick={onOpen}
      className={`cursor-grab rounded-xl border bg-card p-3.5 shadow-sm transition active:cursor-grabbing hover:border-primary/40 ${
        isDragging ? "z-50 opacity-80 shadow-lg ring-2 ring-primary/40" : ""
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] font-semibold text-primary">{task.code}</span>
        <PriorityBadge priority={task.priority} />
      </div>
      <p className="mt-2 text-sm font-semibold leading-snug text-foreground">{task.title}</p>
      <div className="mt-3 flex items-center justify-between">
        <span className="text-[11px] text-muted-foreground">
          {formatShortDate(task.dueDate)}
        </span>
        {task.assignee && <UserAvatar user={task.assignee} size="xs" />}
      </div>
    </div>
  );
}

function KanbanColumn({
  status,
  label,
  dot,
  tasks,
  onOpenTask,
}: {
  status: TaskStatus;
  label: string;
  dot: string;
  tasks: TaskDTO[];
  onOpenTask: (id: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  return (
    <div
      ref={setNodeRef}
      className={`flex min-h-[380px] w-72 shrink-0 flex-col rounded-2xl border p-3 transition ${
        isOver ? "border-primary bg-primary/5" : "bg-card/60"
      }`}
    >
      <div className="mb-3 flex items-center justify-between px-1">
        <div className="flex items-center gap-2">
          <span className={`h-2.5 w-2.5 rounded-full ${dot}`} />
          <span className="text-sm font-semibold">{label}</span>
        </div>
        <Badge variant="outline">{tasks.length}</Badge>
      </div>
      <div className="flex flex-1 flex-col gap-2.5">
        {tasks.map((t) => (
          <KanbanCard key={t.id} task={t} onOpen={() => onOpenTask(t.id)} />
        ))}
      </div>
    </div>
  );
}

export function ProjectsPage() {
  const { activeWorkspace, can } = useAuth();
  const { openTask, openQuickTask } = useOutletContext<OutletContextValue>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const wid = activeWorkspace?.workspaceId;

  const [view, setView] = useState<"board" | "list">("board");
  const [folderDialog, setFolderDialog] = useState(false);
  const [projectDialog, setProjectDialog] = useState(false);
  const [folderName, setFolderName] = useState("");
  const [pName, setPName] = useState("");
  const [pKey, setPKey] = useState("");
  const [pDesc, setPDesc] = useState("");
  const [pFolder, setPFolder] = useState("");
  const [pTeam, setPTeam] = useState("");
  const [pColor, setPColor] = useState("#1D63ED");

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  );

  const { data: folders = [] } = useQuery({
    queryKey: ["folders", wid],
    queryFn: () => api.get<FolderDTO[]>(`/workspaces/${wid}/folders`),
    enabled: Boolean(wid),
  });

  const { data: teams = [] } = useQuery({
    queryKey: ["teams", wid],
    queryFn: () => api.get<TeamDTO[]>(`/workspaces/${wid}/teams`),
    enabled: Boolean(wid),
  });

  const { data: projects = [] } = useQuery({
    queryKey: ["projects", wid],
    queryFn: () => api.get<ProjectDTO[]>(`/workspaces/${wid}/projects`),
    enabled: Boolean(wid),
  });

  const activeProjectId = params.get("project") || projects[0]?.id || "";
  const activeProject = projects.find((p) => p.id === activeProjectId) ?? null;

  const { data: tasks = [] } = useQuery({
    queryKey: ["tasks", wid, activeProjectId],
    queryFn: () =>
      api.get<TaskDTO[]>(`/workspaces/${wid}/tasks?projectId=${activeProjectId}`),
    enabled: Boolean(wid && activeProjectId),
  });

  const createFolderMutation = useMutation({
    mutationFn: () => api.post(`/workspaces/${wid}/folders`, { name: folderName.trim() }),
    onSuccess: () => {
      toast.success("Folder created");
      setFolderName("");
      setFolderDialog(false);
      qc.invalidateQueries({ queryKey: ["folders", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const createProjectMutation = useMutation({
    mutationFn: () =>
      api.post<ProjectDTO>(`/workspaces/${wid}/projects`, {
        name: pName.trim(),
        key: pKey.trim().toUpperCase(),
        description: pDesc.trim() || undefined,
        color: pColor,
        folderId: pFolder || null,
        teamId: pTeam || null,
      }),
    onSuccess: (created) => {
      toast.success(`Project "${created.name}" & linked chat channel created!`);
      setPName("");
      setPKey("");
      setPDesc("");
      setProjectDialog(false);
      qc.invalidateQueries({ queryKey: ["projects", wid] });
      qc.invalidateQueries({ queryKey: ["folders", wid] });
      setParams({ project: created.id });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const moveMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: TaskStatus }) =>
      api.post(`/workspaces/${wid}/tasks/${id}/move`, { status, position: 0 }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tasks", wid] });
      qc.invalidateQueries({ queryKey: ["projects", wid] });
      qc.invalidateQueries({ queryKey: ["dashboard", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  function onDragEnd(event: DragEndEvent) {
    const taskId = String(event.active.id);
    const nextStatus = event.over?.id as TaskStatus | undefined;
    if (!nextStatus || !COLUMNS.some((c) => c.status === nextStatus)) return;
    const task = tasks.find((t) => t.id === taskId);
    if (!task || task.status === nextStatus) return;
    moveMutation.mutate({ id: taskId, status: nextStatus });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Folders & Projects</h1>
          <p className="text-sm text-muted-foreground">
            Organize folders, sprint boards, and list views connected to project chat channels.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {can("folders:manage") && (
            <Button variant="outline" size="sm" onClick={() => setFolderDialog(true)}>
              <HiOutlineFolderPlus className="h-4 w-4" />
              New Folder
            </Button>
          )}
          {can("projects:manage") && (
            <Button size="sm" onClick={() => setProjectDialog(true)}>
              <HiOutlinePlus className="h-4 w-4" />
              New Project
            </Button>
          )}
        </div>
      </div>

      {/* Folder + Project Selector Row */}
      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="p-4 lg:col-span-3 space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Workspace Hierarchy
          </p>
          {folders.map((folder) => {
            const folderProjects = projects.filter((p) => p.folderId === folder.id);
            return (
              <div key={folder.id} className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-semibold text-foreground/90">
                  <HiOutlineFolder className="h-4 w-4" style={{ color: folder.color }} />
                  {folder.name}
                  <span className="ml-auto text-[10px] text-muted-foreground">
                    {folderProjects.length}
                  </span>
                </div>
                <div className="space-y-1 pl-5">
                  {folderProjects.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => setParams({ project: p.id })}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                        p.id === activeProjectId
                          ? "bg-primary/10 font-semibold text-primary"
                          : "text-muted-foreground hover:bg-muted hover:text-foreground"
                      }`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: p.color }} />
                        {p.name}
                      </span>
                      <span className="text-[10px]">{p.progress}%</span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}

          {projects.filter((p) => !p.folderId).length > 0 && (
            <div className="space-y-1 pt-2 border-t">
              <p className="text-[11px] font-semibold text-muted-foreground">General</p>
              {projects
                .filter((p) => !p.folderId)
                .map((p) => (
                  <button
                    key={p.id}
                    onClick={() => setParams({ project: p.id })}
                    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                      p.id === activeProjectId
                        ? "bg-primary/10 font-semibold text-primary"
                        : "text-muted-foreground hover:bg-muted"
                    }`}
                  >
                    <span className="truncate">{p.name}</span>
                    <span className="text-[10px]">{p.progress}%</span>
                  </button>
                ))}
            </div>
          )}
        </Card>

        {/* Active Project Board / List */}
        <div className="space-y-4 lg:col-span-9 min-w-0">
          {!activeProject ? (
            <EmptyState
              icon={<HiOutlineFolder />}
              title="No projects yet"
              description="Create your first project to organize tasks on a drag-and-drop Kanban board."
            />
          ) : (
            <>
              <Card className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-3 w-3 rounded-full"
                        style={{ backgroundColor: activeProject.color }}
                      />
                      <h2 className="text-lg font-bold">{activeProject.name}</h2>
                      <Badge variant="outline">{activeProject.key}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {activeProject.description || "Project board & deliverables"}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {activeProject.linkedChannelId && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          navigate(`/app/chat?channel=${activeProject.linkedChannelId}`)
                        }
                      >
                        <HiOutlineChatBubbleLeftRight className="h-4 w-4" />
                        Channel
                      </Button>
                    )}
                    <div className="inline-flex rounded-xl bg-muted p-0.5">
                      <button
                        onClick={() => setView("board")}
                        className={`rounded-lg p-1.5 ${
                          view === "board" ? "bg-card shadow-sm text-primary" : "text-muted-foreground"
                        }`}
                        title="Board view"
                      >
                        <HiOutlineSquares2X2 className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => setView("list")}
                        className={`rounded-lg p-1.5 ${
                          view === "list" ? "bg-card shadow-sm text-primary" : "text-muted-foreground"
                        }`}
                        title="List view"
                      >
                        <HiOutlineListBullet className="h-4 w-4" />
                      </button>
                    </div>
                    {can("tasks:create") && (
                      <Button
                        size="sm"
                        onClick={() => openQuickTask({ projectId: activeProject.id })}
                      >
                        <HiOutlinePlus className="h-4 w-4" />
                        Add Task
                      </Button>
                    )}
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-3">
                  <Progress value={activeProject.progress} className="h-2 flex-1" />
                  <span className="text-xs font-semibold text-primary">
                    {activeProject.progress}% ({activeProject.completedCount}/{activeProject.taskCount})
                  </span>
                </div>
              </Card>

              {view === "board" ? (
                <DndContext sensors={sensors} onDragEnd={onDragEnd}>
                  <div className="flex gap-4 overflow-x-auto pb-4">
                    {COLUMNS.map((col) => (
                      <KanbanColumn
                        key={col.status}
                        status={col.status}
                        label={col.label}
                        dot={col.dot}
                        tasks={tasks.filter((t) => t.status === col.status)}
                        onOpenTask={openTask}
                      />
                    ))}
                  </div>
                </DndContext>
              ) : (
                <Card className="divide-y overflow-hidden">
                  {tasks.map((t) => (
                    <button
                      key={t.id}
                      onClick={() => openTask(t.id)}
                      className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-muted/40"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="mr-2 font-mono text-xs font-semibold text-primary">
                          {t.code}
                        </span>
                        <span className="text-sm font-medium">{t.title}</span>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <StatusBadge status={t.status} />
                        <PriorityBadge priority={t.priority} />
                        <span className="w-16 text-right text-xs text-muted-foreground">
                          {formatShortDate(t.dueDate)}
                        </span>
                        {t.assignee && <UserAvatar user={t.assignee} size="xs" />}
                      </div>
                    </button>
                  ))}
                </Card>
              )}
            </>
          )}
        </div>
      </div>

      {/* Create Folder Dialog */}
      <Dialog open={folderDialog} onOpenChange={setFolderDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Folder</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (folderName.trim()) createFolderMutation.mutate();
            }}
            className="space-y-4"
          >
            <div>
              <Label>Folder name</Label>
              <Input
                value={folderName}
                onChange={(e) => setFolderName(e.target.value)}
                placeholder="e.g. Q1 Roadmap"
                className="mt-1.5"
                required
              />
            </div>
            <DialogFooter>
              <Button type="submit">Create Folder</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Create Project Dialog */}
      <Dialog open={projectDialog} onOpenChange={setProjectDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Project</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (pName.trim() && pKey.trim()) createProjectMutation.mutate();
            }}
            className="space-y-3.5"
          >
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <Label>Project Name</Label>
                <Input
                  value={pName}
                  onChange={(e) => {
                    setPName(e.target.value);
                    if (!pKey) setPKey(e.target.value.replace(/[^a-zA-Z]/g, "").slice(0, 3).toUpperCase());
                  }}
                  placeholder="Mobile App v3"
                  className="mt-1.5"
                  required
                />
              </div>
              <div>
                <Label>Key</Label>
                <Input
                  value={pKey}
                  onChange={(e) => setPKey(e.target.value.toUpperCase().slice(0, 6))}
                  placeholder="MOB"
                  className="mt-1.5"
                  required
                />
              </div>
            </div>
            <div>
              <Label>Description</Label>
              <Textarea
                value={pDesc}
                onChange={(e) => setPDesc(e.target.value)}
                placeholder="Goals and deliverables..."
                className="mt-1.5"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Folder</Label>
                <Select value={pFolder} onValueChange={setPFolder}>
                  <SelectTrigger className="mt-1.5">
                    <SelectValue placeholder="None" />
                  </SelectTrigger>
                  <SelectContent>
                    {folders.map((f) => (
                      <SelectItem key={f.id} value={f.id}>{f.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Team</Label>
                <Select value={pTeam} onValueChange={setPTeam}>
                  <SelectTrigger className="mt-1.5">
                    <SelectValue placeholder="None" />
                  </SelectTrigger>
                  <SelectContent>
                    {teams.map((t) => (
                      <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {["#1D63ED", "#6366F1", "#0EA5E9", "#10B981", "#F59E0B", "#EF4444"].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setPColor(c)}
                  className={`h-7 w-7 rounded-full transition ${pColor === c ? "ring-2 ring-offset-2 ring-primary" : ""}`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
            <DialogFooter>
              <Button type="submit" disabled={createProjectMutation.isPending}>
                Create Project & Channel
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
