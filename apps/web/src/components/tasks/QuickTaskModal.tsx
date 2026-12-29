import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  type ProjectDTO,
  type TaskPriority,
  type TaskStatus,
  type WorkspaceMemberDTO,
} from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Input, Label, Textarea } from "@/components/ui/input";
import { TimePicker } from "@/components/ui/time-picker";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/primitives";

export function QuickTaskModal({
  open,
  onOpenChange,
  defaultProjectId,
  defaultDueDate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultProjectId?: string;
  defaultDueDate?: string;
}) {
  const { activeWorkspace, user, can } = useAuth();
  const qc = useQueryClient();
  const wid = activeWorkspace?.workspaceId;
  const canAssignAny = can("tasks:assign_any");

  const { data: projects = [] } = useQuery({
    queryKey: ["projects", wid],
    queryFn: () => api.get<ProjectDTO[]>(`/workspaces/${wid}/projects`),
    enabled: Boolean(wid && open),
  });

  const { data: members = [] } = useQuery({
    queryKey: ["members", wid],
    queryFn: () => api.get<WorkspaceMemberDTO[]>(`/workspaces/${wid}/members`),
    enabled: Boolean(wid && open),
  });

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [projectId, setProjectId] = useState("");
  const [status, setStatus] = useState<TaskStatus>("TODO");
  const [priority, setPriority] = useState<TaskPriority>("MEDIUM");
  const [assigneeId, setAssigneeId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [dueTime, setDueTime] = useState("");
  const [tagsText, setTagsText] = useState("");

  useEffect(() => {
    if (open) {
      setTitle("");
      setDescription("");
      setStatus("TODO");
      setPriority("MEDIUM");
      setDueDate(defaultDueDate || "");
      setDueTime("");
      setTagsText("");
      setAssigneeId(user?.id || "");
      setProjectId(defaultProjectId || projects[0]?.id || "");
    }
  }, [open, defaultProjectId, defaultDueDate, user?.id, projects]);

  const mutation = useMutation({
    mutationFn: () =>
      api.post(`/workspaces/${wid}/tasks`, {
        projectId,
        title: title.trim(),
        description: description.trim() || undefined,
        status,
        priority,
        assigneeId: canAssignAny ? assigneeId || user?.id : user?.id,
        dueDate: dueDate || null,
        dueTime: dueTime || null,
        tags: tagsText
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
      }),
    onSuccess: () => {
      toast.success("Task created");
      qc.invalidateQueries({ queryKey: ["tasks", wid] });
      qc.invalidateQueries({ queryKey: ["projects", wid] });
      qc.invalidateQueries({ queryKey: ["dashboard", wid] });
      qc.invalidateQueries({ queryKey: ["calendar", wid] });
      onOpenChange(false);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Add New Task</DialogTitle>
          <DialogDescription>
            {canAssignAny
              ? "As a lead, you can assign this task directly to any teammate."
              : "Tasks you create are assigned to you and linked to your project."}
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!title.trim() || !projectId) return;
            mutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <Label>Title</Label>
            <Input
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Ship RBAC middleware tests"
              className="mt-1.5"
              required
            />
          </div>

          <div>
            <Label>Description</Label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Add acceptance criteria, links, or notes..."
              className="mt-1.5"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Project</Label>
              <Select value={projectId} onValueChange={setProjectId}>
                <SelectTrigger className="mt-1.5">
                  <SelectValue placeholder="Select project" />
                </SelectTrigger>
                <SelectContent>
                  {projects.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.key} · {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label>Assignee</Label>
              <Select
                value={assigneeId}
                onValueChange={setAssigneeId}
                disabled={!canAssignAny}
              >
                <SelectTrigger className="mt-1.5">
                  <SelectValue placeholder="Assign to..." />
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
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Status</Label>
              <Select value={status} onValueChange={(v) => setStatus(v as TaskStatus)}>
                <SelectTrigger className="mt-1.5">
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
              <Label>Priority</Label>
              <Select value={priority} onValueChange={(v) => setPriority(v as TaskPriority)}>
                <SelectTrigger className="mt-1.5">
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
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Due date</Label>
              <DatePicker
                value={dueDate}
                onChange={setDueDate}
                className="mt-1.5 h-10 rounded-[10px] px-3 text-sm"
              />
            </div>
            <div>
              <Label>Time</Label>
              <TimePicker
                value={dueTime}
                onChange={setDueTime}
                clearable
                className="mt-1.5 h-10 rounded-[10px] px-3 text-sm"
              />
            </div>
          </div>

          <div>
            <Label>Tags (comma separated)</Label>
            <Input
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="frontend, auth, sprint-1"
              className="mt-1.5"
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending || !projects.length}>
              {mutation.isPending ? "Creating..." : "Create Task"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
