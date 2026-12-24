import { useState } from "react";
import { useOutletContext } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { HiOutlineCheckCircle, HiOutlinePlus } from "react-icons/hi2";
import type { TaskDTO } from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { formatShortDate, isOverdue } from "@/lib/utils";
import type { OutletContextValue } from "@/components/layout/AppShell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState, PriorityBadge, StatusBadge, UserAvatar } from "@/components/shared";

const SCOPES = [
  { key: "mine", label: "Assigned to Me" },
  { key: "all", label: "All Workspace" },
  { key: "today", label: "Due Today" },
  { key: "overdue", label: "Overdue" },
];

export function MyTasksPage() {
  const { activeWorkspace, can } = useAuth();
  const { openTask, openQuickTask } = useOutletContext<OutletContextValue>();
  const [scope, setScope] = useState("mine");
  const wid = activeWorkspace?.workspaceId;

  const { data: tasks = [] } = useQuery({
    queryKey: ["tasks", wid, "scope", scope],
    queryFn: () =>
      api.get<TaskDTO[]>(
        `/workspaces/${wid}/tasks${scope === "all" ? "" : `?scope=${scope}`}`
      ),
    enabled: Boolean(wid),
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">My Tasks</h1>
          <p className="text-sm text-muted-foreground">
            Track assigned deliverables, review statuses, and upcoming deadlines.
          </p>
        </div>
        {can("tasks:create") && (
          <Button size="sm" onClick={() => openQuickTask()}>
            <HiOutlinePlus className="h-4 w-4" />
            New Task
          </Button>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {SCOPES.map((s) => (
          <button
            key={s.key}
            onClick={() => setScope(s.key)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              scope === s.key
                ? "bg-primary text-primary-foreground shadow-sm"
                : "border bg-card text-muted-foreground hover:text-foreground"
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      {tasks.length === 0 ? (
        <EmptyState
          icon={<HiOutlineCheckCircle />}
          title="No tasks here"
          description="Nothing matches this filter right now. Create a task or switch scope."
        />
      ) : (
        <Card className="divide-y overflow-hidden">
          {tasks.map((t) => {
            const overdue = isOverdue(t.dueDate, t.status);
            return (
              <button
                key={t.id}
                onClick={() => openTask(t.id)}
                className="flex w-full flex-wrap items-center justify-between gap-3 p-4 text-left transition hover:bg-muted/40"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-primary">
                      {t.code}
                    </span>
                    <span className="truncate text-sm font-semibold">{t.title}</span>
                    {overdue && <Badge variant="destructive">Overdue</Badge>}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {t.project.name}
                    {t.assignedBy && t.assignedBy.id !== t.assignee?.id
                      ? ` · Assigned by ${t.assignedBy.name}`
                      : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2.5">
                  <StatusBadge status={t.status} />
                  <PriorityBadge priority={t.priority} />
                  <span
                    className={`w-16 text-right text-xs ${
                      overdue ? "font-semibold text-rose-500" : "text-muted-foreground"
                    }`}
                  >
                    {formatShortDate(t.dueDate)}
                  </span>
                  {t.assignee && <UserAvatar user={t.assignee} size="xs" />}
                </div>
              </button>
            );
          })}
        </Card>
      )}
    </div>
  );
}
