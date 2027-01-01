import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { addMinutes, format } from "date-fns";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  CheckmarkCircle02Icon,
  CopyLinkIcon,
  Mail01Icon,
  Share08Icon,
  Tick02Icon,
  Video01Icon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import type {
  MeetingDTO,
  ProjectDTO,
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

function toIsoFromLocal(dateStr: string, timeStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const [hh, mm] = timeStr.split(":").map(Number);
  return new Date(y, m - 1, d, hh, mm, 0, 0).toISOString();
}

function formatError(err: unknown): string {
  if (err instanceof ApiError && err.details && typeof err.details === "object") {
    const entries = Object.entries(err.details as Record<string, string[] | undefined>)
      .flatMap(([k, v]) => (Array.isArray(v) && v[0] ? [`${k}: ${v[0]}`] : []));
    if (entries.length > 0) return entries.join(" · ");
  }
  return err instanceof Error ? err.message : "Could not schedule meeting";
}

export function ScheduleMeetingModal({
  open,
  onOpenChange,
  projects,
  members,
  isTeam,
  initialDate,
  onJoinMeeting,
  createdMeetingOnly,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projects: ProjectDTO[];
  members: WorkspaceMemberDTO[];
  isTeam: boolean;
  initialDate?: Date;
  onJoinMeeting: (roomCode: string) => void;
  createdMeetingOnly?: MeetingDTO | null;
}) {
  const { activeWorkspace, user } = useAuth();
  const qc = useQueryClient();
  const wid = activeWorkspace?.workspaceId;

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dateStr, setDateStr] = useState("");
  const [startTime, setStartTime] = useState("10:00");
  const [endTime, setEndTime] = useState("10:30");
  const [durationMins, setDurationMins] = useState(30);
  const [projectId, setProjectId] = useState("none");
  const [guestIds, setGuestIds] = useState<string[]>([]);
  const [notifyEmail, setNotifyEmail] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [created, setCreated] = useState<MeetingDTO | null>(null);
  const prevOpenRef = useRef(false);

  useEffect(() => {
    if (open && !prevOpenRef.current) {
      setCreated(createdMeetingOnly ?? null);
      setTitle("");
      setDescription("");
      setErrorMsg(null);
      setProjectId("none");
      setGuestIds([]);
      setNotifyEmail(true);
      const base = initialDate ?? new Date();
      setDateStr(format(base, "yyyy-MM-dd"));
      const nextHour = Math.min(22, new Date().getHours() + 1);
      setStartTime(`${pad2(nextHour)}:00`);
      setEndTime(`${pad2(nextHour)}:30`);
      setDurationMins(30);
    }
    prevOpenRef.current = open;
  }, [open, initialDate, createdMeetingOnly]);

  const applyDuration = (mins: number) => {
    setDurationMins(mins);
    const [hh, mm] = startTime.split(":").map(Number);
    const d = addMinutes(new Date(2026, 0, 1, hh, mm), mins);
    setEndTime(`${pad2(d.getHours())}:${pad2(d.getMinutes())}`);
  };

  const teammates = useMemo(
    () => members.filter((m) => m.userId !== user?.id),
    [members, user?.id]
  );

  const createMutation = useMutation({
    mutationFn: () => {
      const startIso = toIsoFromLocal(dateStr, startTime);
      let endIso = toIsoFromLocal(dateStr, endTime);
      if (new Date(endIso).getTime() <= new Date(startIso).getTime()) {
        endIso = new Date(new Date(startIso).getTime() + durationMins * 60000).toISOString();
      }
      return api.post<MeetingDTO>(`/workspaces/${wid}/meetings`, {
        title: title.trim(),
        description: description.trim() || undefined,
        agenda: description.trim() || undefined,
        startTime: startIso,
        endTime: endIso,
        projectId: projectId !== "none" ? projectId : null,
        participantIds: isTeam ? guestIds : [],
        notifyEmail,
        reminderMinutes: 15,
      });
    },
    onSuccess: (res) => {
      setCreated(res);
      toast.success("Meeting scheduled & link ready");
      qc.invalidateQueries({ queryKey: ["meetings", wid] });
      qc.invalidateQueries({ queryKey: ["calendar", wid] });
      qc.invalidateQueries({ queryKey: ["inbox", wid] });
    },
    onError: (err: unknown) => {
      const msg = formatError(err);
      setErrorMsg(msg);
      toast.error(msg);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (title.trim().length < 2) {
      setErrorMsg("Meeting name must be at least 2 characters.");
      return;
    }
    if (!dateStr) {
      setErrorMsg("Please select a date.");
      return;
    }
    createMutation.mutate();
  };

  const meetingUrl = created
    ? `${window.location.origin}/app/meetings?room=${encodeURIComponent(created.roomCode)}`
    : "";

  const handleCopy = () => {
    if (!meetingUrl) return;
    navigator.clipboard.writeText(meetingUrl);
    toast.success("Meeting link copied");
  };

  const handleShare = async () => {
    if (!created || !meetingUrl) return;
    const text = `${created.title}\nJoin on Docket: ${meetingUrl}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: created.title, text, url: meetingUrl });
        return;
      } catch {
        // user cancelled or unavailable
      }
    }
    navigator.clipboard.writeText(text);
    toast.success("Share details copied to clipboard");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[440px] border-[#e5e7eb] shadow-none dark:border-[#27272c] dark:bg-[#141418]">
        {created ? (
          <div className="space-y-4">
            <DialogHeader>
              <div className="flex items-center gap-2 text-[#15803d] dark:text-emerald-400">
                <HIcon icon={CheckmarkCircle02Icon} size={18} />
                <DialogTitle className="text-[16px]">Meeting link ready</DialogTitle>
              </div>
              <DialogDescription>
                Share this link with teammates to join <strong>{created.title}</strong>.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-2 rounded-[12px] border border-[#e5e7eb] bg-[#f9f9f8] p-3.5 dark:border-[#27272c] dark:bg-[#1a1a20]">
              <p className="text-[11px] font-medium text-[#8b8f98]">Meeting link</p>
              <div className="flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded-[8px] border border-[#e5e7eb] bg-white px-2.5 py-2 font-mono text-[11.5px] text-[#0f172a] dark:border-[#2a2a32] dark:bg-[#111114] dark:text-zinc-200">
                  {meetingUrl}
                </code>
                <Button type="button" variant="outline" size="sm" onClick={handleCopy} className="shrink-0 gap-1.5">
                  <HIcon icon={CopyLinkIcon} size={13} /> Copy
                </Button>
              </div>
              <p className="font-mono text-[11px] text-[#71717a]">
                Code: {created.roomCode}
              </p>
            </div>

            <DialogFooter className="gap-2 sm:justify-between">
              <Button type="button" variant="outline" size="sm" onClick={handleShare} className="gap-1.5">
                <HIcon icon={Share08Icon} size={13} /> Share
              </Button>
              <div className="flex gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                  Done
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    onOpenChange(false);
                    onJoinMeeting(created.roomCode);
                  }}
                  className="gap-1.5 bg-[#0b6ef6] text-white hover:bg-[#095bd1]"
                >
                  <HIcon icon={Video01Icon} size={14} /> Join now
                </Button>
              </div>
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <DialogHeader>
              <DialogTitle>Schedule meeting</DialogTitle>
              <DialogDescription>
                A shareable Docket video link is created automatically.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3">
              <div>
                <Label>Meeting name</Label>
                <Input
                  autoFocus
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Weekly design sync"
                  className="mt-1.5 h-9"
                />
              </div>

              <div>
                <Label>Description (optional)</Label>
                <Textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={2}
                  placeholder="Agenda or topics to cover..."
                  className="mt-1.5 resize-none text-[12.5px]"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-3 sm:col-span-1">
                  <Label>Date</Label>
                  <DatePicker
                    value={dateStr}
                    onChange={setDateStr}
                    className="mt-1.5 h-9"
                  />
                </div>
                <div className="col-span-1 sm:col-span-1">
                  <Label>Start</Label>
                  <TimePicker
                    value={startTime}
                    onChange={setStartTime}
                    className="mt-1.5 h-9"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <Label>End</Label>
                  <TimePicker
                    value={endTime}
                    onChange={setEndTime}
                    className="mt-1.5 h-9"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-[#8b8f98]">Duration:</span>
                {[15, 30, 45, 60].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => applyDuration(m)}
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition",
                      durationMins === m
                        ? "border-[#111113] bg-[#111113] text-white dark:border-white dark:bg-white dark:text-[#0a0a0a]"
                        : "border-[#e5e7eb] text-[#52525b] hover:bg-[#f2f3f5] dark:border-[#27272c] dark:text-[#a1a1aa]"
                    )}
                  >
                    {m}m
                  </button>
                ))}
              </div>

              {projects.length > 0 && (
                <div>
                  <Label>Space (optional)</Label>
                  <Select value={projectId} onValueChange={setProjectId}>
                    <SelectTrigger className="mt-1.5 h-9 text-[12.5px]">
                      <SelectValue placeholder="No space" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">No space</SelectItem>
                      {projects.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          <span className="flex items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 rounded-[3px]"
                              style={{ backgroundColor: p.color }}
                            />
                            {p.name}
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              {isTeam && teammates.length > 0 && (
                <div>
                  <Label>Invite teammates</Label>
                  <div className="mt-1.5 flex max-h-24 flex-wrap gap-1.5 overflow-y-auto rounded-[10px] border border-[#e5e7eb] p-2 dark:border-[#27272c]">
                    {teammates.map((m) => {
                      const picked = guestIds.includes(m.userId);
                      return (
                        <button
                          key={m.userId}
                          type="button"
                          onClick={() =>
                            setGuestIds((prev) =>
                              picked
                                ? prev.filter((id) => id !== m.userId)
                                : [...prev, m.userId]
                            )
                          }
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-full border py-0.5 pl-1 pr-2.5 text-[11.5px] font-medium transition",
                            picked
                              ? "border-[#0b6ef6] bg-[#e8f4fe] text-[#0369a1] dark:border-[#0b6ef6] dark:bg-sky-950/50 dark:text-sky-200"
                              : "border-[#e5e7eb] text-[#52525b] hover:bg-[#f5f6f8] dark:border-[#2a2a32] dark:text-[#a1a1aa]"
                          )}
                        >
                          <UserAvatar user={m.user} size="xs" className="h-4 w-4" />
                          {m.user.name.split(" ")[0]}
                          {picked && <HIcon icon={Tick02Icon} size={11} />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between rounded-[10px] border border-[#eceef1] bg-[#f9f9f8] px-3 py-2 dark:border-[#232327] dark:bg-[#16161b]">
                <span className="inline-flex items-center gap-2 text-[12px] text-[#374151] dark:text-[#d4d4d8]">
                  <HIcon icon={Mail01Icon} size={14} className="text-[#71717a]" />
                  Notify attendees by email
                </span>
                <Switch checked={notifyEmail} onCheckedChange={setNotifyEmail} />
              </div>
            </div>

            {errorMsg && (
              <p className="rounded-[8px] border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] font-medium text-rose-700 dark:border-rose-900/40 dark:bg-rose-950/30 dark:text-rose-300">
                {errorMsg}
              </p>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={createMutation.isPending}
                className="bg-[#0b6ef6] text-white hover:bg-[#095bd1]"
              >
                {createMutation.isPending ? "Creating..." : "Create meeting"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
