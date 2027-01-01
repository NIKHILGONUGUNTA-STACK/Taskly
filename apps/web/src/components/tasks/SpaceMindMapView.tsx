import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  Add01Icon,
  Calendar01Icon,
  CheckmarkCircle02Icon,
  MinusSignIcon,
  PlusSignIcon,
} from "@hugeicons/core-free-icons";
import type { MilestoneDTO, ProjectDTO, TaskDTO } from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/utils";
import { UserAvatar } from "@/components/shared";

type GroupMode = "status" | "priority" | "milestone";

interface BranchGroup {
  id: string;
  label: string;
  dotColor: string;
  tasks: TaskDTO[];
}

interface EdgePath {
  key: string;
  d: string;
  color: string;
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
  return <HugeiconsIcon icon={icon} size={size} strokeWidth={1.65} className={className} />;
}

const EMPTY_MILESTONES: MilestoneDTO[] = [];

function sameEdges(a: EdgePath[], b: EdgePath[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i].key !== b[i].key || a[i].d !== b[i].d || a[i].color !== b[i].color) {
      return false;
    }
  }
  return true;
}

const PRIORITY_DOT: Record<TaskDTO["priority"], string> = {
  URGENT: "#ef4444",
  HIGH: "#f97316",
  MEDIUM: "#f59e0b",
  LOW: "#94a3b8",
};

const STATUS_META: { status: TaskDTO["status"]; label: string; color: string }[] = [
  { status: "TODO", label: "To do", color: "#94a3b8" },
  { status: "IN_PROGRESS", label: "In progress", color: "#0ea5e9" },
  { status: "IN_REVIEW", label: "In review", color: "#8b5cf6" },
  { status: "BLOCKED", label: "Blocked", color: "#ef4444" },
  { status: "DONE", label: "Completed", color: "#10b981" },
  { status: "BACKLOG", label: "Backlog", color: "#64748b" },
];

export function SpaceMindMapView({
  project,
  tasks,
  canCreate,
  onOpenTask,
  onQuickAdd,
}: {
  project: ProjectDTO;
  tasks: TaskDTO[];
  canCreate: boolean;
  onOpenTask: (taskId: string) => void;
  onQuickAdd: () => void;
}) {
  const { activeWorkspace } = useAuth();
  const wid = activeWorkspace?.workspaceId;

  const [groupBy, setGroupBy] = useState<GroupMode>("status");
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [zoom, setZoom] = useState(1);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const groupRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const taskRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const [edges, setEdges] = useState<EdgePath[]>([]);

  const { data: milestones = EMPTY_MILESTONES } = useQuery({
    queryKey: ["milestones", wid, project.id],
    queryFn: () =>
      api.get<MilestoneDTO[]>(`/workspaces/${wid}/projects/${project.id}/milestones`),
    enabled: Boolean(wid && groupBy === "milestone"),
  });

  const groups = useMemo<BranchGroup[]>(() => {
    if (groupBy === "priority") {
      return (
        [
          { id: "URGENT", label: "Urgent", dotColor: PRIORITY_DOT.URGENT },
          { id: "HIGH", label: "High", dotColor: PRIORITY_DOT.HIGH },
          { id: "MEDIUM", label: "Medium", dotColor: PRIORITY_DOT.MEDIUM },
          { id: "LOW", label: "Low", dotColor: PRIORITY_DOT.LOW },
        ] as const
      )
        .map((g) => ({
          ...g,
          tasks: tasks.filter((t) => t.priority === g.id),
        }))
        .filter((g) => g.tasks.length > 0);
    }

    if (groupBy === "milestone") {
      const mGroups: BranchGroup[] = milestones.map((m) => ({
        id: m.id,
        label: m.title,
        dotColor: m.status === "COMPLETED" ? "#10b981" : "#0b6ef6",
        tasks: tasks.filter((t) => t.milestoneId === m.id),
      }));
      const unassigned = tasks.filter(
        (t) => !t.milestoneId || !milestones.some((m) => m.id === t.milestoneId)
      );
      if (unassigned.length > 0) {
        mGroups.push({
          id: "unassigned",
          label: "Unassigned",
          dotColor: "#94a3b8",
          tasks: unassigned,
        });
      }
      return mGroups;
    }

    return STATUS_META.map((s) => ({
      id: s.status,
      label: s.label,
      dotColor: s.color,
      tasks: tasks.filter((t) => t.status === s.status),
    })).filter((g) => g.tasks.length > 0);
  }, [groupBy, tasks, milestones]);

  const recomputeEdges = useCallback(() => {
    const canvas = canvasRef.current;
    const root = rootRef.current;
    if (!canvas || !root) {
      setEdges((prev) => (prev.length === 0 ? prev : []));
      return;
    }
    const cRect = canvas.getBoundingClientRect();
    const rRect = root.getBoundingClientRect();
    const inv = zoom ? 1 / zoom : 1;

    const rx = (rRect.right - cRect.left) * inv;
    const ry = (rRect.top + rRect.height / 2 - cRect.top) * inv;
    const next: EdgePath[] = [];

    for (const g of groups) {
      const gEl = groupRefs.current.get(g.id);
      if (!gEl) continue;
      const gRect = gEl.getBoundingClientRect();
      const gxLeft = (gRect.left - cRect.left) * inv;
      const gxRight = (gRect.right - cRect.left) * inv;
      const gy = (gRect.top + gRect.height / 2 - cRect.top) * inv;
      const cpx1 = rx + (gxLeft - rx) * 0.5;
      next.push({
        key: `r-${g.id}`,
        d: `M ${rx} ${ry} C ${cpx1} ${ry}, ${cpx1} ${gy}, ${gxLeft} ${gy}`,
        color: g.dotColor,
      });

      if (!collapsed[g.id]) {
        for (const t of g.tasks) {
          const tEl = taskRefs.current.get(t.id);
          if (!tEl) continue;
          const tRect = tEl.getBoundingClientRect();
          const tx = (tRect.left - cRect.left) * inv;
          const ty = (tRect.top + tRect.height / 2 - cRect.top) * inv;
          const cpx2 = gxRight + (tx - gxRight) * 0.5;
          next.push({
            key: `g-${g.id}-${t.id}`,
            d: `M ${gxRight} ${gy} C ${cpx2} ${gy}, ${cpx2} ${ty}, ${tx} ${ty}`,
            color: "#cbd5e1",
          });
        }
      }
    }
    setEdges((prev) => (sameEdges(prev, next) ? prev : next));
  }, [groups, collapsed, zoom]);

  useLayoutEffect(() => {
    recomputeEdges();
    const raf = window.requestAnimationFrame(recomputeEdges);
    const canvas = canvasRef.current;
    if (!canvas) return () => window.cancelAnimationFrame(raf);
    const ro = new ResizeObserver(() => recomputeEdges());
    ro.observe(canvas);
    window.addEventListener("resize", recomputeEdges);
    return () => {
      window.cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("resize", recomputeEdges);
    };
  }, [recomputeEdges]);

  const allCollapsed = groups.length > 0 && groups.every((g) => collapsed[g.id]);
  const toggleAll = () => {
    if (allCollapsed) {
      setCollapsed({});
    } else {
      const next: Record<string, boolean> = {};
      for (const g of groups) next[g.id] = true;
      setCollapsed(next);
    }
  };

  return (
    <div className="overflow-hidden rounded-[14px] border border-[#e5e7eb] bg-white dark:border-[#232327] dark:bg-[#141418]">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#eceef1] px-3.5 py-2.5 dark:border-[#232327]">
        <div className="flex items-center gap-2">
          <span className="text-[11.5px] font-medium text-[#8b8f98]">Group by</span>
          <div className="inline-flex items-center rounded-full border border-[#e5e7eb] bg-[#f9f9f8] p-0.5 dark:border-[#27272c] dark:bg-[#111114]">
            {(
              [
                { id: "status", label: "Status" },
                { id: "priority", label: "Priority" },
                { id: "milestone", label: "Milestone" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setGroupBy(opt.id);
                  setCollapsed({});
                }}
                className={cn(
                  "rounded-full px-2.5 py-0.5 text-[11.5px] font-medium transition",
                  groupBy === opt.id
                    ? "bg-white text-[#0f172a] border border-[#e5e7eb] dark:border-[#303038] dark:bg-[#1c1c22] dark:text-white"
                    : "text-[#71717a] hover:text-[#0f172a] dark:hover:text-white"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {groups.length > 0 && (
            <button
              type="button"
              onClick={toggleAll}
              className="rounded-full border border-[#e5e7eb] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#52525b] transition hover:bg-[#f5f6f8] dark:border-[#27272c] dark:bg-[#17171b] dark:text-[#d4d4d8]"
            >
              {allCollapsed ? "Expand all" : "Collapse all"}
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center rounded-full border border-[#e5e7eb] bg-[#f9f9f8] px-1 py-0.5 dark:border-[#27272c] dark:bg-[#111114]">
            <button
              type="button"
              aria-label="Zoom out"
              onClick={() => setZoom((z) => Math.max(0.65, Number((z - 0.1).toFixed(2))))}
              className="flex h-6 w-6 items-center justify-center rounded-full text-[#52525b] hover:bg-[#e5e7eb] dark:hover:bg-[#232329]"
            >
              <HIcon icon={MinusSignIcon} size={12} />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="px-1.5 text-[11px] font-medium tabular-nums text-[#374151] dark:text-[#d4d4d8]"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              aria-label="Zoom in"
              onClick={() => setZoom((z) => Math.min(1.25, Number((z + 0.1).toFixed(2))))}
              className="flex h-6 w-6 items-center justify-center rounded-full text-[#52525b] hover:bg-[#e5e7eb] dark:hover:bg-[#232329]"
            >
              <HIcon icon={Add01Icon} size={12} />
            </button>
          </div>
          {canCreate && (
            <button
              type="button"
              onClick={onQuickAdd}
              className="inline-flex h-7 items-center gap-1 rounded-full bg-[#0b6ef6] px-3 text-[11.5px] font-medium text-white transition hover:bg-[#095bd1]"
            >
              <HIcon icon={PlusSignIcon} size={12} />
              Add task
            </button>
          )}
        </div>
      </div>

      {/* Dotted interactive canvas */}
      <div
        className="relative min-h-[500px] overflow-auto bg-[#fbfbfa] dark:bg-[#101013]"
        style={{
          backgroundImage:
            "radial-gradient(circle, rgba(148,163,184,0.28) 1px, transparent 1px)",
          backgroundSize: "20px 20px",
        }}
      >
        {groups.length === 0 ? (
          <div className="flex min-h-[500px] flex-col items-center justify-center px-6 text-center">
            <p className="text-[13.5px] font-semibold text-[#0f172a] dark:text-white">
              Nothing mapped yet
            </p>
            <p className="mt-1 max-w-sm text-[12px] text-[#8b8f98]">
              Add tasks to {project.name} to visualize branches across statuses, priorities, and
              milestones.
            </p>
            {canCreate && (
              <button
                type="button"
                onClick={onQuickAdd}
                className="mt-4 inline-flex h-8 items-center gap-1.5 rounded-full bg-[#0b6ef6] px-4 text-[12px] font-medium text-white hover:bg-[#095bd1]"
              >
                <HIcon icon={PlusSignIcon} size={13} /> Add task
              </button>
            )}
          </div>
        ) : (
          <div
            ref={canvasRef}
            className="relative inline-flex min-w-full origin-top-left items-center gap-16 px-8 py-10"
            style={{ transform: `scale(${zoom})` }}
          >
            {/* SVG connector curves */}
            <svg
              className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
              aria-hidden="true"
            >
              {edges.map((e) => (
                <path
                  key={e.key}
                  d={e.d}
                  fill="none"
                  stroke={e.color}
                  strokeWidth={1.5}
                  strokeOpacity={e.color === "#cbd5e1" ? 0.7 : 0.55}
                />
              ))}
            </svg>

            {/* Root node */}
            <div
              ref={rootRef}
              className="relative z-10 w-[220px] shrink-0 rounded-[12px] border border-[#d4d4d8] bg-white p-4 dark:border-[#303038] dark:bg-[#17171c]"
            >
              <div className="flex items-center gap-2.5">
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] text-[12px] font-bold text-white"
                  style={{ backgroundColor: project.color }}
                >
                  {(project.key || project.name || "PR").slice(0, 2)}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[13.5px] font-semibold text-[#0f172a] dark:text-white">
                    {project.name}
                  </p>
                  <p className="text-[11px] tabular-nums text-[#8b8f98]">
                    {tasks.length} {tasks.length === 1 ? "task" : "tasks"} · {project.progress ?? 0}%
                  </p>
                </div>
              </div>
              <div className="mt-3 h-[4px] w-full overflow-hidden rounded-full bg-[#eceef2] dark:bg-[#27272f]">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${project.progress ?? 0}%`,
                    backgroundColor: project.color,
                  }}
                />
              </div>
            </div>

            {/* Groups + Task leaf branches */}
            <div className="relative z-10 flex flex-col gap-5">
              {groups.map((g) => {
                const isCollapsed = Boolean(collapsed[g.id]);
                return (
                  <div key={g.id} className="flex items-center gap-14">
                    {/* Group node */}
                    <div
                      ref={(el) => {
                        if (el) groupRefs.current.set(g.id, el);
                        else groupRefs.current.delete(g.id);
                      }}
                      className="flex w-[180px] shrink-0 items-center justify-between gap-2 rounded-[10px] border border-[#e5e7eb] bg-white px-3 py-2.5 dark:border-[#2a2a32] dark:bg-[#17171c]"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: g.dotColor }}
                        />
                        <span className="truncate text-[12.5px] font-semibold text-[#0f172a] dark:text-white">
                          {g.label}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setCollapsed((prev) => ({ ...prev, [g.id]: !prev[g.id] }))
                        }
                        title={isCollapsed ? "Expand branch" : "Collapse branch"}
                        className="inline-flex h-5 min-w-[26px] shrink-0 items-center justify-center rounded-full bg-[#f1f3f5] px-1.5 text-[10.5px] font-medium tabular-nums text-[#52525b] transition hover:bg-[#e2e5ea] dark:bg-[#23232a] dark:text-[#d4d4d8]"
                      >
                        {isCollapsed ? `+${g.tasks.length}` : g.tasks.length}
                      </button>
                    </div>

                    {/* Task leaves */}
                    {!isCollapsed && g.tasks.length > 0 && (
                      <div className="flex flex-col gap-2">
                        {g.tasks.map((t) => {
                          const due = t.dueDate ? new Date(t.dueDate) : null;
                          const dueStr =
                            due && !Number.isNaN(due.getTime())
                              ? format(due, "dd MMM")
                              : null;
                          return (
                            <button
                              key={t.id}
                              ref={(el) => {
                                if (el) taskRefs.current.set(t.id, el);
                                else taskRefs.current.delete(t.id);
                              }}
                              type="button"
                              onClick={() => onOpenTask(t.id)}
                              className="flex w-[260px] items-center justify-between gap-2.5 rounded-[10px] border border-[#e5e7eb] bg-white px-3 py-2 text-left transition hover:border-[#a1a1aa] dark:border-[#27272e] dark:bg-[#17171c] dark:hover:border-[#52525b]"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  {t.status === "DONE" ? (
                                    <HIcon
                                      icon={CheckmarkCircle02Icon}
                                      size={12}
                                      className="shrink-0 text-[#10b981]"
                                    />
                                  ) : (
                                    <span
                                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                                      style={{
                                        backgroundColor: PRIORITY_DOT[t.priority],
                                      }}
                                    />
                                  )}
                                  <span className="font-mono text-[10px] text-[#8b8f98]">
                                    {t.code}
                                  </span>
                                  {dueStr && (
                                    <span className="ml-auto inline-flex shrink-0 items-center gap-0.5 text-[10px] tabular-nums text-[#8b8f98]">
                                      <HIcon icon={Calendar01Icon} size={10} />
                                      {dueStr}
                                    </span>
                                  )}
                                </div>
                                <p
                                  className={cn(
                                    "mt-0.5 truncate text-[12px] font-medium text-[#0f172a] dark:text-white",
                                    t.status === "DONE" && "line-through opacity-60"
                                  )}
                                >
                                  {t.title}
                                </p>
                              </div>
                              {t.assignee && (
                                <UserAvatar
                                  user={t.assignee}
                                  size="xs"
                                  className="h-5 w-5 shrink-0"
                                />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
