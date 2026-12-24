import { useQuery } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { DetailedAnalyticsDTO } from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { UserAvatar } from "@/components/shared";

export function AnalyticsPage() {
  const { activeWorkspace } = useAuth();
  const wid = activeWorkspace?.workspaceId;

  const { data } = useQuery({
    queryKey: ["analytics-detailed", wid],
    queryFn: () =>
      api.get<DetailedAnalyticsDTO>(`/workspaces/${wid}/analytics/detailed`),
    enabled: Boolean(wid),
  });

  if (!data) {
    return <div className="py-12 text-center text-sm text-muted-foreground">Loading analytics...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Analytics & Team Performance</h1>
          <p className="text-sm text-muted-foreground">
            Live SQL-aggregated velocity, workload balance, project health, and standup rates.
          </p>
        </div>
        <Badge variant="success" className="px-3 py-1 text-xs">
          On-Time Delivery: {data.onTimeRate}%
        </Badge>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Tasks by Status</CardTitle>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.statusBreakdown}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="status" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#1D63ED" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>7-Day Daily Standup Participation</CardTitle>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.standupRate7d}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#6366F1" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Team Workload Breakdown</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.workloadByMember.map((w) => (
              <div
                key={w.user.id}
                className="flex items-center justify-between rounded-xl border bg-canvas/50 p-3"
              >
                <div className="flex items-center gap-3">
                  <UserAvatar user={w.user} size="sm" />
                  <div>
                    <p className="text-sm font-semibold">{w.user.name}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {w.completed}/{w.assigned} done · {w.inReview} in review
                    </p>
                  </div>
                </div>
                {w.overdue > 0 ? (
                  <Badge variant="destructive">{w.overdue} overdue</Badge>
                ) : (
                  <Badge variant="success">On track</Badge>
                )}
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Project Health</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {data.projectHealth.map((p) => (
              <div key={p.id} className="space-y-1.5">
                <div className="flex items-center justify-between text-sm">
                  <span className="flex items-center gap-2 font-semibold">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: p.color }} />
                    {p.name}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {p.completed}/{p.total} ({p.progress}%)
                  </span>
                </div>
                <Progress value={p.progress} className="h-2" />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
