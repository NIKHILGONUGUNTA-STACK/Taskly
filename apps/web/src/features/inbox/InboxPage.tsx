import { useState } from "react";
import { useNavigate, useOutletContext } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  HiOutlineArchiveBox,
  HiOutlineCheck,
  HiOutlineCheckCircle,
  HiOutlineInbox,
  HiOutlinePaperAirplane,
} from "react-icons/hi2";
import { toast } from "sonner";
import type { InboxItemDTO, InboxItemType } from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { formatShortDate, timeAgo } from "@/lib/utils";
import type { OutletContextValue } from "@/components/layout/AppShell";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState, UserAvatar } from "@/components/shared";

const FILTERS = [
  { key: "ALL", label: "All" },
  { key: "UNREAD", label: "Unread" },
  { key: "REVIEW", label: "Reviews" },
  { key: "ASSIGNMENT", label: "Assignments" },
  { key: "OVERDUE", label: "Overdue" },
  { key: "COMMENT", label: "Comments" },
  { key: "MEETING", label: "Meetings" },
];

const TYPE_BADGE: Record<
  InboxItemType,
  { label: string; variant: "default" | "indigo" | "warning" | "destructive" | "success" | "outline" }
> = {
  REVIEW: { label: "Review", variant: "indigo" },
  ASSIGNMENT: { label: "Assigned", variant: "default" },
  MENTION: { label: "Mention", variant: "warning" },
  COMMENT: { label: "Comment", variant: "default" },
  OVERDUE: { label: "Overdue", variant: "destructive" },
  MEETING: { label: "Meeting", variant: "warning" },
  UPDATE: { label: "Update", variant: "success" },
  SYSTEM: { label: "System", variant: "outline" },
};

export function InboxPage() {
  const { activeWorkspace, can } = useAuth();
  const { openTask } = useOutletContext<OutletContextValue>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const wid = activeWorkspace?.workspaceId;

  const [filter, setFilter] = useState("ALL");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reply, setReply] = useState("");

  const { data: items = [] } = useQuery({
    queryKey: ["inbox", wid, filter],
    queryFn: () =>
      api.get<InboxItemDTO[]>(`/workspaces/${wid}/inbox?filter=${filter}`),
    enabled: Boolean(wid),
  });

  const selected = items.find((i) => i.id === selectedId) ?? items[0] ?? null;

  const markReadMutation = useMutation({
    mutationFn: (id: string) =>
      api.patch(`/workspaces/${wid}/inbox/${id}/read`, { isRead: true }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["inbox", wid] }),
  });

  const readAllMutation = useMutation({
    mutationFn: () => api.post(`/workspaces/${wid}/inbox/read-all`),
    onSuccess: () => {
      toast.success("All notifications marked as read");
      qc.invalidateQueries({ queryKey: ["inbox", wid] });
    },
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => api.patch(`/workspaces/${wid}/inbox/${id}/archive`),
    onSuccess: () => {
      toast.success("Archived");
      setSelectedId(null);
      qc.invalidateQueries({ queryKey: ["inbox", wid] });
    },
  });

  const replyMutation = useMutation({
    mutationFn: ({ taskId, body }: { taskId: string; body: string }) =>
      api.post(`/workspaces/${wid}/tasks/${taskId}/comments`, { body }),
    onSuccess: () => {
      setReply("");
      toast.success("Reply posted to task thread");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const reviewMutation = useMutation({
    mutationFn: ({ taskId, decision }: { taskId: string; decision: "APPROVE" | "CHANGES_REQUESTED" }) =>
      api.post(`/workspaces/${wid}/tasks/${taskId}/review`, { decision }),
    onSuccess: (_, vars) => {
      toast.success(vars.decision === "APPROVE" ? "Task approved!" : "Changes requested");
      qc.invalidateQueries({ queryKey: ["inbox", wid] });
      qc.invalidateQueries({ queryKey: ["tasks", wid] });
      qc.invalidateQueries({ queryKey: ["dashboard", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Inbox</h1>
          <p className="text-sm text-muted-foreground">
            Unified stream for TL reviews, assignments, overdue tasks, comments, and meetings.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => readAllMutation.mutate()}>
          <HiOutlineCheck className="h-4 w-4" />
          Mark all read
        </Button>
      </div>

      {/* Filter pills */}
      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              filter === f.key
                ? "bg-primary text-primary-foreground shadow-sm"
                : "border bg-card text-muted-foreground hover:text-foreground"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Split-Pane Inbox mirroring inbox.png */}
      {items.length === 0 ? (
        <EmptyState
          icon={<HiOutlineInbox />}
          title="Inbox zero"
          description="You're all caught up on reviews, mentions, assignments, and meetings."
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-12">
          <Card className="divide-y overflow-hidden lg:col-span-6">
            {items.map((item) => {
              const b = TYPE_BADGE[item.type];
              const isSelected = selected?.id === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setSelectedId(item.id);
                    if (!item.isRead) markReadMutation.mutate(item.id);
                  }}
                  className={`flex w-full items-start gap-3 p-4 text-left transition ${
                    isSelected
                      ? "bg-primary/5 border-l-4 border-l-primary"
                      : "hover:bg-muted/40"
                  }`}
                >
                  <Badge variant={b.variant} className="mt-0.5 shrink-0">
                    {b.label}
                  </Badge>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p
                        className={`truncate text-sm ${
                          item.isRead ? "font-medium" : "font-bold text-foreground"
                        }`}
                      >
                        {item.title}
                      </p>
                      <span className="shrink-0 text-[11px] text-muted-foreground">
                        {formatShortDate(item.createdAt)}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      {item.subtitle || item.body}
                    </p>
                  </div>
                  {!item.isRead && (
                    <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-primary" />
                  )}
                </button>
              );
            })}
          </Card>

          <Card className="flex flex-col p-6 lg:col-span-6">
            {selected && (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <Badge variant={TYPE_BADGE[selected.type].variant}>
                      {TYPE_BADGE[selected.type].label}
                    </Badge>
                    <h2 className="mt-2.5 text-xl font-bold">{selected.title}</h2>
                    {selected.subtitle && (
                      <p className="mt-0.5 text-xs text-muted-foreground">{selected.subtitle}</p>
                    )}
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => archiveMutation.mutate(selected.id)}
                    title="Archive"
                  >
                    <HiOutlineArchiveBox className="h-4 w-4" />
                  </Button>
                </div>

                <div className="mt-5 rounded-2xl bg-canvas p-4 text-sm leading-relaxed text-foreground/90">
                  {selected.body || "No additional message body."}
                </div>

                {selected.actor && (
                  <div className="mt-4 flex items-center gap-2.5 text-xs text-muted-foreground">
                    <UserAvatar user={selected.actor} size="xs" />
                    <span>
                      From <strong className="text-foreground">{selected.actor.name}</strong> ·{" "}
                      {timeAgo(selected.createdAt)}
                    </span>
                  </div>
                )}

                <div className="mt-6 flex flex-wrap gap-2 border-t pt-4">
                  {selected.taskId && (
                    <Button size="sm" variant="outline" onClick={() => openTask(selected.taskId!)}>
                      Open Linked Task
                    </Button>
                  )}
                  {selected.meetingId && (
                    <Button size="sm" variant="outline" onClick={() => navigate("/app/meetings")}>
                      Open Meeting
                    </Button>
                  )}
                  {selected.type === "REVIEW" && selected.taskId && can("tasks:review") && (
                    <>
                      <Button
                        size="sm"
                        onClick={() =>
                          reviewMutation.mutate({ taskId: selected.taskId!, decision: "APPROVE" })
                        }
                      >
                        <HiOutlineCheckCircle className="h-4 w-4" />
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          reviewMutation.mutate({
                            taskId: selected.taskId!,
                            decision: "CHANGES_REQUESTED",
                          })
                        }
                      >
                        Request Changes
                      </Button>
                    </>
                  )}
                </div>

                {selected.taskId && can("chat:send") && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!reply.trim()) return;
                      replyMutation.mutate({ taskId: selected.taskId!, body: reply.trim() });
                    }}
                    className="mt-auto flex gap-2 pt-6"
                  >
                    <Input
                      value={reply}
                      onChange={(e) => setReply(e.target.value)}
                      placeholder="Write a quick comment reply..."
                    />
                    <Button type="submit" size="icon" disabled={replyMutation.isPending}>
                      <HiOutlinePaperAirplane className="h-4 w-4" />
                    </Button>
                  </form>
                )}
              </>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
