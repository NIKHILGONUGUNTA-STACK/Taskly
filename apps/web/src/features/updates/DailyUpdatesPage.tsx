import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HiOutlineExclamationTriangle, HiOutlinePaperAirplane } from "react-icons/hi2";
import { toast } from "sonner";
import { UPDATE_MOODS, type DailyUpdateDTO, type UpdateMood } from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { timeAgo } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label, Textarea } from "@/components/ui/input";
import { UserAvatar } from "@/components/shared";

export function DailyUpdatesPage() {
  const { activeWorkspace, can } = useAuth();
  const qc = useQueryClient();
  const wid = activeWorkspace?.workspaceId;

  const [yesterday, setYesterday] = useState("");
  const [today, setToday] = useState("");
  const [blockers, setBlockers] = useState("");
  const [mood, setMood] = useState<UpdateMood>("GOOD");

  const { data: updates = [] } = useQuery({
    queryKey: ["updates", wid],
    queryFn: () => api.get<DailyUpdateDTO[]>(`/workspaces/${wid}/updates`),
    enabled: Boolean(wid),
  });

  const postMutation = useMutation({
    mutationFn: () =>
      api.post(`/workspaces/${wid}/updates`, {
        yesterday: yesterday.trim(),
        today: today.trim(),
        blockers: blockers.trim() || undefined,
        mood,
      }),
    onSuccess: () => {
      toast.success("Daily standup update posted!");
      setYesterday("");
      setToday("");
      setBlockers("");
      qc.invalidateQueries({ queryKey: ["updates", wid] });
      qc.invalidateQueries({ queryKey: ["dashboard", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Daily Updates & Standups</h1>
        <p className="text-sm text-muted-foreground">
          Day-to-day async check-ins keeping Team Leads and teammates aligned without meeting fatigue.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        {can("updates:post") && (
          <Card className="lg:col-span-5">
            <CardHeader>
              <CardTitle>Post Today's Check-In</CardTitle>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!today.trim()) return;
                  postMutation.mutate();
                }}
                className="space-y-3.5"
              >
                <div>
                  <Label>What did you finish yesterday?</Label>
                  <Textarea
                    value={yesterday}
                    onChange={(e) => setYesterday(e.target.value)}
                    placeholder="Merged auth PR, closed 2 design tickets..."
                    className="mt-1.5"
                  />
                </div>
                <div>
                  <Label>What's your focus today?</Label>
                  <Textarea
                    value={today}
                    onChange={(e) => setToday(e.target.value)}
                    placeholder="Shipping webhook retry queue & reviewing DS-2..."
                    className="mt-1.5"
                    required
                  />
                </div>
                <div>
                  <Label>Any blockers?</Label>
                  <Textarea
                    value={blockers}
                    onChange={(e) => setBlockers(e.target.value)}
                    placeholder="Leave blank if clear..."
                    className="mt-1.5 min-h-[60px]"
                  />
                </div>
                <div>
                  <Label>Mood / Confidence</Label>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {UPDATE_MOODS.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setMood(m)}
                        className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                          mood === m
                            ? m === "BLOCKED"
                              ? "bg-rose-500 text-white"
                              : "bg-primary text-primary-foreground"
                            : "border bg-background text-muted-foreground"
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>
                <Button type="submit" className="w-full" disabled={postMutation.isPending}>
                  <HiOutlinePaperAirplane className="h-4 w-4" />
                  Share Standup Update
                </Button>
              </form>
            </CardContent>
          </Card>
        )}

        <div className={`space-y-3 ${can("updates:post") ? "lg:col-span-7" : "lg:col-span-12"}`}>
          {updates.map((u) => (
            <Card key={u.id} className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <UserAvatar user={u.author} size="sm" />
                  <div>
                    <p className="text-sm font-semibold">{u.author.name}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {u.date} · {timeAgo(u.createdAt)}
                    </p>
                  </div>
                </div>
                <Badge variant={u.mood === "BLOCKED" ? "destructive" : "success"}>
                  {u.mood}
                </Badge>
              </div>
              {u.yesterday && (
                <div>
                  <p className="text-[11px] font-semibold uppercase text-muted-foreground">Yesterday</p>
                  <p className="text-sm text-foreground/90">{u.yesterday}</p>
                </div>
              )}
              <div>
                <p className="text-[11px] font-semibold uppercase text-muted-foreground">Today</p>
                <p className="text-sm text-foreground/90">{u.today}</p>
              </div>
              {u.blockers && (
                <div className="flex items-start gap-2 rounded-xl bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
                  <HiOutlineExclamationTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{u.blockers}</span>
                </div>
              )}
              {u.linkedTasks.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {u.linkedTasks.map((t) => (
                    <Badge key={t.id} variant="outline">{t.code} · {t.title}</Badge>
                  ))}
                </div>
              )}
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
