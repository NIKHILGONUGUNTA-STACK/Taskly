import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { addMinutes, format, formatDistanceToNow, isPast } from "date-fns";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  Calendar03Icon,
  CopyLinkIcon,
  Delete01Icon,
  Mail01Icon,
  PlusSignIcon,
  Video01Icon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import type {
  MeetingDTO,
  ProjectDTO,
  WorkspaceMemberDTO,
} from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/utils";
import { UserAvatar } from "@/components/shared";
import { CalendarCreatePopover } from "@/components/calendar/CalendarCreatePopover";
import { MeetingRoom } from "@/components/meetings/MeetingRoom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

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

export function MeetingsPage() {
  const { activeWorkspace, can } = useAuth();
  const [params, setParams] = useSearchParams();
  const qc = useQueryClient();
  const wid = activeWorkspace?.workspaceId;
  const isTeam = activeWorkspace?.type === "TEAM";

  const roomParam = params.get("room") || "";
  const [tab, setTab] = useState<"upcoming" | "past" | "all">("upcoming");
  const [joinCode, setJoinCode] = useState("");
  const [scheduleOpen, setScheduleOpen] = useState(false);

  const { data: meetings = [], isLoading } = useQuery({
    queryKey: ["meetings", wid],
    queryFn: () => api.get<MeetingDTO[]>(`/workspaces/${wid}/meetings`),
    enabled: Boolean(wid),
  });

  const { data: projects = [] } = useQuery({
    queryKey: ["projects", wid],
    queryFn: () => api.get<ProjectDTO[]>(`/workspaces/${wid}/projects`),
    enabled: Boolean(wid),
  });

  const { data: members = [] } = useQuery({
    queryKey: ["members", wid],
    queryFn: () => api.get<WorkspaceMemberDTO[]>(`/workspaces/${wid}/members`),
    enabled: Boolean(wid),
  });

  const activeProjects = useMemo(
    () => projects.filter((p) => p.status !== "ARCHIVED"),
    [projects]
  );

  const activeMeeting = useMemo(
    () => (roomParam ? meetings.find((m) => m.roomCode === roomParam) ?? null : null),
    [meetings, roomParam]
  );

  const startInstantMutation = useMutation({
    mutationFn: () => {
      const start = new Date();
      const end = addMinutes(start, 45);
      return api.post<MeetingDTO>(`/workspaces/${wid}/meetings`, {
        title: "Instant meeting",
        startTime: start.toISOString(),
        endTime: end.toISOString(),
        participantIds: [],
        notifyEmail: false,
      });
    },
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: ["meetings", wid] });
      qc.invalidateQueries({ queryKey: ["calendar", wid] });
      setParams({ room: created.roomCode });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/workspaces/${wid}/meetings/${id}`),
    onSuccess: () => {
      toast.success("Meeting deleted");
      qc.invalidateQueries({ queryKey: ["meetings", wid] });
      qc.invalidateQueries({ queryKey: ["calendar", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const remindMutation = useMutation({
    mutationFn: (id: string) =>
      api.post<{ notified: number }>(`/workspaces/${wid}/meetings/${id}/remind`, {}),
    onSuccess: (res) =>
      toast.success(`Email reminder sent to ${res.notified} attendee(s)`),
    onError: (err: Error) => toast.error(err.message),
  });

  const filtered = useMemo(() => {
    const now = new Date();
    if (tab === "upcoming") {
      return meetings.filter((m) => new Date(m.endTime) >= now && m.status !== "ENDED");
    }
    if (tab === "past") {
      return meetings
        .filter((m) => new Date(m.endTime) < now || m.status === "ENDED")
        .reverse();
    }
    return meetings;
  }, [meetings, tab]);

  if (activeMeeting) {
    return (
      <MeetingRoom
        meeting={activeMeeting}
        projects={activeProjects}
        onLeave={() => {
          const next = new URLSearchParams(params);
          next.delete("room");
          setParams(next);
        }}
      />
    );
  }

  const handleJoinCode = (e: React.FormEvent) => {
    e.preventDefault();
    const code = joinCode.trim();
    if (!code) return;
    const found = meetings.find((m) => m.roomCode.toLowerCase() === code.toLowerCase());
    if (!found) {
      toast.error("No meeting found with that code in this workspace.");
      return;
    }
    setJoinCode("");
    setParams({ room: found.roomCode });
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#0f172a] dark:text-white">
            Meetings
          </h1>
          <p className="mt-1 text-[13px] text-[#71717a] dark:text-[#a1a1aa]">
            Host HD video calls with screen sharing, live chat, notes, and action items.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <form onSubmit={handleJoinCode} className="flex items-center gap-1.5">
            <Input
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
              placeholder="Enter room code"
              className="h-8 w-40 rounded-full px-3 text-[12px]"
            />
            <Button type="submit" variant="outline" size="sm" className="h-8 rounded-full">
              Join
            </Button>
          </form>
          {can("meetings:create") && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setScheduleOpen(true)}
                className="h-8 gap-1.5 rounded-full"
              >
                <HIcon icon={PlusSignIcon} size={13} />
                Schedule
              </Button>
              <Button
                size="sm"
                disabled={startInstantMutation.isPending}
                onClick={() => startInstantMutation.mutate()}
                className="h-8 gap-1.5 rounded-full bg-[#0b6ef6] text-white hover:bg-[#095bd1]"
              >
                <HIcon icon={Video01Icon} size={14} />
                {startInstantMutation.isPending ? "Starting..." : "New meeting"}
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-[#e6e7eb] dark:border-[#232327]">
        {(["upcoming", "past", "all"] as const).map((id) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={cn(
                "relative px-3 py-2.5 text-[12.5px] font-medium capitalize transition-colors",
                active
                  ? "text-[#0f172a] dark:text-white"
                  : "text-[#71717a] hover:text-[#0f172a] dark:text-[#8e8e96] dark:hover:text-white"
              )}
            >
              {id}
              {active && (
                <span className="absolute bottom-[-1px] left-0 right-0 h-[2px] rounded-full bg-[#0f172a] dark:bg-white" />
              )}
            </button>
          );
        })}
      </div>

      {/* Meeting list */}
      {isLoading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-[14px] border border-[#eceef1] bg-[#fafafa] dark:border-[#232327] dark:bg-[#16161b]"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-[14px] border border-dashed border-[#e5e7eb] bg-white px-6 py-20 text-center dark:border-[#27272c] dark:bg-[#141418]">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-[10px] border border-[#e5e7eb] bg-[#fafafa] text-[#71717a] dark:border-[#27272c] dark:bg-[#17171b]">
            <HIcon icon={Video01Icon} size={18} />
          </div>
          <p className="text-[14px] font-semibold text-[#0f172a] dark:text-white">
            No {tab === "all" ? "" : tab} meetings
          </p>
          <p className="mt-1 max-w-sm text-[12.5px] text-[#8b8f98]">
            Start an instant video call or schedule one directly from the Calendar.
          </p>
          {can("meetings:create") && (
            <Button
              size="sm"
              onClick={() => startInstantMutation.mutate()}
              className="mt-4 h-8 gap-1.5 rounded-full bg-[#0b6ef6] text-white hover:bg-[#095bd1]"
            >
              <HIcon icon={Video01Icon} size={14} /> Start instant meeting
            </Button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {filtered.map((m) => {
            const start = new Date(m.startTime);
            const end = new Date(m.endTime);
            const liveNow = !isPast(end) && isPast(start);
            return (
              <div
                key={m.id}
                className="flex flex-col justify-between gap-3 rounded-[14px] border border-[#e5e7eb] bg-white p-4 transition hover:border-[#cbd2dc] dark:border-[#232327] dark:bg-[#141418] dark:hover:border-[#3f3f46]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {liveNow && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 text-[10.5px] font-semibold text-rose-600 dark:text-rose-400">
                          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-500" />
                          Live now
                        </span>
                      )}
                      <h3 className="truncate text-[14.5px] font-semibold text-[#0f172a] dark:text-white">
                        {m.title}
                      </h3>
                      {m.project && (
                        <span
                          className="rounded-[5px] px-1.5 py-0.5 text-[10px] font-medium text-white"
                          style={{ backgroundColor: m.project.color }}
                        >
                          {m.project.key}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[12px] text-[#71717a] dark:text-[#a1a1aa]">
                      <HIcon icon={Calendar03Icon} size={13} />
                      <span className="tabular-nums">
                        {format(start, "EEE, MMM d · h:mm a")} – {format(end, "h:mm a")}
                      </span>
                      {!isPast(start) && (
                        <span className="text-[11px] text-[#8b8f98]">
                          ({formatDistanceToNow(start, { addSuffix: true })})
                        </span>
                      )}
                    </div>
                    {m.agenda && (
                      <p className="mt-2 line-clamp-2 text-[12px] text-[#52525b] dark:text-[#a1a1aa]">
                        {m.agenda}
                      </p>
                    )}
                  </div>
                  <span className="shrink-0 rounded-[6px] border border-[#eceef1] bg-[#fafafa] px-2 py-0.5 font-mono text-[10.5px] text-[#52525b] dark:border-[#27272c] dark:bg-[#17171c] dark:text-[#a1a1aa]">
                    {m.roomCode}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#f1f3f5] pt-3 dark:border-[#1f1f25]">
                  <div className="flex items-center -space-x-1.5">
                    {m.participants.slice(0, 5).map((p) => (
                      <UserAvatar
                        key={p.user.id}
                        user={p.user}
                        size="xs"
                        className="h-6 w-6 ring-2 ring-white dark:ring-[#141418]"
                      />
                    ))}
                    {m.participants.length > 5 && (
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#f1f3f5] text-[10px] font-medium text-[#52525b] ring-2 ring-white dark:bg-[#232329] dark:text-[#d4d4d8] dark:ring-[#141418]">
                        +{m.participants.length - 5}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      title="Copy invite link"
                      onClick={() => {
                        navigator.clipboard.writeText(
                          `${window.location.origin}/app/meetings?room=${encodeURIComponent(
                            m.roomCode
                          )}`
                        );
                        toast.success("Meeting link copied");
                      }}
                      className="flex h-7 w-7 items-center justify-center rounded-full border border-[#e5e7eb] text-[#52525b] hover:bg-[#f2f3f5] dark:border-[#27272c] dark:text-[#a1a1aa] dark:hover:bg-[#1c1c22]"
                    >
                      <HIcon icon={CopyLinkIcon} size={13} />
                    </button>
                    <button
                      type="button"
                      title="Send email reminder"
                      disabled={remindMutation.isPending}
                      onClick={() => remindMutation.mutate(m.id)}
                      className="flex h-7 w-7 items-center justify-center rounded-full border border-[#e5e7eb] text-[#52525b] hover:bg-[#f2f3f5] dark:border-[#27272c] dark:text-[#a1a1aa] dark:hover:bg-[#1c1c22]"
                    >
                      <HIcon icon={Mail01Icon} size={13} />
                    </button>
                    {can("meetings:create") && (
                      <button
                        type="button"
                        title="Delete meeting"
                        onClick={() => {
                          if (confirm(`Delete "${m.title}"?`)) deleteMutation.mutate(m.id);
                        }}
                        className="flex h-7 w-7 items-center justify-center rounded-full border border-[#e5e7eb] text-[#52525b] hover:bg-rose-50 hover:text-rose-600 dark:border-[#27272c] dark:text-[#a1a1aa] dark:hover:bg-rose-950/30"
                      >
                        <HIcon icon={Delete01Icon} size={13} />
                      </button>
                    )}
                    <Button
                      size="sm"
                      onClick={() => setParams({ room: m.roomCode })}
                      className="ml-1 h-7 gap-1.5 rounded-full bg-[#0b6ef6] px-3 text-[12px] text-white hover:bg-[#095bd1]"
                    >
                      <HIcon icon={Video01Icon} size={13} />
                      Join
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <CalendarCreatePopover
        open={scheduleOpen}
        onOpenChange={setScheduleOpen}
        initialDate={new Date()}
        initialHour={Math.min(22, new Date().getHours() + 1)}
        useUtc={false}
        projects={activeProjects}
        members={members}
        isTeam={isTeam}
        tzLabel={`UTC${-new Date().getTimezoneOffset() >= 0 ? "+" : "-"}${String(
          Math.floor(Math.abs(new Date().getTimezoneOffset()) / 60)
        ).padStart(2, "0")}:${String(Math.abs(new Date().getTimezoneOffset()) % 60).padStart(
          2,
          "0"
        )}`}
      />
    </div>
  );
}
