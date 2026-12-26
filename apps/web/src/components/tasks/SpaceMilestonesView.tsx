import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  Calendar01Icon,
  CheckmarkCircle02Icon,
  Delete01Icon,
  PlusSignIcon,
  Target02Icon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import type { MilestoneDTO } from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/utils";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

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

export function SpaceMilestonesView({ projectId }: { projectId: string }) {
  const { activeWorkspace, can } = useAuth();
  const qc = useQueryClient();
  const wid = activeWorkspace?.workspaceId;

  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dueDate, setDueDate] = useState("");

  const { data: milestones = [], isLoading } = useQuery({
    queryKey: ["milestones", wid, projectId],
    queryFn: () =>
      api.get<MilestoneDTO[]>(`/workspaces/${wid}/projects/${projectId}/milestones`),
    enabled: Boolean(wid && projectId),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      api.post(`/workspaces/${wid}/projects/${projectId}/milestones`, {
        title: title.trim(),
        description: description.trim() || undefined,
        dueDate: dueDate || null,
      }),
    onSuccess: () => {
      toast.success("Milestone created");
      setTitle("");
      setDescription("");
      setDueDate("");
      setOpen(false);
      qc.invalidateQueries({ queryKey: ["milestones", wid, projectId] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const toggleStatusMutation = useMutation({
    mutationFn: (m: MilestoneDTO) =>
      api.patch(`/workspaces/${wid}/projects/${projectId}/milestones/${m.id}`, {
        status: m.status === "COMPLETED" ? "OPEN" : "COMPLETED",
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["milestones", wid, projectId] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      api.delete(`/workspaces/${wid}/projects/${projectId}/milestones/${id}`),
    onSuccess: () => {
      toast.success("Milestone deleted");
      qc.invalidateQueries({ queryKey: ["milestones", wid, projectId] });
      qc.invalidateQueries({ queryKey: ["tasks", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[12.5px] text-[#71717a] dark:text-[#a1a1aa]">
          Track goals, launches, and phases. Link tasks to a milestone inside any task’s drawer.
        </p>
        {can("projects:manage") && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[8px] bg-[#111113] px-3 text-[12px] font-medium text-white hover:bg-[#27272a] dark:bg-white dark:text-[#0a0a0a]"
          >
            <HIcon icon={PlusSignIcon} size={13} />
            New milestone
          </button>
        )}
      </div>

      {isLoading ? (
        <div className="space-y-2">
          {[0, 1].map((i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-[14px] border border-[#eceef1] bg-[#fafafa] dark:border-[#232327] dark:bg-[#16161b]"
            />
          ))}
        </div>
      ) : milestones.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-[14px] border border-dashed border-[#e5e7eb] px-6 py-16 text-center dark:border-[#27272c]">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-[10px] border border-[#e5e7eb] bg-[#fafafa] text-[#71717a] dark:border-[#27272c] dark:bg-[#17171b]">
            <HIcon icon={Target02Icon} size={18} />
          </div>
          <p className="text-[13.5px] font-semibold text-[#0f172a] dark:text-white">
            No milestones yet
          </p>
          <p className="mt-1 max-w-xs text-[12px] text-[#8b8f98]">
            Create targets like &ldquo;Beta Release&rdquo; or &ldquo;Final Exams&rdquo; to roll up task progress.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {milestones.map((m) => {
            const done = m.status === "COMPLETED";
            return (
              <div
                key={m.id}
                className="rounded-[14px] border border-[#e6e7eb] bg-white p-4 dark:border-[#24242a] dark:bg-[#131317]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <button
                      type="button"
                      disabled={!can("projects:manage")}
                      onClick={() => toggleStatusMutation.mutate(m)}
                      title={done ? "Reopen milestone" : "Mark completed"}
                      className={cn(
                        "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition",
                        done
                          ? "border-[#16a34a] bg-[#16a34a] text-white"
                          : "border-[#cbd2dc] text-transparent hover:border-[#111113] dark:border-[#3f3f46]"
                      )}
                    >
                      <HIcon icon={CheckmarkCircle02Icon} size={12} />
                    </button>
                    <div className="min-w-0">
                      <h3
                        className={cn(
                          "truncate text-[14px] font-semibold text-[#0f172a] dark:text-white",
                          done && "line-through text-[#8b8f98]"
                        )}
                      >
                        {m.title}
                      </h3>
                      {m.description && (
                        <p className="mt-0.5 line-clamp-2 text-[12px] text-[#6b7280] dark:text-[#9ca3af]">
                          {m.description}
                        </p>
                      )}
                    </div>
                  </div>
                  {can("projects:manage") && (
                    <button
                      type="button"
                      onClick={() => {
                        if (confirm(`Delete milestone "${m.title}"?`)) deleteMutation.mutate(m.id);
                      }}
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[#71717a] hover:bg-[#f2f3f5] hover:text-rose-600"
                    >
                      <HIcon icon={Delete01Icon} size={13} />
                    </button>
                  )}
                </div>

                <div className="mt-4 space-y-1.5">
                  <div className="flex items-center justify-between text-[11.5px]">
                    <span className="inline-flex items-center gap-1 tabular-nums text-[#71717a]">
                      <HIcon icon={Calendar01Icon} size={12} />
                      {m.dueDate ? format(new Date(m.dueDate), "dd/MM/yyyy") : "No target date"}
                    </span>
                    <span className="font-medium tabular-nums text-[#374151] dark:text-[#d4d4d8]">
                      {m.completedCount}/{m.taskCount} ({m.progress}%)
                    </span>
                  </div>
                  <div className="h-[4px] w-full overflow-hidden rounded-full bg-[#eceef2] dark:bg-[#24242b]">
                    <div
                      className="h-full rounded-full bg-[#0b6ef6] transition-all"
                      style={{ width: `${m.progress}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md border-[#e5e7eb] shadow-none">
          <DialogHeader>
            <DialogTitle>New milestone</DialogTitle>
            <DialogDescription>Set a goal with an optional target date.</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!title.trim()) return;
              createMutation.mutate();
            }}
            className="space-y-3"
          >
            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#374151] dark:text-[#d4d4d8]">
                Title
              </label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                placeholder="v1 Launch"
                className="h-9 w-full rounded-[9px] border border-[#e2e5ea] bg-white px-3 text-[13px] outline-none focus:border-[#a1a1aa] dark:border-[#27272c] dark:bg-[#17171b]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#374151] dark:text-[#d4d4d8]">
                Description (optional)
              </label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
                placeholder="Criteria to hit this milestone"
                className="w-full resize-none rounded-[9px] border border-[#e2e5ea] bg-white px-3 py-2 text-[12.5px] outline-none focus:border-[#a1a1aa] dark:border-[#27272c] dark:bg-[#17171b]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#374151] dark:text-[#d4d4d8]">
                Target date
              </label>
              <DatePicker value={dueDate} onChange={setDueDate} className="h-9 rounded-[9px]" />
            </div>
            <DialogFooter>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="h-8 rounded-[8px] border border-[#e5e7eb] px-3 text-[12.5px] font-medium text-[#374151]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={createMutation.isPending}
                className="h-8 rounded-[8px] bg-[#111113] px-3.5 text-[12.5px] font-medium text-white dark:bg-white dark:text-[#0a0a0a]"
              >
                Create
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
