import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  HiOutlineCheckCircle,
  HiOutlineClock,
  HiOutlineDocumentArrowDown,
  HiOutlinePaperAirplane,
  HiOutlinePaperClip,
  HiOutlinePlus,
  HiOutlineShieldCheck,
  HiOutlineTrash,
  HiOutlineXMark,
} from "react-icons/hi2";
import { toast } from "sonner";
import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  type TaskDetailDTO,
  type TaskPriority,
  type TaskStatus,
  type WorkspaceMemberDTO,
} from "@taskly/shared";
import { api, getAccessToken } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { formatBytes, formatShortDate, timeAgo } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Textarea } from "@/components/ui/input";
import {
  Checkbox,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/primitives";
import { PriorityBadge, StatusBadge, UserAvatar } from "@/components/shared";

export function TaskDetailDrawer({
  taskId,
  onClose,
}: {
  taskId: string | null;
  onClose: () => void;
}) {
  const { activeWorkspace, can } = useAuth();
  const qc = useQueryClient();
  const wid = activeWorkspace?.workspaceId;
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [subtaskTitle, setSubtaskTitle] = useState("");
  const [commentBody, setCommentBody] = useState("");
  const [reviewNote, setReviewNote] = useState("");

  const { data: task, isLoading } = useQuery({
    queryKey: ["task", wid, taskId],
    queryFn: () => api.get<TaskDetailDTO>(`/workspaces/${wid}/tasks/${taskId}`),
    enabled: Boolean(wid && taskId),
  });

  const { data: members = [] } = useQuery({
    queryKey: ["members", wid],
    queryFn: () => api.get<WorkspaceMemberDTO[]>(`/workspaces/${wid}/members`),
    enabled: Boolean(wid && taskId),
  });

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ["task", wid, taskId] });
    qc.invalidateQueries({ queryKey: ["tasks", wid] });
    qc.invalidateQueries({ queryKey: ["projects", wid] });
    qc.invalidateQueries({ queryKey: ["dashboard", wid] });
    qc.invalidateQueries({ queryKey: ["inbox", wid] });
  };

  const updateMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api.patch(`/workspaces/${wid}/tasks/${taskId}`, body),
    onSuccess: () => {
      invalidateAll();
      toast.success("Task updated");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const submitReviewMutation = useMutation({
    mutationFn: () =>
      api.post(`/workspaces/${wid}/tasks/${taskId}/submit-review`, {
        note: reviewNote.trim() || undefined,
      }),
    onSuccess: () => {
      setReviewNote("");
      invalidateAll();
      toast.success("Submitted for Team Lead review");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const reviewDecisionMutation = useMutation({
    mutationFn: (decision: "APPROVE" | "CHANGES_REQUESTED") =>
      api.post(`/workspaces/${wid}/tasks/${taskId}/review`, {
        decision,
        comment: reviewNote.trim() || undefined,
      }),
    onSuccess: (_, decision) => {
      setReviewNote("");
      invalidateAll();
      toast.success(decision === "APPROVE" ? "Task approved & completed!" : "Changes requested");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const addSubtaskMutation = useMutation({
    mutationFn: (title: string) =>
      api.post(`/workspaces/${wid}/tasks/${taskId}/subtasks`, { title }),
    onSuccess: () => {
      setSubtaskTitle("");
      invalidateAll();
    },
  });

  const toggleSubtaskMutation = useMutation({
    mutationFn: ({ sid, isCompleted }: { sid: string; isCompleted: boolean }) =>
      api.patch(`/workspaces/${wid}/tasks/${taskId}/subtasks/${sid}`, { isCompleted }),
    onSuccess: invalidateAll,
  });

  const commentMutation = useMutation({
    mutationFn: (body: string) =>
      api.post(`/workspaces/${wid}/tasks/${taskId}/comments`, { body }),
    onSuccess: () => {
      setCommentBody("");
      invalidateAll();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const uploadMutation = useMutation({
    mutationFn: (file: File) => {
      const fd = new FormData();
      fd.append("file", file);
      return api.post(`/workspaces/${wid}/tasks/${taskId}/attachments`, fd);
    },
    onSuccess: () => {
      invalidateAll();
      toast.success("Attachment uploaded");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: () => api.delete(`/workspaces/${wid}/tasks/${taskId}`),
    onSuccess: () => {
      invalidateAll();
      toast.success("Task deleted");
      onClose();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  if (!taskId) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-slate-950/30 backdrop-blur-[1px]"
        onClick={onClose}
      />
      <aside className="relative z-10 flex h-full w-full max-w-xl flex-col border-l bg-card shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b px-5 py-3.5">
          <div className="flex items-center gap-2">
            {task && (
              <>
                <span className="rounded-md bg-primary/10 px-2 py-0.5 font-mono text-xs font-semibold text-primary">
                  {task.code}
                </span>
                <span className="text-xs text-muted-foreground">{task.project.name}</span>
              </>
            )}
          </div>
          <div className="flex items-center gap-1">
            {can("tasks:delete_any") && task && (
              <Button
                variant="ghost"
                size="icon"
                className="text-rose-500 hover:bg-rose-500/10"
                onClick={() => deleteMutation.mutate()}
                title="Delete task"
              >
                <HiOutlineTrash className="h-4 w-4" />
              </Button>
            )}
            <Button variant="ghost" size="icon" onClick={onClose}>
              <HiOutlineXMark className="h-5 w-5" />
            </Button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {isLoading || !task ? (
            <div className="space-y-3 py-10 text-center text-sm text-muted-foreground">
              Loading task details...
            </div>
          ) : (
            <>
              <div>
                <h2 className="text-xl font-bold leading-snug text-foreground">
                  {task.title}
                </h2>
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <StatusBadge status={task.status} />
                  <PriorityBadge priority={task.priority} />
                  {task.tags.map((tag) => (
                    <Badge key={tag} variant="outline">
                      #{tag}
                    </Badge>
                  ))}
                </div>
                {task.description && (
                  <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">
                    {task.description}
                  </p>
                )}
              </div>

              {/* Meta controls */}
              <div className="grid grid-cols-2 gap-3 rounded-2xl border bg-canvas/60 p-4 text-xs">
                <div>
                  <span className="mb-1 block font-medium text-muted-foreground">Status</span>
                  <Select
                    value={task.status}
                    onValueChange={(v) => updateMutation.mutate({ status: v as TaskStatus })}
                    disabled={!can("tasks:edit_own")}
                  >
                    <SelectTrigger className="h-9 bg-card">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {TASK_STATUSES.map((s) => (
                        <SelectItem key={s} value={s}>
                          {s.replace("_", " ")}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <span className="mb-1 block font-medium text-muted-foreground">Priority</span>
                  <Select
                    value={task.priority}
                    onValueChange={(v) => updateMutation.mutate({ priority: v as TaskPriority })}
                    disabled={!can("tasks:edit_own")}
                  >
                    <SelectTrigger className="h-9 bg-card">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {TASK_PRIORITIES.map((p) => (
                        <SelectItem key={p} value={p}>
                          {p}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <span className="mb-1 block font-medium text-muted-foreground">Assignee</span>
                  <Select
                    value={task.assignee?.id || ""}
                    onValueChange={(v) => updateMutation.mutate({ assigneeId: v })}
                    disabled={!can("tasks:assign_any")}
                  >
                    <SelectTrigger className="h-9 bg-card">
                      <SelectValue placeholder="Unassigned" />
                    </SelectTrigger>
                    <SelectContent>
                      {members.map((m) => (
                        <SelectItem key={m.userId} value={m.userId}>
                          {m.user.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <span className="mb-1 block font-medium text-muted-foreground">Due Date</span>
                  <div className="flex h-9 items-center gap-1.5 rounded-xl border bg-card px-3 text-sm">
                    <HiOutlineClock className="h-4 w-4 text-muted-foreground" />
                    {formatShortDate(task.dueDate)}
                    {task.dueTime ? ` · ${task.dueTime}` : ""}
                  </div>
                </div>
              </div>

              {/* Team Lead Review Workflow */}
              <div className="rounded-2xl border border-indigo-200/70 bg-indigo-50/50 p-4 dark:border-indigo-500/30 dark:bg-indigo-950/20">
                <div className="flex items-center gap-2 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                  <HiOutlineShieldCheck className="h-4 w-4" />
                  Team Lead Assignment & Review Loop
                </div>
                {task.reviewNote && (
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    Latest note: <span className="text-foreground">{task.reviewNote}</span>
                  </p>
                )}
                <div className="mt-3 space-y-2">
                  <Textarea
                    value={reviewNote}
                    onChange={(e) => setReviewNote(e.target.value)}
                    placeholder={
                      can("tasks:review") && task.status === "IN_REVIEW"
                        ? "Optional approval note or requested changes..."
                        : "Add handoff note for your Team Lead..."
                    }
                    className="min-h-[60px] bg-card text-xs"
                  />
                  <div className="flex flex-wrap gap-2">
                    {can("tasks:edit_own") && task.status !== "IN_REVIEW" && task.status !== "DONE" && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => submitReviewMutation.mutate()}
                        disabled={submitReviewMutation.isPending}
                      >
                        Submit for TL Review
                      </Button>
                    )}
                    {can("tasks:review") && task.status === "IN_REVIEW" && (
                      <>
                        <Button
                          size="sm"
                          onClick={() => reviewDecisionMutation.mutate("APPROVE")}
                          disabled={reviewDecisionMutation.isPending}
                        >
                          <HiOutlineCheckCircle className="h-4 w-4" />
                          Approve & Complete
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => reviewDecisionMutation.mutate("CHANGES_REQUESTED")}
                          disabled={reviewDecisionMutation.isPending}
                        >
                          Request Changes
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Subtasks */}
              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Subtasks ({task.subtasks.filter((s) => s.isCompleted).length}/{task.subtasks.length})
                </h4>
                <div className="space-y-1.5">
                  {task.subtasks.map((s) => (
                    <label
                      key={s.id}
                      className="flex cursor-pointer items-center gap-2.5 rounded-xl border bg-background px-3 py-2 text-sm hover:bg-muted/40"
                    >
                      <Checkbox
                        checked={s.isCompleted}
                        onCheckedChange={(checked) =>
                          toggleSubtaskMutation.mutate({
                            sid: s.id,
                            isCompleted: Boolean(checked),
                          })
                        }
                      />
                      <span className={s.isCompleted ? "line-through text-muted-foreground" : ""}>
                        {s.title}
                      </span>
                    </label>
                  ))}
                  {can("tasks:edit_own") && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!subtaskTitle.trim()) return;
                        addSubtaskMutation.mutate(subtaskTitle.trim());
                      }}
                      className="flex gap-2 pt-1"
                    >
                      <Input
                        value={subtaskTitle}
                        onChange={(e) => setSubtaskTitle(e.target.value)}
                        placeholder="Add subtask..."
                        className="h-9"
                      />
                      <Button type="submit" size="sm" variant="secondary" className="h-9">
                        <HiOutlinePlus className="h-4 w-4" />
                      </Button>
                    </form>
                  )}
                </div>
              </div>

              {/* Attachments */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Attachments ({task.attachments.length})
                  </h4>
                  {can("tasks:edit_own") && (
                    <>
                      <input
                        ref={fileRef}
                        type="file"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) uploadMutation.mutate(f);
                          e.target.value = "";
                        }}
                      />
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => fileRef.current?.click()}
                        disabled={uploadMutation.isPending}
                      >
                        <HiOutlinePaperClip className="h-3.5 w-3.5" />
                        Attach file
                      </Button>
                    </>
                  )}
                </div>
                <div className="space-y-1.5">
                  {task.attachments.map((a) => (
                    <div
                      key={a.id}
                      className="flex items-center justify-between rounded-xl border bg-background px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium">{a.fileName}</p>
                        <p className="text-muted-foreground">
                          {formatBytes(a.sizeBytes)} · {a.uploadedBy.name}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const token = getAccessToken();
                            const resp = await fetch(
                              api.downloadUrl(`/workspaces/${wid}/attachments/${a.id}/download`),
                              {
                                headers: token ? { Authorization: `Bearer ${token}` } : {},
                                credentials: "include",
                              }
                            );
                            if (!resp.ok) throw new Error("Download failed");
                            const blob = await resp.blob();
                            const url = URL.createObjectURL(blob);
                            const link = document.createElement("a");
                            link.href = url;
                            link.download = a.fileName;
                            link.click();
                            URL.revokeObjectURL(url);
                          } catch (err) {
                            toast.error(err instanceof Error ? err.message : "Download failed");
                          }
                        }}
                        className="rounded-lg p-1.5 text-primary hover:bg-primary/10"
                        title="Download"
                      >
                        <HiOutlineDocumentArrowDown className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                  {!task.attachments.length && (
                    <p className="text-xs text-muted-foreground">No attachments yet.</p>
                  )}
                </div>
              </div>

              {/* Comments */}
              <div>
                <h4 className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Comments ({task.comments.length})
                </h4>
                <div className="space-y-3">
                  {task.comments.map((c) => (
                    <div key={c.id} className="flex gap-2.5">
                      <UserAvatar user={c.author} size="sm" />
                      <div className="flex-1 rounded-2xl bg-muted/60 px-3.5 py-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold">{c.author.name}</span>
                          <span className="text-[10px] text-muted-foreground">
                            {timeAgo(c.createdAt)}
                          </span>
                        </div>
                        <p className="mt-1 whitespace-pre-wrap text-sm">{c.body}</p>
                      </div>
                    </div>
                  ))}
                  {can("chat:send") && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!commentBody.trim()) return;
                        commentMutation.mutate(commentBody.trim());
                      }}
                      className="flex gap-2 pt-1"
                    >
                      <Input
                        value={commentBody}
                        onChange={(e) => setCommentBody(e.target.value)}
                        placeholder="Write a comment..."
                      />
                      <Button type="submit" size="icon" disabled={commentMutation.isPending}>
                        <HiOutlinePaperAirplane className="h-4 w-4" />
                      </Button>
                    </form>
                  )}
                </div>
              </div>

              {/* Activity Timeline */}
              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Activity Log
                </h4>
                <div className="space-y-2 border-l-2 border-border pl-3.5">
                  {task.activities.map((a) => (
                    <div key={a.id} className="text-xs">
                      <p className="text-foreground/90">{a.summary}</p>
                      <span className="text-[10px] text-muted-foreground">
                        {timeAgo(a.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
