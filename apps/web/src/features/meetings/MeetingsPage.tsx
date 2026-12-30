import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addDays,
  addMinutes,
  addWeeks,
  eachDayOfInterval,
  format,
  formatDistanceToNow,
  isPast,
  isSameDay,
  startOfWeek,
  subWeeks,
} from "date-fns";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  ArrowLeft01Icon,
  ArrowRight01Icon,
  Calendar03Icon,
  CallIcon,
  CopyLinkIcon,
  Delete01Icon,
  Link01Icon,
  Mail01Icon,
  MoreHorizontalCircle01Icon,
  PlusSignIcon,
  Share08Icon,
  Shield01Icon,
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
import { MeetingLinkModal } from "@/components/meetings/MeetingLinkModal";
import { MeetingRoom } from "@/components/meetings/MeetingRoom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ActionTooltip, TooltipProvider } from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/primitives";

type LobbyMode = "meetings" | "calls";
type MeetingFilter = "day" | "upcoming" | "past" | "all";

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

function extractRoomCode(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return "";
  try {
    if (trimmed.includes("room=")) {
      const url = new URL(trimmed.startsWith("http") ? trimmed : `https://x.local/${trimmed}`);
      return url.searchParams.get("room") || trimmed;
    }
  } catch {
    // plain room code
  }
  return trimmed;
}

export function MeetingsPage() {
  const { activeWorkspace, user, onlineUserIds, can } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const qc = useQueryClient();
  const wid = activeWorkspace?.workspaceId;
  const isTeam = activeWorkspace?.type === "TEAM";

  const roomParam = params.get("room") || "";
  const isInstantParam = params.get("instant") === "1";
  const [mode, setMode] = useState<LobbyMode>("meetings");
  const [filter, setFilter] = useState<MeetingFilter>("upcoming");
  const [selectedDay, setSelectedDay] = useState<Date>(() => new Date());
  const [joinCode, setJoinCode] = useState("");
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [linkPreviewMeeting, setLinkPreviewMeeting] = useState<MeetingDTO | null>(null);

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

  const weekDays = useMemo(() => {
    const start = startOfWeek(selectedDay, { weekStartsOn: 0 });
    return eachDayOfInterval({ start, end: addDays(start, 6) });
  }, [selectedDay]);

  const startInstantMutation = useMutation({
    mutationFn: (opts?: { title?: string; participantIds?: string[]; openLinkOnly?: boolean }) => {
      const start = new Date();
      const end = addMinutes(start, 45);
      return api
        .post<MeetingDTO>(`/workspaces/${wid}/meetings`, {
          title: opts?.title || "Instant meeting",
          startTime: start.toISOString(),
          endTime: end.toISOString(),
          participantIds: opts?.participantIds ?? [],
          notifyEmail: Boolean(opts?.participantIds?.length),
        })
        .then((res) => ({ res, openLinkOnly: Boolean(opts?.openLinkOnly) }));
    },
    onSuccess: ({ res, openLinkOnly }) => {
      qc.invalidateQueries({ queryKey: ["meetings", wid] });
      qc.invalidateQueries({ queryKey: ["calendar", wid] });
      if (openLinkOnly) {
        setLinkPreviewMeeting(res);
        setLinkModalOpen(true);
      } else {
        setParams({ room: res.roomCode, instant: "1" });
      }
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
    if (filter === "day") {
      return meetings.filter((m) => isSameDay(new Date(m.startTime), selectedDay));
    }
    if (filter === "upcoming") {
      return meetings.filter((m) => new Date(m.endTime) >= now && m.status !== "ENDED");
    }
    if (filter === "past") {
      return meetings
        .filter((m) => new Date(m.endTime) < now || m.status === "ENDED")
        .reverse();
    }
    return meetings;
  }, [meetings, filter, selectedDay]);

  const teammates = useMemo(
    () => members.filter((m) => m.userId !== user?.id),
    [members, user?.id]
  );

  const shareMeeting = async (m: MeetingDTO) => {
    const url = `${window.location.origin}/app/meetings?room=${encodeURIComponent(m.roomCode)}`;
    const text = `${m.title} (${format(new Date(m.startTime), "EEE, MMM d · h:mm a")})\nJoin on Taskly: ${url}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: m.title, text, url });
        return;
      } catch {
        // fallback copy
      }
    }
    navigator.clipboard.writeText(text);
    toast.success("Share details copied");
  };

  if (activeMeeting) {
    return (
      <MeetingRoom
        meeting={activeMeeting}
        projects={activeProjects}
        wsMembers={members}
        isInstant={isInstantParam}
        onLeave={() => {
          const next = new URLSearchParams(params);
          next.delete("room");
          next.delete("instant");
          setParams(next);
        }}
      />
    );
  }

  const handleJoinCode = (e: React.FormEvent) => {
    e.preventDefault();
    const code = extractRoomCode(joinCode);
    if (!code) return;
    const found = meetings.find((m) => m.roomCode.toLowerCase() === code.toLowerCase());
    if (!found) {
      toast.error("No meeting found with that code or link in this workspace.");
      return;
    }
    setJoinCode("");
    setParams({ room: found.roomCode });
  };

  const today = new Date();

  return (
    <TooltipProvider delayDuration={120} skipDelayDuration={200}>
    <div className="space-y-5">
      {/* Top Meet-inspired action bar (Light & Dark theme-aware) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center rounded-full border border-[#e5e7eb] bg-[#f9f9f8] p-0.5 dark:border-[#27272c] dark:bg-[#16161b]">
            <button
              type="button"
              onClick={() => setMode("meetings")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition",
                mode === "meetings"
                  ? "border border-[#e5e7eb] bg-white text-[#0f172a] dark:border-[#303038] dark:bg-[#222229] dark:text-white"
                  : "text-[#71717a] hover:text-[#0f172a] dark:hover:text-white"
              )}
            >
              <HIcon icon={Calendar03Icon} size={13.5} />
              Meetings
            </button>
            <button
              type="button"
              onClick={() => setMode("calls")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition",
                mode === "calls"
                  ? "border border-[#e5e7eb] bg-white text-[#0f172a] dark:border-[#303038] dark:bg-[#222229] dark:text-white"
                  : "text-[#71717a] hover:text-[#0f172a] dark:hover:text-white"
              )}
            >
              <HIcon icon={CallIcon} size={13.5} />
              Video calls
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <form onSubmit={handleJoinCode} className="flex items-center gap-1.5">
            <Input
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
              placeholder="Enter a code or link"
              className="h-9 w-52 rounded-full bg-[#f9f9f8] px-3.5 text-[12.5px] dark:bg-[#17171c]"
            />
            <Button
              type="submit"
              variant="outline"
              size="sm"
              disabled={!joinCode.trim()}
              className="h-9 rounded-full px-4 text-[12.5px]"
            >
              Join
            </Button>
          </form>

          {can("meetings:create") && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  size="sm"
                  className="h-9 gap-1.5 rounded-full bg-[#0b6ef6] px-4 text-[12.5px] text-white hover:bg-[#095bd1]"
                >
                  <HIcon icon={PlusSignIcon} size={14} />
                  New
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60 border-[#e5e7eb] shadow-none dark:border-[#27272c]">
                <DropdownMenuItem
                  onClick={() =>
                    startInstantMutation.mutate({
                      title: "Meeting",
                      openLinkOnly: true,
                    })
                  }
                >
                  <HIcon icon={Link01Icon} size={14} />
                  Create a meeting for later
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() =>
                    startInstantMutation.mutate({ title: "Instant meeting" })
                  }
                >
                  <HIcon icon={Video01Icon} size={14} className="text-[#0b6ef6]" />
                  Start an instant meeting
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => navigate("/app/calendar?schedule=1")}
                >
                  <HIcon icon={Calendar03Icon} size={14} />
                  Schedule in Calendar
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      {mode === "calls" ? (
        /* ---------- VIDEO CALLS VIEW ---------- */
        <div className="space-y-4">
          <div className="rounded-[14px] border border-[#e5e7eb] bg-white p-5 dark:border-[#232327] dark:bg-[#141418]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eceef1] pb-3.5 dark:border-[#232327]">
              <div>
                <h2 className="text-[15px] font-semibold text-[#0f172a] dark:text-white">
                  Direct video calls
                </h2>
                <p className="mt-0.5 text-[12px] text-[#71717a] dark:text-[#a1a1aa]">
                  Start a live 1:1 video call with any teammate in one click.
                </p>
              </div>
              {can("meetings:create") && (
                <Button
                  size="sm"
                  onClick={() =>
                    startInstantMutation.mutate({
                      title: "Quick video call",
                      openLinkOnly: true,
                    })
                  }
                  variant="outline"
                  className="h-8 gap-1.5 rounded-full text-[12px]"
                >
                  <HIcon icon={Link01Icon} size={13} />
                  Create call link
                </Button>
              )}
            </div>

            {!isTeam || teammates.length === 0 ? (
              <div className="py-14 text-center">
                <p className="text-[13.5px] font-medium text-[#0f172a] dark:text-white">
                  {isTeam ? "No teammates yet" : "Video calls are best in a Team workspace"}
                </p>
                <p className="mt-1 text-[12px] text-[#8b8f98]">
                  You can still create a shareable meeting link anytime.
                </p>
              </div>
            ) : (
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {teammates.map((m) => {
                  const online = onlineUserIds.includes(m.userId);
                  return (
                    <div
                      key={m.userId}
                      className="flex items-center justify-between gap-3 rounded-[12px] border border-[#e5e7eb] bg-[#fafafa] px-3.5 py-3 dark:border-[#27272c] dark:bg-[#17171c]"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <UserAvatar user={m.user} size="sm" online={online} />
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-medium text-[#0f172a] dark:text-white">
                            {m.user.name}
                          </p>
                          <p className="truncate text-[11px] text-[#8b8f98]">
                            {online ? "Online" : m.user.email}
                          </p>
                        </div>
                      </div>
                      <ActionTooltip label={`Video call ${m.user.name}`} side="top">
                        <button
                          type="button"
                          disabled={startInstantMutation.isPending}
                          aria-label={`Video call ${m.user.name}`}
                          onClick={() =>
                            startInstantMutation.mutate({
                              title: `Call with ${m.user.name.split(" ")[0]}`,
                              participantIds: [m.userId],
                            })
                          }
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0b6ef6] text-white transition hover:bg-[#095bd1]"
                        >
                          <HIcon icon={Video01Icon} size={14} />
                        </button>
                      </ActionTooltip>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* ---------- MEETINGS VIEW (Week Strip + Safety Banner + List) ---------- */
        <div className="space-y-4">
          {/* Horizontal week date strip */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-[14px] border border-[#e5e7eb] bg-white px-5 py-3.5 dark:border-[#232327] dark:bg-[#141418]">
            <div className="flex items-center gap-2">
              <span className="text-[16px] font-semibold tracking-[-0.015em] text-[#0f172a] dark:text-white">
                {format(selectedDay, "EEE, MMM d")}
              </span>
              <HIcon icon={Calendar03Icon} size={15} className="text-[#8b8f98]" />
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2">
              <ActionTooltip label="Previous week" side="top">
                <button
                  type="button"
                  aria-label="Previous week"
                  onClick={() => setSelectedDay((d) => subWeeks(d, 1))}
                  className="flex h-7 w-7 items-center justify-center rounded-full text-[#71717a] hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:hover:bg-[#1f1f26]"
                >
                  <HIcon icon={ArrowLeft01Icon} size={14} />
                </button>
              </ActionTooltip>
              <div className="flex items-center gap-1 sm:gap-2">
                {weekDays.map((day) => {
                  const active = isSameDay(day, selectedDay);
                  const isToday = isSameDay(day, today);
                  const hasMeeting = meetings.some((m) =>
                    isSameDay(new Date(m.startTime), day)
                  );
                  return (
                    <button
                      key={day.toISOString()}
                      type="button"
                      onClick={() => {
                        setSelectedDay(day);
                        setFilter("day");
                      }}
                      className={cn(
                        "relative flex h-12 w-10 flex-col items-center justify-center rounded-full transition",
                        active
                          ? "bg-[#e8f4fe] text-[#0b6ef6] dark:bg-sky-950/60 dark:text-sky-300"
                          : isToday
                          ? "bg-[#f2f3f5] text-[#0f172a] dark:bg-[#1f1f26] dark:text-white"
                          : "text-[#52525b] hover:bg-[#f5f6f8] dark:text-[#a1a1aa] dark:hover:bg-[#1c1c22]"
                      )}
                    >
                      <span className="text-[9.5px] font-medium uppercase">
                        {format(day, "EEE")}
                      </span>
                      <span className="text-[13px] font-semibold tabular-nums leading-tight">
                        {format(day, "d")}
                      </span>
                      {hasMeeting && (
                        <span className="absolute bottom-1 h-1 w-1 rounded-full bg-[#0b6ef6]" />
                      )}
                    </button>
                  );
                })}
              </div>
              <ActionTooltip label="Next week" side="top">
                <button
                  type="button"
                  aria-label="Next week"
                  onClick={() => setSelectedDay((d) => addWeeks(d, 1))}
                  className="flex h-7 w-7 items-center justify-center rounded-full text-[#71717a] hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:hover:bg-[#1f1f26]"
                >
                  <HIcon icon={ArrowRight01Icon} size={14} />
                </button>
              </ActionTooltip>
            </div>
          </div>

          {/* Protection banner (light-mode & dark-mode native) */}
          <div className="flex items-center gap-3 rounded-[12px] border border-[#bfdbfe] bg-[#eff6ff] px-4 py-3 text-[#1e3a8a] dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-100">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0b6ef6]/10 text-[#0b6ef6] dark:bg-sky-400/15 dark:text-sky-300">
              <HIcon icon={Shield01Icon} size={16} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[12.5px] font-semibold">Your meetings are protected</p>
              <p className="text-[11.5px] opacity-80">
                Only authenticated members of this workspace can join by code or link.
              </p>
            </div>
          </div>

          {/* Filter pills */}
          <div className="flex items-center gap-1 border-b border-[#e6e7eb] dark:border-[#232327]">
            {(
              [
                { id: "day", label: format(selectedDay, "MMM d") },
                { id: "upcoming", label: "Upcoming" },
                { id: "past", label: "Past" },
                { id: "all", label: "All" },
              ] as const
            ).map((t) => {
              const active = filter === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setFilter(t.id)}
                  className={cn(
                    "relative px-3 py-2 text-[12.5px] font-medium transition-colors",
                    active
                      ? "text-[#0f172a] dark:text-white"
                      : "text-[#71717a] hover:text-[#0f172a] dark:text-[#8e8e96] dark:hover:text-white"
                  )}
                >
                  {t.label}
                  {active && (
                    <span className="absolute bottom-[-1px] left-0 right-0 h-[2px] rounded-full bg-[#0f172a] dark:bg-white" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Meeting cards / empty state */}
          {isLoading ? (
            <div className="space-y-3">
              {[0, 1].map((i) => (
                <div
                  key={i}
                  className="h-24 animate-pulse rounded-[14px] border border-[#eceef1] bg-[#fafafa] dark:border-[#232327] dark:bg-[#16161b]"
                />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-[14px] border border-dashed border-[#e5e7eb] bg-white px-6 py-20 text-center dark:border-[#27272c] dark:bg-[#141418]">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-[14px] border border-[#e5e7eb] bg-[#f9f9f8] text-[#71717a] dark:border-[#2a2a32] dark:bg-[#1a1a20]">
                <HIcon icon={Video01Icon} size={22} />
              </div>
              <h3 className="text-[16px] font-semibold text-[#0f172a] dark:text-white">
                {filter === "day"
                  ? `No meetings scheduled for ${format(selectedDay, "MMM d")}`
                  : `No ${filter === "all" ? "" : filter} meetings`}
              </h3>
              <p className="mt-1 text-[12.5px] text-[#8b8f98]">
                Schedule a meeting or start a quick video call anytime.
              </p>
              {can("meetings:create") && (
                <Button
                  size="sm"
                  onClick={() =>
                    startInstantMutation.mutate({ title: "Instant meeting" })
                  }
                  className="mt-4 h-9 gap-1.5 rounded-full bg-[#0b6ef6] px-5 text-[12.5px] text-white hover:bg-[#095bd1]"
                >
                  <HIcon icon={PlusSignIcon} size={14} />
                  New
                </Button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {filtered.map((m) => {
                const start = new Date(m.startTime);
                const end = new Date(m.endTime);
                const liveNow = !isPast(end) && isPast(start) && m.status !== "ENDED";
                const roomUrl = `${window.location.origin}/app/meetings?room=${encodeURIComponent(
                  m.roomCode
                )}`;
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
                          {m.organizer.id === user?.id && (
                            <span className="rounded-full bg-[#f2f3f5] px-2 py-0.5 text-[10px] font-medium text-[#52525b] dark:bg-[#232329] dark:text-[#d4d4d8]">
                              Host
                            </span>
                          )}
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
                        {(m.description || m.agenda) && (
                          <p className="mt-1.5 line-clamp-2 text-[12px] text-[#52525b] dark:text-[#a1a1aa]">
                            {m.description || m.agenda}
                          </p>
                        )}
                      </div>

                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button
                            type="button"
                            aria-label="Meeting options"
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#71717a] hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:hover:bg-[#1f1f26] dark:hover:text-white"
                          >
                            <HIcon icon={MoreHorizontalCircle01Icon} size={16} />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                          align="end"
                          className="w-48 border-[#e5e7eb] shadow-none dark:border-[#27272c]"
                        >
                          <DropdownMenuItem
                            onClick={() => {
                              navigator.clipboard.writeText(roomUrl);
                              toast.success("Meeting link copied");
                            }}
                          >
                            <HIcon icon={CopyLinkIcon} size={13} /> Copy meeting link
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => {
                              navigator.clipboard.writeText(m.roomCode);
                              toast.success("Room code copied");
                            }}
                          >
                            <HIcon icon={Link01Icon} size={13} /> Copy room code
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => void shareMeeting(m)}>
                            <HIcon icon={Share08Icon} size={13} /> Share
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            disabled={remindMutation.isPending}
                            onClick={() => remindMutation.mutate(m.id)}
                          >
                            <HIcon icon={Mail01Icon} size={13} /> Send email reminder
                          </DropdownMenuItem>
                          {(m.organizer.id === user?.id ||
                            activeWorkspace?.role === "OWNER" ||
                            activeWorkspace?.role === "ADMIN") && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onClick={() => {
                                  if (confirm(`Delete "${m.title}"?`)) {
                                    deleteMutation.mutate(m.id);
                                  }
                                }}
                                className="text-rose-600 focus:text-rose-600"
                              >
                                <HIcon icon={Delete01Icon} size={13} /> Delete
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#f1f3f5] pt-3 dark:border-[#1f1f25]">
                      <div className="flex items-center gap-2">
                        <div className="flex items-center -space-x-1.5">
                          {m.participants.slice(0, 5).map((p) => (
                            <UserAvatar
                              key={p.user.id}
                              user={p.user}
                              size="xs"
                              className="h-6 w-6 ring-2 ring-white dark:ring-[#141418]"
                            />
                          ))}
                        </div>
                        <span className="font-mono text-[10.5px] text-[#8b8f98]">
                          {m.roomCode}
                        </span>
                      </div>

                      <Button
                        size="sm"
                        onClick={() => setParams({ room: m.roomCode })}
                        className="h-8 gap-1.5 rounded-full bg-[#0b6ef6] px-3.5 text-[12px] text-white hover:bg-[#095bd1]"
                      >
                        <HIcon icon={Video01Icon} size={13} />
                        Join
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <MeetingLinkModal
        open={linkModalOpen}
        onOpenChange={(open) => {
          setLinkModalOpen(open);
          if (!open) setLinkPreviewMeeting(null);
        }}
        meeting={linkPreviewMeeting}
        members={members}
        isTeam={isTeam}
        onJoinMeeting={(code) => setParams({ room: code })}
      />
    </div>
    </TooltipProvider>
  );
}
