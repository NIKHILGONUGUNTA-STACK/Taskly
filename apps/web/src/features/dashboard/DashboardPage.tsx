import { useNavigate, useOutletContext } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import {
  HiOutlineCalendarDays,
  HiOutlineChatBubbleLeft,
  HiOutlineCheckCircle,
  HiOutlineClock,
  HiOutlineEllipsisHorizontal,
  HiOutlineExclamationTriangle,
  HiOutlinePlus,
  HiOutlineVideoCamera,
} from "react-icons/hi2";
import { toast } from "sonner";
import type { DashboardAnalyticsDTO } from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { formatShortDate } from "@/lib/utils";
import type { OutletContextValue } from "@/components/layout/AppShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/primitives";
import {
  AvatarStack,
  PriorityBadge,
  StatusBadge,
  UserAvatar,
} from "@/components/shared";

export function DashboardPage() {
  const { activeWorkspace, user, can } = useAuth();
  const { openTask, openQuickTask } = useOutletContext<OutletContextValue>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const wid = activeWorkspace?.workspaceId;

  const { data, isLoading } = useQuery({
    queryKey: ["dashboard", wid],
    queryFn: () =>
      api.get<DashboardAnalyticsDTO>(`/workspaces/${wid}/analytics/dashboard`),
    enabled: Boolean(wid),
  });

  const completeMutation = useMutation({
    mutationFn: (taskId: string) =>
      api.patch(`/workspaces/${wid}/tasks/${taskId}`, { status: "DONE" }),
    onSuccess: () => {
      toast.success("Task marked completed!");
      qc.invalidateQueries({ queryKey: ["dashboard", wid] });
      qc.invalidateQueries({ queryKey: ["tasks", wid] });
    },
  });

  if (isLoading || !data) {
    return (
      <div className="grid gap-5 md:grid-cols-3">
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <div key={n} className="h-44 animate-pulse rounded-2xl bg-card" />
        ))}
      </div>
    );
  }

  const maxPct = Math.max(...data.weeklyProgress.map((p) => p.percent), 1);
  const ringData = [
    { name: "Completed", value: Math.max(data.totals.completed, 0), color: "#1D63ED" },
    { name: "In Progress", value: Math.max(data.totals.inProgress + data.totals.inReview, 0), color: "#F59E0B" },
    {
      name: "Remaining",
      value: Math.max(
        data.totals.tasks - data.totals.completed - data.totals.inProgress - data.totals.inReview,
        data.totals.tasks === 0 ? 1 : 0
      ),
      color: "#E5ECF6",
    },
  ];

  const featured = data.featuredProject;

  return (
    <div className="space-y-6">
      {/* Header Greeting + Quick KPIs */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Good to see you, {user?.name.split(" ")[0]}
          </h1>
          <p className="text-sm text-muted-foreground">
            Here's the live pulse across {activeWorkspace?.name} —{" "}
            {data.totals.inReview} awaiting review, {data.totals.overdue} overdue,{" "}
            {data.totals.meetingsToday} meeting(s) today.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => navigate("/app/updates")}>
            Post Daily Update
          </Button>
          {can("tasks:create") && (
            <Button size="sm" onClick={() => openQuickTask()}>
              <HiOutlinePlus className="h-4 w-4" />
              Quick Task
            </Button>
          )}
        </div>
      </div>

      {/* Top Row — Mirrors Taskly Dashboard Mockup (Task Progress | Project Statistic | Project Overview) */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Task Progress Striped Bar Chart */}
        <Card className="lg:col-span-5">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <div>
              <CardTitle>Task Progress</CardTitle>
              <p className="mt-1 text-xs text-muted-foreground">
                Rolling 6-day team completion velocity
              </p>
            </div>
            <button
              onClick={() => navigate("/app/analytics")}
              className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
            >
              <HiOutlineEllipsisHorizontal className="h-5 w-5" />
            </button>
          </CardHeader>
          <CardContent className="pt-4">
            <div className="flex h-52 items-end justify-between gap-3 pt-6">
              {data.weeklyProgress.map((bar) => {
                const isPeak = bar.percent === maxPct;
                return (
                  <div key={bar.label} className="flex flex-1 flex-col items-center gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        isPeak
                          ? "bg-primary text-primary-foreground shadow-sm"
                          : "text-muted-foreground"
                      }`}
                    >
                      {bar.percent}%
                    </span>
                    <div className="flex h-32 w-full items-end">
                      <div
                        className={`w-full rounded-t-xl rounded-b-md transition-all ${
                          isPeak
                            ? "bg-primary shadow-md shadow-primary/20"
                            : "border border-primary/15 bg-taskly-stripe"
                        }`}
                        style={{ height: `${Math.max(bar.percent, 12)}%` }}
                        title={`${bar.completed} completed`}
                      />
                    </div>
                    <span className="text-[11px] font-medium text-muted-foreground">
                      {bar.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {/* Project Statistic Donut */}
        <Card className="lg:col-span-3">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1">
            <CardTitle>Project Statistic</CardTitle>
            <button
              onClick={() => navigate("/app/analytics")}
              className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
            >
              <HiOutlineEllipsisHorizontal className="h-5 w-5" />
            </button>
          </CardHeader>
          <CardContent className="flex flex-col items-center pt-1">
            <div className="relative h-40 w-40">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={ringData}
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={70}
                    paddingAngle={2}
                    dataKey="value"
                    stroke="none"
                  >
                    {ringData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-2xl font-extrabold text-foreground">
                  {data.completionRate}%
                </span>
                <span className="text-[10px] font-medium text-muted-foreground">Done</span>
              </div>
            </div>
            <div className="mt-2 grid w-full grid-cols-2 gap-3 text-center">
              <div className="rounded-xl bg-canvas p-2.5">
                <p className="text-[11px] text-muted-foreground">Completed</p>
                <p className="text-base font-bold text-primary">{data.completionRate}%</p>
              </div>
              <div className="rounded-xl bg-canvas p-2.5">
                <p className="text-[11px] text-muted-foreground">In Progress</p>
                <p className="text-base font-bold text-amber-500">{data.inProgressRate}%</p>
              </div>
            </div>
            <p className="mt-2.5 text-center text-[11px] text-muted-foreground">
              {data.totals.completed} of {data.totals.tasks} tasks completed
              {data.weeklyDeltaPercent > 0 ? ` (+${data.weeklyDeltaPercent}% vs last week)` : ""}
            </p>
          </CardContent>
        </Card>

        {/* Featured Project Overview */}
        <Card className="lg:col-span-4">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle>Project Overview</CardTitle>
            <PriorityBadge priority={data.totals.overdue > 0 ? "HIGH" : "MEDIUM"} />
          </CardHeader>
          <CardContent className="space-y-4">
            {featured ? (
              <>
                <div>
                  <button
                    onClick={() => navigate(`/app/projects?project=${featured.id}`)}
                    className="text-left text-lg font-bold text-foreground hover:text-primary"
                  >
                    {featured.name}
                  </button>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                    {featured.description || "Active workspace initiative with connected tasks and chat."}
                  </p>
                </div>

                <div className="space-y-2.5 rounded-xl bg-canvas/80 p-3.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <HiOutlineCheckCircle className="h-4 w-4" /> Status
                    </span>
                    <Badge variant="default">{featured.status}</Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Lead / Team</span>
                    <div className="flex items-center gap-2">
                      {featured.lead && <AvatarStack users={[featured.lead]} max={3} />}
                      <span className="font-medium">{featured.lead?.name || "Unassigned"}</span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <HiOutlineCalendarDays className="h-4 w-4" /> Timeline
                    </span>
                    <span className="font-medium">{formatShortDate(featured.dueDate)}</span>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">
                    {featured.completedCount}/{featured.taskCount} tasks complete
                  </span>
                  <span className="font-bold text-primary">{featured.progress}%</span>
                </div>
              </>
            ) : (
              <p className="py-8 text-center text-xs text-muted-foreground">
                Create your first project to track overview metrics here.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Bottom Row — Task Summary Cards (left) | Today's Task & Upcoming Meetings (right) */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-8">
          {/* Task Summary Cards */}
          <div>
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-foreground">Task Summary</h2>
                <p className="text-xs text-muted-foreground">
                  Active deliverables across your projects and team leads
                </p>
              </div>
              <Button variant="ghost" size="sm" onClick={() => navigate("/app/tasks")}>
                View all tasks
              </Button>
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              {data.summaryTasks.map((t) => (
                <Card
                  key={t.id}
                  onClick={() => openTask(t.id)}
                  className="cursor-pointer p-4 transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-soft"
                >
                  <div className="flex items-center justify-between gap-2">
                    <StatusBadge status={t.status} />
                    <span className="font-mono text-[10px] font-semibold text-muted-foreground">
                      {t.code}
                    </span>
                  </div>
                  <h3 className="mt-3 line-clamp-2 text-sm font-semibold text-foreground">
                    {t.title}
                  </h3>
                  <p className="mt-1 text-xs text-muted-foreground">{t.project.name}</p>
                  <div className="mt-4 flex items-center justify-between border-t pt-3">
                    <span className="flex items-center gap-1 text-xs text-muted-foreground">
                      <HiOutlineChatBubbleLeft className="h-3.5 w-3.5" />
                      {t.commentCount}
                    </span>
                    {t.assignee && <UserAvatar user={t.assignee} size="xs" />}
                  </div>
                </Card>
              ))}
            </div>
          </div>

          {/* Daily Standups Feed */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle>Team Daily Updates</CardTitle>
                <p className="mt-1 text-xs text-muted-foreground">
                  {data.totals.updatesToday} of {data.totals.members} members checked in today
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => navigate("/app/updates")}>
                Open Standups
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              {data.recentUpdates.slice(0, 3).map((u) => (
                <div
                  key={u.id}
                  className="flex items-start gap-3 rounded-xl border bg-canvas/50 p-3"
                >
                  <UserAvatar user={u.author} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold">{u.author.name}</span>
                      <Badge variant={u.mood === "BLOCKED" ? "destructive" : "success"}>
                        {u.mood}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-foreground/90">{u.today}</p>
                    {u.blockers && (
                      <p className="mt-1 flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400">
                        <HiOutlineExclamationTriangle className="h-3.5 w-3.5 shrink-0" />
                        Blocker: {u.blockers}
                      </p>
                    )}
                  </div>
                </div>
              ))}
              {!data.recentUpdates.length && (
                <p className="py-4 text-center text-xs text-muted-foreground">
                  No daily updates yet — post the first check-in!
                </p>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Today's Task + Upcoming Meetings */}
        <div className="space-y-5 lg:col-span-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <CardTitle>Today's Tasks</CardTitle>
              <Badge variant="default">{data.todaysTasks.length}</Badge>
            </CardHeader>
            <CardContent className="space-y-2">
              {data.todaysTasks.map((t) => (
                <div
                  key={t.id}
                  className="flex items-start gap-3 rounded-xl border bg-canvas/40 p-3 transition hover:border-primary/30"
                >
                  <Checkbox
                    checked={t.status === "DONE"}
                    onCheckedChange={() => {
                      if (can("tasks:edit_own")) completeMutation.mutate(t.id);
                    }}
                    className="mt-0.5"
                  />
                  <button
                    onClick={() => openTask(t.id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="truncate text-sm font-medium text-foreground">{t.title}</p>
                    <p className="mt-0.5 flex items-center gap-2 text-[11px] text-muted-foreground">
                      <span>{t.code}</span>
                      {t.dueTime && (
                        <span className="flex items-center gap-0.5">
                          <HiOutlineClock className="h-3 w-3" /> {t.dueTime}
                        </span>
                      )}
                    </p>
                  </button>
                </div>
              ))}
              {!data.todaysTasks.length && (
                <p className="py-4 text-center text-xs text-muted-foreground">
                  All caught up for today!
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <CardTitle>Upcoming Meetings</CardTitle>
              <Button variant="ghost" size="sm" onClick={() => navigate("/app/meetings")}>
                All
              </Button>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {data.upcomingMeetings.slice(0, 3).map((m) => (
                <button
                  key={m.id}
                  onClick={() => navigate("/app/meetings")}
                  className="flex w-full items-center gap-3 rounded-xl border bg-canvas/50 p-3 text-left transition hover:border-primary/40"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500/12 text-indigo-600 dark:text-indigo-300">
                    <HiOutlineVideoCamera className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{m.title}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {new Date(m.startTime).toLocaleString("en-US", {
                        weekday: "short",
                        hour: "numeric",
                        minute: "2-digit",
                      })}{" "}
                      · {m.participants.length} invited
                    </p>
                  </div>
                </button>
              ))}
              {!data.upcomingMeetings.length && (
                <p className="py-4 text-center text-xs text-muted-foreground">
                  No upcoming meetings scheduled.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
