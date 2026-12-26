import { useEffect, useMemo, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, formatDistanceToNow } from "date-fns";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  AlertCircleIcon,
  Cancel01Icon,
  CheckmarkCircle02Icon,
  SentIcon,
  SmileIcon,
  Task01Icon,
  WorkUpdateIcon,
} from "@hugeicons/core-free-icons";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { toast } from "sonner";
import type { DailyUpdateDTO, TaskDTO, UpdateMood } from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/utils";
import type { OutletContextValue } from "@/components/layout/AppShell";
import { UserAvatar } from "@/components/shared";
import { DatePicker } from "@/components/ui/date-picker";
import { Label, Textarea } from "@/components/ui/input";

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

const MOOD_META: Record<
  UpdateMood,
  { label: string; dot: string; activeCls: string; pillCls: string }
> = {
  GREAT: {
    label: "Great",
    dot: "bg-emerald-500",
    activeCls:
      "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200",
    pillCls:
      "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300",
  },
  GOOD: {
    label: "Good",
    dot: "bg-sky-500",
    activeCls:
      "border-[#111113] bg-[#f9f9f8] text-[#0f172a] dark:border-white dark:bg-[#1f1f26] dark:text-white",
    pillCls:
      "border-[#e5e7eb] bg-[#f9f9f8] text-[#374151] dark:border-[#27272c] dark:bg-[#1b1b20] dark:text-[#d4d4d8]",
  },
  OKAY: {
    label: "Okay",
    dot: "bg-amber-500",
    activeCls:
      "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200",
    pillCls:
      "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300",
  },
  BLOCKED: {
    label: "Blocked",
    dot: "bg-rose-500",
    activeCls:
      "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200",
    pillCls:
      "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300",
  },
};

function fmtDisplayDate(iso: string): string {
  const parts = iso.slice(0, 10).split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return iso;
  return format(new Date(parts[0], parts[1] - 1, parts[2]), "MMM d, yyyy");
}

export function DailyUpdatesPage() {
  const { user, activeWorkspace, can } = useAuth();
  const { openTask } = useOutletContext<OutletContextValue>();
  const qc = useQueryClient();

  const wid = activeWorkspace?.workspaceId;
  const isTeam = activeWorkspace?.type === "TEAM";
  const canPost = can("updates:post");
  const todayIso = useMemo(() => format(new Date(), "yyyy-MM-dd"), []);

  const [filterDate, setFilterDate] = useState("");
  const [filterTab, setFilterTab] = useState<"all" | "blockers">("all");

  // Composer state
  const [postDate, setPostDate] = useState(todayIso);
  const [yesterday, setYesterday] = useState("");
  const [today, setToday] = useState("");
  const [blockers, setBlockers] = useState("");
  const [mood, setMood] = useState<UpdateMood>("GOOD");
  const [linkedTaskIds, setLinkedTaskIds] = useState<string[]>([]);
  const [taskPickerOpen, setTaskPickerOpen] = useState(false);

  const { data: updates = [], isLoading } = useQuery({
    queryKey: ["updates", wid, filterDate || "ALL"],
    queryFn: () =>
      api.get<DailyUpdateDTO[]>(
        `/workspaces/${wid}/updates${filterDate ? `?date=${encodeURIComponent(filterDate)}` : ""}`
      ),
    enabled: Boolean(wid),
  });

  // Also load the current user's update for postDate (even when filtered differently)
  const { data: myDateUpdates = [] } = useQuery({
    queryKey: ["updates", wid, postDate],
    queryFn: () =>
      api.get<DailyUpdateDTO[]>(
        `/workspaces/${wid}/updates?date=${encodeURIComponent(postDate)}`
      ),
    enabled: Boolean(wid && canPost),
  });

  const existingMine = useMemo(
    () => myDateUpdates.find((u) => u.author.id === user?.id) ?? null,
    [myDateUpdates, user?.id]
  );

  // Sync composer fields when switching postDate or after loading existing entry for that date
  useEffect(() => {
    if (existingMine) {
      setYesterday(existingMine.yesterday);
      setToday(existingMine.today);
      setBlockers(existingMine.blockers ?? "");
      setMood(existingMine.mood);
      setLinkedTaskIds(existingMine.linkedTaskIds);
    } else {
      setYesterday("");
      setToday("");
      setBlockers("");
      setMood("GOOD");
      setLinkedTaskIds([]);
    }
  }, [existingMine?.id, postDate]);

  const { data: tasks = [] } = useQuery({
    queryKey: ["tasks", wid],
    queryFn: () => api.get<TaskDTO[]>(`/workspaces/${wid}/tasks`),
    enabled: Boolean(wid && canPost),
  });

  const taskMap = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);

  const postMutation = useMutation({
    mutationFn: () =>
      api.post<DailyUpdateDTO>(`/workspaces/${wid}/updates`, {
        date: postDate,
        yesterday: yesterday.trim(),
        today: today.trim(),
        blockers: blockers.trim() || undefined,
        mood,
        linkedTaskIds,
      }),
    onSuccess: () => {
      toast.success(existingMine ? "Daily update saved" : "Daily update posted");
      qc.invalidateQueries({ queryKey: ["updates", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const withBlockersCount = useMemo(
    () => updates.filter((u) => Boolean(u.blockers && u.blockers.trim()) || u.mood === "BLOCKED").length,
    [updates]
  );

  const visibleUpdates = useMemo(() => {
    if (filterTab === "blockers") {
      return updates.filter(
        (u) => Boolean(u.blockers && u.blockers.trim()) || u.mood === "BLOCKED"
      );
    }
    return updates;
  }, [updates, filterTab]);

  const toggleLinkedTask = (taskId: string) => {
    setLinkedTaskIds((prev) => {
      if (prev.includes(taskId)) return prev.filter((id) => id !== taskId);
      if (prev.length >= 10) {
        toast.info("You can link up to 10 tasks per update");
        return prev;
      }
      return [...prev, taskId];
    });
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#0f172a] dark:text-white">
            {isTeam ? "Daily Updates" : "Daily Check-ins"}
          </h1>
          <p className="mt-1 text-[13px] text-[#71717a] dark:text-[#a1a1aa]">
            {isTeam
              ? "Async standups, daily focus, and blockers across your team in real time."
              : "Keep a daily log of what you completed, today's focus, and anything blocking you."}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <div className="w-[144px]">
            <DatePicker
              value={filterDate}
              onChange={setFilterDate}
              placeholder="Filter by date"
              disablePast={false}
            />
          </div>
          {filterDate && (
            <button
              type="button"
              onClick={() => setFilterDate("")}
              className="h-8 rounded-[8px] border border-[#e5e7eb] bg-white px-2.5 text-[12px] font-medium text-[#52525b] transition hover:bg-[#f2f3f5] dark:border-[#27272c] dark:bg-[#17171b] dark:text-[#d4d4d8]"
            >
              All dates
            </button>
          )}
        </div>
      </div>

      {/* Composer */}
      {canPost && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!today.trim()) {
              toast.error("Share what you're focusing on today");
              return;
            }
            postMutation.mutate();
          }}
          className="rounded-[14px] border border-[#e5e7eb] bg-white p-4 dark:border-[#232327] dark:bg-[#141418]"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eceef1] pb-3 dark:border-[#232327]">
            <div className="flex items-center gap-2.5">
              <UserAvatar user={user} size="sm" />
              <div>
                <h2 className="text-[13.5px] font-semibold text-[#0f172a] dark:text-white">
                  {existingMine ? "Edit your update" : "Post your daily update"}
                </h2>
                <p className="text-[11.5px] text-[#71717a] dark:text-[#8e8e96]">
                  {existingMine
                    ? `Updating entry for ${fmtDisplayDate(postDate)}`
                    : `Logging for ${fmtDisplayDate(postDate)}`}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="w-[136px]">
                <DatePicker
                  value={postDate}
                  onChange={(d) => setPostDate(d || todayIso)}
                  placeholder="Select date"
                  disablePast={false}
                />
              </div>
            </div>
          </div>

          <div className="mt-3.5 grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="update-yesterday">
                {isTeam ? "Done yesterday" : "Completed previously"}
              </Label>
              <Textarea
                id="update-yesterday"
                value={yesterday}
                onChange={(e) => setYesterday(e.target.value)}
                placeholder="Shipped, reviewed, or wrapped up..."
                maxLength={2000}
                className="min-h-[76px] resize-none rounded-[9px] text-[12.5px]"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="update-today">Focus today *</Label>
              <Textarea
                id="update-today"
                value={today}
                onChange={(e) => setToday(e.target.value)}
                placeholder="What you plan to move forward today..."
                maxLength={2000}
                required
                className="min-h-[76px] resize-none rounded-[9px] text-[12.5px]"
              />
            </div>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-12">
            <div className="space-y-1.5 md:col-span-7">
              <Label htmlFor="update-blockers">Blockers (optional)</Label>
              <Textarea
                id="update-blockers"
                value={blockers}
                onChange={(e) => setBlockers(e.target.value)}
                placeholder="Dependencies, questions, or anything slowing you down..."
                maxLength={2000}
                className="min-h-[54px] resize-none rounded-[9px] text-[12.5px]"
              />
            </div>

            <div className="flex flex-col justify-between gap-2 md:col-span-5">
              <div className="space-y-1.5">
                <Label className="inline-flex items-center gap-1">
                  <HIcon icon={SmileIcon} size={12} className="text-[#71717a]" />
                  Status
                </Label>
                <div className="flex flex-wrap gap-1.5">
                  {(["GREAT", "GOOD", "OKAY", "BLOCKED"] as UpdateMood[]).map((m) => {
                    const meta = MOOD_META[m];
                    const selected = mood === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setMood(m)}
                        className={cn(
                          "inline-flex h-8 items-center gap-1.5 rounded-[8px] border px-2.5 text-[12px] font-medium transition-colors",
                          selected
                            ? meta.activeCls
                            : "border-[#e5e7eb] bg-white text-[#52525b] hover:bg-[#f2f3f5] dark:border-[#27272c] dark:bg-[#1a1a1f] dark:text-[#a1a1aa] dark:hover:bg-[#232329]"
                        )}
                      >
                        <span className={cn("h-1.5 w-1.5 rounded-full", meta.dot)} />
                        {meta.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Linked tasks + submit */}
          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 border-t border-[#eceef1] pt-3 dark:border-[#232327]">
            <div className="flex flex-wrap items-center gap-1.5">
              <PopoverPrimitive.Root open={taskPickerOpen} onOpenChange={setTaskPickerOpen}>
                <PopoverPrimitive.Trigger asChild>
                  <button
                    type="button"
                    className="inline-flex h-7 items-center gap-1.5 rounded-[7px] border border-[#e5e7eb] bg-[#fafafa] px-2.5 text-[12px] font-medium text-[#374151] transition hover:bg-[#f2f3f5] dark:border-[#27272c] dark:bg-[#1b1b20] dark:text-[#d4d4d8]"
                  >
                    <HIcon icon={Task01Icon} size={12} />
                    Link tasks
                    {linkedTaskIds.length > 0 && (
                      <span className="tabular-nums text-[#71717a]">
                        ({linkedTaskIds.length})
                      </span>
                    )}
                  </button>
                </PopoverPrimitive.Trigger>
                <PopoverPrimitive.Portal>
                  <PopoverPrimitive.Content
                    align="start"
                    sideOffset={6}
                    className="z-50 max-h-64 w-72 overflow-y-auto rounded-[12px] border border-[#e5e7eb] bg-white p-1.5 shadow-none dark:border-[#27272c] dark:bg-[#141418]"
                  >
                    {tasks.length === 0 ? (
                      <p className="px-2.5 py-4 text-center text-[12px] text-[#71717a]">
                        No tasks in this workspace yet.
                      </p>
                    ) : (
                      tasks.slice(0, 40).map((task) => {
                        const checked = linkedTaskIds.includes(task.id);
                        return (
                          <button
                            key={task.id}
                            type="button"
                            onClick={() => toggleLinkedTask(task.id)}
                            className={cn(
                              "flex w-full items-center gap-2 rounded-[8px] px-2.5 py-2 text-left text-[12px] transition-colors",
                              checked
                                ? "bg-[#f2f3f5] text-[#0f172a] dark:bg-[#232329] dark:text-white"
                                : "text-[#374151] hover:bg-[#f9f9f8] dark:text-[#d4d4d8] dark:hover:bg-[#1c1c22]"
                            )}
                          >
                            <span
                              className={cn(
                                "flex h-4 w-4 shrink-0 items-center justify-center rounded border",
                                checked
                                  ? "border-[#111113] bg-[#111113] text-white dark:border-white dark:bg-white dark:text-[#0a0a0a]"
                                  : "border-[#d4d4d8] dark:border-[#3f3f46]"
                              )}
                            >
                              {checked && <HIcon icon={CheckmarkCircle02Icon} size={10} />}
                            </span>
                            <span className="shrink-0 font-mono text-[10.5px] text-[#71717a]">
                              {task.code}
                            </span>
                            <span className="min-w-0 flex-1 truncate">{task.title}</span>
                          </button>
                        );
                      })
                    )}
                  </PopoverPrimitive.Content>
                </PopoverPrimitive.Portal>
              </PopoverPrimitive.Root>

              {linkedTaskIds.map((id) => {
                const t = taskMap.get(id);
                if (!t) return null;
                return (
                  <span
                    key={id}
                    className="inline-flex h-7 items-center gap-1 rounded-[7px] border border-[#e5e7eb] bg-[#f9f9f8] px-2 text-[11.5px] text-[#374151] dark:border-[#27272c] dark:bg-[#1b1b20] dark:text-[#d4d4d8]"
                  >
                    <span className="font-mono text-[10.5px] text-[#71717a]">{t.code}</span>
                    <span className="max-w-[120px] truncate">{t.title}</span>
                    <button
                      type="button"
                      onClick={() => toggleLinkedTask(id)}
                      className="text-[#9ca3af] hover:text-rose-600"
                    >
                      <HIcon icon={Cancel01Icon} size={11} />
                    </button>
                  </span>
                );
              })}
            </div>

            <button
              type="submit"
              disabled={!today.trim() || postMutation.isPending}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-[#0b6ef6] px-4 text-[12.5px] font-medium text-white transition hover:bg-[#095bd1] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <HIcon icon={SentIcon} size={13} />
              {postMutation.isPending
                ? "Saving..."
                : existingMine
                ? "Save update"
                : "Post update"}
            </button>
          </div>
        </form>
      )}

      {/* Filter tabs (normal case) */}
      <div className="flex items-center gap-1 border-b border-[#e6e7eb] dark:border-[#232327]">
        {(
          [
            { id: "all", label: "All updates", count: updates.length },
            { id: "blockers", label: "With blockers", count: withBlockersCount },
          ] as const
        ).map((t) => {
          const active = filterTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setFilterTab(t.id)}
              className={cn(
                "relative flex items-center gap-1.5 px-3 py-2.5 text-[12.5px] font-medium transition-colors",
                active
                  ? "text-[#0f172a] dark:text-white"
                  : "text-[#71717a] hover:text-[#0f172a] dark:text-[#8e8e96] dark:hover:text-white"
              )}
            >
              {t.label}
              <span className="text-[11px] tabular-nums text-[#9ca3af]">{t.count}</span>
              {active && (
                <span className="absolute bottom-[-1px] left-0 right-0 h-[2px] rounded-full bg-[#0f172a] dark:bg-white" />
              )}
            </button>
          );
        })}
      </div>

      {/* Feed */}
      {isLoading ? (
        <div className="rounded-[14px] border border-[#e5e7eb] bg-white px-4 py-12 text-center text-[12.5px] text-[#71717a] dark:border-[#232327] dark:bg-[#141418]">
          Loading updates...
        </div>
      ) : visibleUpdates.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-[14px] border border-dashed border-[#d4d4d8] bg-[#fafafa] px-6 py-12 text-center dark:border-[#27272c] dark:bg-[#141418]">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-[10px] border border-[#e5e7eb] bg-white text-[#52525b] dark:border-[#27272c] dark:bg-[#1b1b20] dark:text-[#a1a1aa]">
            <HIcon icon={WorkUpdateIcon} size={18} />
          </div>
          <p className="text-[13.5px] font-semibold text-[#0f172a] dark:text-white">
            {filterTab === "blockers" ? "No blockers reported" : "No daily updates yet"}
          </p>
          <p className="mt-1 max-w-sm text-[12.5px] text-[#71717a] dark:text-[#a1a1aa]">
            {filterTab === "blockers"
              ? "Everyone looks clear for this view."
              : "Post your first update above to keep progress visible and searchable."}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleUpdates.map((u) => {
            const meta = MOOD_META[u.mood];
            const hasBlockers = Boolean(u.blockers && u.blockers.trim());
            return (
              <div
                key={u.id}
                className="rounded-[14px] border border-[#e5e7eb] bg-white p-4 dark:border-[#232327] dark:bg-[#141418]"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <UserAvatar user={u.author} size="sm" />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[13.5px] font-semibold text-[#0f172a] dark:text-white">
                          {u.author.name}
                        </span>
                        {u.author.jobTitle && (
                          <span className="text-[12px] text-[#71717a] dark:text-[#8e8e96]">
                            {u.author.jobTitle}
                          </span>
                        )}
                      </div>
                      <p className="text-[11.5px] text-[#71717a] dark:text-[#8e8e96]">
                        {fmtDisplayDate(u.date)} ·{" "}
                        {formatDistanceToNow(new Date(u.createdAt), { addSuffix: true })}
                      </p>
                    </div>
                  </div>

                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                      meta.pillCls
                    )}
                  >
                    <span className={cn("h-1.5 w-1.5 rounded-full", meta.dot)} />
                    {meta.label}
                  </span>
                </div>

                <div className="mt-3.5 grid grid-cols-1 gap-3 md:grid-cols-2">
                  {u.yesterday && (
                    <div className="rounded-[10px] border border-[#eceef1] bg-[#fafafa] px-3 py-2.5 dark:border-[#232327] dark:bg-[#18181d]">
                      <p className="text-[11px] font-medium text-[#71717a] dark:text-[#8e8e96]">
                        {isTeam ? "Done yesterday" : "Completed previously"}
                      </p>
                      <p className="mt-1 whitespace-pre-wrap text-[12.5px] leading-relaxed text-[#27272a] dark:text-[#e4e4e7]">
                        {u.yesterday}
                      </p>
                    </div>
                  )}

                  <div
                    className={cn(
                      "rounded-[10px] border border-[#eceef1] bg-[#fafafa] px-3 py-2.5 dark:border-[#232327] dark:bg-[#18181d]",
                      !u.yesterday && "md:col-span-2"
                    )}
                  >
                    <p className="text-[11px] font-medium text-[#71717a] dark:text-[#8e8e96]">
                      Focus today
                    </p>
                    <p className="mt-1 whitespace-pre-wrap text-[12.5px] leading-relaxed text-[#0f172a] dark:text-white">
                      {u.today}
                    </p>
                  </div>
                </div>

                {hasBlockers && (
                  <div className="mt-2.5 flex items-start gap-2 rounded-[10px] border border-rose-200 bg-rose-50/70 px-3 py-2.5 dark:border-rose-900/50 dark:bg-rose-950/30">
                    <HIcon
                      icon={AlertCircleIcon}
                      size={14}
                      className="mt-0.5 shrink-0 text-rose-600 dark:text-rose-400"
                    />
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-rose-700 dark:text-rose-300">
                        Blockers
                      </p>
                      <p className="mt-0.5 whitespace-pre-wrap text-[12.5px] text-rose-900 dark:text-rose-100">
                        {u.blockers}
                      </p>
                    </div>
                  </div>
                )}

                {u.linkedTasks.length > 0 && (
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    {u.linkedTasks.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => openTask(t.id)}
                        className="inline-flex h-7 items-center gap-1.5 rounded-[7px] border border-[#e5e7eb] bg-white px-2.5 text-[11.5px] text-[#374151] transition hover:bg-[#f2f3f5] dark:border-[#27272c] dark:bg-[#1a1a1f] dark:text-[#d4d4d8] dark:hover:bg-[#232329]"
                      >
                        <HIcon icon={Task01Icon} size={11} className="text-[#71717a]" />
                        <span className="font-mono text-[10.5px] text-[#71717a]">
                          {t.code}
                        </span>
                        <span className="max-w-[180px] truncate">{t.title}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
