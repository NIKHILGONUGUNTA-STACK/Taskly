import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { addMinutes, format } from "date-fns";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  Clock01Icon,
  Location01Icon,
  Mail01Icon,
  Notification02Icon,
  Tick02Icon,
  UserGroupIcon,
  Video01Icon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import type {
  MeetingDTO,
  ProjectDTO,
  TaskPriority,
  WorkspaceMemberDTO,
} from "@taskly/shared";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/utils";
import { UserAvatar } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Input, Label, Textarea } from "@/components/ui/input";
import { TimePicker } from "@/components/ui/time-picker";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from "@/components/ui/primitives";

type CreateTab = "event" | "task" | "schedule";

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

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function toIsoFromSlot(dateStr: string, timeStr: string, useUtc: boolean): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const [hh, mm] = timeStr.split(":").map(Number);
  if (useUtc) {
    return new Date(Date.UTC(y, m - 1, d, hh, mm, 0, 0)).toISOString();
  }
  return new Date(y, m - 1, d, hh, mm, 0, 0).toISOString();
}

function formatApiError(err: unknown): string {
  if (err instanceof ApiError && err.details && typeof err.details === "object") {
    const entries = Object.entries(err.details as Record<string, string[] | undefined>)
      .flatMap(([field, msgs]) =>
        Array.isArray(msgs) && msgs.length > 0 ? [`${field}: ${msgs[0]}`] : []
      );
    if (entries.length > 0) return entries.join(" · ");
  }
  return err instanceof Error ? err.message : "Could not save calendar item";
}

export function CalendarCreatePopover({
  open,
  onOpenChange,
  initialDate,
  initialHour,
  initialTab = "event",
  useUtc,
  projects,
  members,
  isTeam,
  tzLabel,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialDate: Date;
  initialHour: number;
  initialTab?: CreateTab;
  useUtc: boolean;
  projects: ProjectDTO[];
  members: WorkspaceMemberDTO[];
  isTeam: boolean;
  tzLabel: string;
}) {
  const { activeWorkspace, user, can } = useAuth();
  const qc = useQueryClient();
  const wid = activeWorkspace?.workspaceId;
  const canAssignAny = can("tasks:assign_any");

  const [tab, setTab] = useState<CreateTab>("event");
  const [title, setTitle] = useState("");
  const [dateStr, setDateStr] = useState("");
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("10:00");
  const [durationMins, setDurationMins] = useState(30);
  const [projectId, setProjectId] = useState<string>("none");
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");
  const [addVideoCall, setAddVideoCall] = useState(true);
  const [notifyEmail, setNotifyEmail] = useState(true);
  const [reminderMinutes, setReminderMinutes] = useState("30");
  const [priority, setPriority] = useState<TaskPriority>("MEDIUM");
  const [assigneeId, setAssigneeId] = useState<string>("");
  const [guestIds, setGuestIds] = useState<string[]>([]);
  const [guestQuery, setGuestQuery] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const prevOpenRef = useRef(false);

  useEffect(() => {
    if (open && !prevOpenRef.current) {
      setTab(initialTab);
      setTitle("");
      setLocation("");
      setDescription("");
      setGuestIds([]);
      setGuestQuery("");
      setFormError(null);
      setAddVideoCall(true);
      setNotifyEmail(true);
      setReminderMinutes("30");
      setPriority("MEDIUM");
      setAssigneeId(user?.id || "");
      setProjectId(projects[0]?.id || "none");
      setDateStr(format(initialDate, "yyyy-MM-dd"));
      const sh = Math.min(23, Math.max(0, initialHour));
      const eh = Math.min(23, sh + 1);
      setStartTime(`${pad2(sh)}:00`);
      setEndTime(sh === 23 ? "23:59" : `${pad2(eh)}:00`);
      setDurationMins(30);
    }
    prevOpenRef.current = open;
  }, [open, initialDate, initialHour, initialTab, projects, user?.id]);

  // If projects finish loading while modal is open on Task tab, select the first one automatically
  useEffect(() => {
    if (open && tab === "task" && projectId === "none" && projects.length > 0) {
      setProjectId(projects[0].id);
    }
  }, [open, tab, projectId, projects]);

  const applyDuration = (mins: number) => {
    setDurationMins(mins);
    const [hh, mm] = startTime.split(":").map(Number);
    const base = new Date(2026, 0, 1, hh, mm);
    const end = addMinutes(base, mins);
    setEndTime(`${pad2(end.getHours())}:${pad2(end.getMinutes())}`);
  };

  const filteredMembers = useMemo(() => {
    const q = guestQuery.trim().toLowerCase();
    return members.filter(
      (m) =>
        m.userId !== user?.id &&
        (!q ||
          m.user.name.toLowerCase().includes(q) ||
          m.user.email.toLowerCase().includes(q))
    );
  }, [members, guestQuery, user?.id]);

  const toggleGuest = (uid: string) => {
    setGuestIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const createMeetingMutation = useMutation({
    mutationFn: () => {
      const startIso = toIsoFromSlot(dateStr, startTime, useUtc);
      let endIso = toIsoFromSlot(dateStr, endTime, useUtc);
      if (new Date(endIso).getTime() <= new Date(startIso).getTime()) {
        endIso = new Date(new Date(startIso).getTime() + durationMins * 60000).toISOString();
      }
      const agendaParts = [
        location.trim() ? `Location: ${location.trim()}` : "",
        description.trim(),
      ].filter(Boolean);

      return api.post<MeetingDTO>(`/workspaces/${wid}/meetings`, {
        title: title.trim(),
        agenda: agendaParts.join("\n") || undefined,
        description: description.trim() || undefined,
        startTime: startIso,
        endTime: endIso,
        projectId: projectId !== "none" ? projectId : null,
        participantIds: isTeam ? guestIds : [],
        meetingLink: addVideoCall ? undefined : location.trim() || undefined,
        notifyEmail,
        reminderMinutes:
          reminderMinutes === "none" ? null : Number(reminderMinutes),
      });
    },
    onSuccess: (created) => {
      toast.success(
        tab === "schedule"
          ? `Scheduled "${created.title}"${notifyEmail ? " · email sent" : ""}`
          : `Event "${created.title}" created${notifyEmail ? " · email sent" : ""}`
      );
      qc.invalidateQueries({ queryKey: ["calendar", wid] });
      qc.invalidateQueries({ queryKey: ["meetings", wid] });
      qc.invalidateQueries({ queryKey: ["inbox", wid] });
      onOpenChange(false);
    },
    onError: (err: unknown) => {
      const msg = formatApiError(err);
      setFormError(msg);
      toast.error(msg);
    },
  });

  const createTaskMutation = useMutation({
    mutationFn: () => {
      const targetProjectId = projectId !== "none" ? projectId : projects[0]?.id;
      if (!targetProjectId) throw new Error("Create a Work Space first to add tasks.");
      return api.post(`/workspaces/${wid}/tasks`, {
        projectId: targetProjectId,
        title: title.trim(),
        description: description.trim() || undefined,
        status: "TODO",
        priority,
        dueDate: toIsoFromSlot(dateStr, startTime, useUtc),
        dueTime: startTime,
        assigneeId: isTeam && canAssignAny && assigneeId ? assigneeId : user?.id,
      });
    },
    onSuccess: () => {
      toast.success("Task added to calendar");
      qc.invalidateQueries({ queryKey: ["calendar", wid] });
      qc.invalidateQueries({ queryKey: ["tasks", wid] });
      qc.invalidateQueries({ queryKey: ["projects", wid] });
      onOpenChange(false);
    },
    onError: (err: unknown) => {
      const msg = formatApiError(err);
      setFormError(msg);
      toast.error(msg);
    },
  });

  const isPending = createMeetingMutation.isPending || createTaskMutation.isPending;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const trimmed = title.trim();
    if (!trimmed) {
      setFormError("Please enter a title.");
      return;
    }
    if (!dateStr) {
      setFormError("Please pick a date.");
      return;
    }
    if (!wid) {
      setFormError("No active workspace selected.");
      return;
    }
    if (tab === "task") {
      if (projects.length === 0) {
        setFormError("Create a Work Space first to add tasks.");
        return;
      }
      createTaskMutation.mutate();
    } else {
      if (trimmed.length < 2) {
        setFormError("Title must be at least 2 characters.");
        return;
      }
      createMeetingMutation.mutate();
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[460px] gap-0 overflow-hidden border-[#e5e7eb] p-0 shadow-none dark:border-[#27272c] dark:bg-[#141418]">
        <DialogHeader className="sr-only">
          <DialogTitle>Create calendar item</DialogTitle>
          <DialogDescription>Schedule an event, task, or meeting.</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate>
          {/* Top title + segmented tabs */}
          <div className="border-b border-[#eceef1] px-5 pb-3 pt-5 dark:border-[#232327]">
            <input
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Add title"
              required
              className="w-full bg-transparent text-[19px] font-medium tracking-[-0.015em] text-[#0f172a] outline-none placeholder:text-[#9ca3af] dark:text-white"
            />
            <div className="mt-3 flex items-center gap-1.5">
              {(
                [
                  { id: "event", label: "Event" },
                  { id: "task", label: "Task" },
                  { id: "schedule", label: "Schedule" },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTab(t.id);
                    if (t.id === "schedule") {
                      setAddVideoCall(true);
                      applyDuration(durationMins);
                    }
                  }}
                  className={cn(
                    "rounded-full px-3 py-1 text-[12px] font-medium transition",
                    tab === t.id
                      ? "bg-[#111113] text-white dark:bg-white dark:text-[#0a0a0a]"
                      : "bg-[#f2f3f5] text-[#52525b] hover:bg-[#e5e7eb] dark:bg-[#1f1f25] dark:text-[#a1a1aa]"
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-[62vh] space-y-3.5 overflow-y-auto px-5 py-4">
            {/* Date & Time row */}
            <div className="flex items-start gap-3">
              <HIcon icon={Clock01Icon} size={16} className="mt-2 shrink-0 text-[#71717a]" />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <DatePicker
                    value={dateStr}
                    onChange={setDateStr}
                    className="h-8 w-[128px] text-[12px]"
                  />
                  <TimePicker
                    value={startTime}
                    onChange={setStartTime}
                    className="h-8 w-[112px] text-[12px]"
                  />
                  {tab !== "task" && (
                    <>
                      <span className="text-[12px] text-[#8b8f98]">–</span>
                      <TimePicker
                        value={endTime}
                        onChange={setEndTime}
                        className="h-8 w-[112px] text-[12px]"
                      />
                    </>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-[5px] bg-[#f1f3f5] px-1.5 py-0.5 text-[10.5px] font-medium text-[#52525b] dark:bg-[#232329] dark:text-[#a1a1aa]">
                    {tzLabel}
                  </span>
                  {tab === "schedule" && (
                    <div className="flex items-center gap-1">
                      {[15, 30, 45, 60].map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => applyDuration(m)}
                          className={cn(
                            "rounded-full border px-2 py-0.5 text-[10.5px] font-medium transition",
                            durationMins === m
                              ? "border-[#111113] bg-[#111113] text-white dark:border-white dark:bg-white dark:text-[#0a0a0a]"
                              : "border-[#e5e7eb] text-[#52525b] hover:bg-[#f5f6f8] dark:border-[#27272c] dark:text-[#a1a1aa]"
                          )}
                        >
                          {m}m
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Team People Picker */}
            {isTeam && members.length > 0 && (tab !== "task" || canAssignAny) && (
              <div className="flex items-start gap-3">
                <HIcon
                  icon={UserGroupIcon}
                  size={16}
                  className="mt-2 shrink-0 text-[#71717a]"
                />
                {tab === "task" ? (
                  <div className="flex-1">
                    <Label className="text-[11px] text-[#8b8f98]">Assign to</Label>
                    <Select value={assigneeId} onValueChange={setAssigneeId}>
                      <SelectTrigger className="mt-1 h-8 text-[12px]">
                        <SelectValue placeholder="Select teammate" />
                      </SelectTrigger>
                      <SelectContent>
                        {members.map((m) => (
                          <SelectItem key={m.userId} value={m.userId}>
                            <span className="flex items-center gap-2">
                              <UserAvatar user={m.user} size="xs" className="h-4 w-4" />
                              <span>{m.user.name}</span>
                            </span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : (
                  <div className="flex-1 space-y-1.5">
                    <Input
                      value={guestQuery}
                      onChange={(e) => setGuestQuery(e.target.value)}
                      placeholder="Add guests from team..."
                      className="h-8 text-[12px]"
                    />
                    {guestIds.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {guestIds.map((uid) => {
                          const m = members.find((x) => x.userId === uid);
                          if (!m) return null;
                          return (
                            <button
                              key={uid}
                              type="button"
                              onClick={() => toggleGuest(uid)}
                              className="inline-flex items-center gap-1 rounded-full border border-[#e5e7eb] bg-[#f9f9f8] py-0.5 pl-1 pr-2 text-[11px] font-medium text-[#0f172a] dark:border-[#2a2a32] dark:bg-[#1b1b22] dark:text-white"
                            >
                              <UserAvatar user={m.user} size="xs" className="h-4 w-4" />
                              <span>{m.user.name.split(" ")[0]}</span>
                              <span className="text-[#8b8f98]">×</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <div className="max-h-28 space-y-0.5 overflow-y-auto rounded-[8px] border border-[#eceef1] p-1 dark:border-[#232327]">
                      {filteredMembers.length === 0 ? (
                        <p className="px-2 py-1.5 text-[11px] text-[#8b8f98]">
                          No teammates found
                        </p>
                      ) : (
                        filteredMembers.map((m) => {
                          const picked = guestIds.includes(m.userId);
                          return (
                            <button
                              key={m.userId}
                              type="button"
                              onClick={() => toggleGuest(m.userId)}
                              className={cn(
                                "flex w-full items-center justify-between gap-2 rounded-[6px] px-2 py-1 text-left text-[12px] transition",
                                picked
                                  ? "bg-[#eae9e7] dark:bg-[#232329]"
                                  : "hover:bg-[#f5f6f8] dark:hover:bg-[#1c1c22]"
                              )}
                            >
                              <span className="flex min-w-0 items-center gap-2">
                                <UserAvatar user={m.user} size="xs" className="h-5 w-5" />
                                <span className="truncate font-medium text-[#0f172a] dark:text-white">
                                  {m.user.name}
                                </span>
                                <span className="truncate text-[11px] text-[#8b8f98]">
                                  {m.user.email}
                                </span>
                              </span>
                              {picked && (
                                <HIcon icon={Tick02Icon} size={13} className="shrink-0 text-[#0b6ef6]" />
                              )}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Video conferencing toggle (Event / Schedule) */}
            {tab !== "task" && (
              <div className="flex items-center justify-between gap-3 rounded-[10px] border border-[#eceef1] bg-[#f9f9f8] px-3 py-2 dark:border-[#232327] dark:bg-[#16161b]">
                <div className="flex items-center gap-2.5">
                  <HIcon icon={Video01Icon} size={15} className="text-[#0b6ef6]" />
                  <div>
                    <p className="text-[12.5px] font-medium text-[#0f172a] dark:text-white">
                      Add Taskly Video Call
                    </p>
                    <p className="text-[11px] text-[#8b8f98]">
                      Generates an instant meeting room link
                    </p>
                  </div>
                </div>
                <Switch checked={addVideoCall} onCheckedChange={setAddVideoCall} />
              </div>
            )}

            {/* Task priority */}
            {tab === "task" && (
              <div className="flex items-center gap-3">
                <span className="w-4 shrink-0" />
                <div className="flex flex-wrap items-center gap-1.5">
                  {(["LOW", "MEDIUM", "HIGH", "URGENT"] as TaskPriority[]).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPriority(p)}
                      className={cn(
                        "rounded-full border px-2.5 py-0.5 text-[11px] font-medium capitalize transition",
                        priority === p
                          ? "border-[#111113] bg-[#111113] text-white dark:border-white dark:bg-white dark:text-[#0a0a0a]"
                          : "border-[#e5e7eb] text-[#52525b] hover:bg-[#f2f3f5] dark:border-[#27272c] dark:text-[#a1a1aa]"
                      )}
                    >
                      {p.toLowerCase()}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Space / Project */}
            {projects.length > 0 && (
              <div className="flex items-center gap-3">
                <span className="h-4 w-4 shrink-0 rounded-[4px] border border-[#e5e7eb] dark:border-[#2a2a32]" />
                <Select value={projectId} onValueChange={setProjectId}>
                  <SelectTrigger className="h-8 flex-1 text-[12px]">
                    <SelectValue placeholder="Link to Work Space" />
                  </SelectTrigger>
                  <SelectContent>
                    {tab !== "task" && <SelectItem value="none">No space</SelectItem>}
                    {projects.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        <span className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 rounded-[3px]"
                            style={{ backgroundColor: p.color }}
                          />
                          <span>{p.name}</span>
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Location */}
            {tab !== "task" && (
              <div className="flex items-center gap-3">
                <HIcon icon={Location01Icon} size={15} className="shrink-0 text-[#71717a]" />
                <Input
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Add location or external meeting link"
                  className="h-8 text-[12px]"
                />
              </div>
            )}

            {/* Description / Agenda */}
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              placeholder={
                tab === "task" ? "Add task notes..." : "Add description or meeting agenda..."
              }
              className="resize-none text-[12.5px]"
            />

            {/* Reminder & Email Notification */}
            {tab !== "task" && (
              <div className="space-y-2 rounded-[10px] border border-[#eceef1] p-3 dark:border-[#232327]">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[12px] text-[#374151] dark:text-[#d4d4d8]">
                    <HIcon icon={Notification02Icon} size={14} className="text-[#71717a]" />
                    <span>Reminder</span>
                  </div>
                  <Select value={reminderMinutes} onValueChange={setReminderMinutes}>
                    <SelectTrigger className="h-7 w-[140px] text-[11.5px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">No reminder</SelectItem>
                      <SelectItem value="0">At start time</SelectItem>
                      <SelectItem value="15">15 min before</SelectItem>
                      <SelectItem value="30">30 min before</SelectItem>
                      <SelectItem value="60">1 hour before</SelectItem>
                      <SelectItem value="1440">1 day before</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-[#eceef1] pt-2 dark:border-[#232327]">
                  <div className="flex items-center gap-2 text-[12px] text-[#374151] dark:text-[#d4d4d8]">
                    <HIcon icon={Mail01Icon} size={14} className="text-[#71717a]" />
                    <span>Send email invite / reminder</span>
                  </div>
                  <Switch checked={notifyEmail} onCheckedChange={setNotifyEmail} />
                </div>
              </div>
            )}
          </div>

          {formError && (
            <p className="border-t border-rose-100 bg-rose-50 px-5 py-2 text-[12px] font-medium text-rose-700 dark:border-rose-900/40 dark:bg-rose-950/30 dark:text-rose-300">
              {formError}
            </p>
          )}
          <DialogFooter className="border-t border-[#eceef1] px-5 py-3 dark:border-[#232327]">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isPending || !title.trim()}
              className="bg-[#0b6ef6] text-white hover:bg-[#095bd1]"
            >
              {isPending
                ? "Saving..."
                : tab === "task"
                ? "Create task"
                : tab === "schedule"
                ? "Schedule"
                : "Save event"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
