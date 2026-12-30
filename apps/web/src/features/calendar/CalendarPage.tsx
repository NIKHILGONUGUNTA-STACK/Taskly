import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useOutletContext, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addDays,
  addMonths,
  addWeeks,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  startOfMonth,
  startOfWeek,
  subDays,
  subMonths,
  subWeeks,
} from "date-fns";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  ArrowLeft01Icon,
  ArrowRight01Icon,
  CopyLinkIcon,
  Delete01Icon,
  Globe02Icon,
  Mail01Icon,
  PlusSignIcon,
  Video01Icon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import type {
  CalendarEventDTO,
  ProjectDTO,
  WorkspaceMemberDTO,
} from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/utils";
import type { OutletContextValue } from "@/components/layout/AppShell";
import { UserAvatar } from "@/components/shared";
import { CalendarCreatePopover } from "@/components/calendar/CalendarCreatePopover";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type CalView = "day" | "week" | "month";

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const HOUR_HEIGHT = 52;

const CALENDAR_PALETTE = [
  "#0b6ef6",
  "#10b981",
  "#f59e0b",
  "#8b5cf6",
  "#ef4444",
  "#06b6d4",
  "#ec4899",
  "#f97316",
  "#14b8a6",
  "#6366f1",
  "#84cc16",
  "#e11d48",
] as const;

interface PositionedEvent {
  ev: CalendarEventDTO;
  color: string;
  startMins: number;
  endMins: number;
  col: number;
  totalCols: number;
}

function getTimedRange(ev: CalendarEventDTO, useUtc: boolean): { startMins: number; endMins: number } {
  let startMins = 0;
  let durationMins = 45;
  if (ev.kind === "MEETING") {
    const p = getEventParts(ev.start, useUtc);
    startMins = p.hour * 60 + p.minute;
    if (ev.end) {
      const diff = (new Date(ev.end).getTime() - new Date(ev.start).getTime()) / 60000;
      durationMins = Math.max(30, Math.min(diff, 24 * 60 - startMins));
    } else {
      durationMins = 60;
    }
  } else if (ev.meta) {
    const [hh, mm] = ev.meta.split(":").map(Number);
    if (!Number.isNaN(hh)) {
      startMins = hh * 60 + (Number.isNaN(mm) ? 0 : mm);
      durationMins = 50;
    }
  }
  return { startMins, endMins: Math.min(24 * 60, startMins + durationMins) };
}

function layoutDayEvents(
  items: CalendarEventDTO[],
  colorMap: Map<string, string>,
  useUtc: boolean
): PositionedEvent[] {
  const sorted = items
    .map((ev) => ({ ev, ...getTimedRange(ev, useUtc) }))
    .sort((a, b) => a.startMins - b.startMins || b.endMins - a.endMins);

  const result: PositionedEvent[] = [];
  let cluster: { ev: CalendarEventDTO; startMins: number; endMins: number; col: number }[] = [];
  let clusterEnd = -1;
  let colEnds: number[] = [];

  const flush = () => {
    if (cluster.length === 0) return;
    const totalCols = Math.max(1, colEnds.length);
    for (const c of cluster) {
      result.push({
        ...c,
        color: colorMap.get(c.ev.id) ?? c.ev.color,
        totalCols,
      });
    }
    cluster = [];
    colEnds = [];
    clusterEnd = -1;
  };

  for (const item of sorted) {
    if (cluster.length > 0 && item.startMins >= clusterEnd) {
      flush();
    }
    let col = colEnds.findIndex((end) => end <= item.startMins);
    if (col === -1) {
      col = colEnds.length;
      colEnds.push(item.endMins);
    } else {
      colEnds[col] = item.endMins;
    }
    clusterEnd = Math.max(clusterEnd, item.endMins);
    cluster.push({ ...item, col });
  }
  flush();
  return result;
}

function buildSplitBackground(colors: string[], alphaHex: string): string | undefined {
  if (colors.length === 0) return undefined;
  if (colors.length === 1) return `${colors[0]}${alphaHex}`;
  const step = 100 / colors.length;
  const stops = colors.map(
    (c, i) =>
      `${c}${alphaHex} ${(i * step).toFixed(2)}%, ${c}${alphaHex} ${((i + 1) * step).toFixed(2)}%`
  );
  return `linear-gradient(90deg, ${stops.join(", ")})`;
}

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

function getLocalUtcOffsetLabel(): string {
  const offsetMin = -new Date().getTimezoneOffset();
  const sign = offsetMin >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMin);
  const hh = String(Math.floor(abs / 60)).padStart(2, "0");
  const mm = String(abs % 60).padStart(2, "0");
  return `UTC${sign}${hh}:${mm}`;
}

function formatHourLabel(hour: number): string {
  if (hour === 0) return "12 AM";
  if (hour < 12) return `${hour} AM`;
  if (hour === 12) return "12 PM";
  return `${hour - 12} PM`;
}

function getEventParts(iso: string, useUtc: boolean) {
  const d = new Date(iso);
  if (useUtc) {
    return {
      y: d.getUTCFullYear(),
      m: d.getUTCMonth(),
      day: d.getUTCDate(),
      hour: d.getUTCHours(),
      minute: d.getUTCMinutes(),
    };
  }
  return {
    y: d.getFullYear(),
    m: d.getMonth(),
    day: d.getDate(),
    hour: d.getHours(),
    minute: d.getMinutes(),
  };
}

function matchesDay(iso: string, dayDate: Date, useUtc: boolean): boolean {
  const p = getEventParts(iso, useUtc);
  return (
    p.y === dayDate.getFullYear() &&
    p.m === dayDate.getMonth() &&
    p.day === dayDate.getDate()
  );
}

function formatShortTime(iso: string, useUtc: boolean): string {
  const p = getEventParts(iso, useUtc);
  const h12 = p.hour % 12 || 12;
  const ampm = p.hour < 12 ? "AM" : "PM";
  return `${h12}:${String(p.minute).padStart(2, "0")} ${ampm}`;
}

export function CalendarPage() {
  const { activeWorkspace, onlineUserIds } = useAuth();
  const { darkMode } = useAuth();
  const { openTask } = useOutletContext<OutletContextValue>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const qc = useQueryClient();

  const wid = activeWorkspace?.workspaceId;
  const isTeam = activeWorkspace?.type === "TEAM";

  const [selectedDate, setSelectedDate] = useState(() => new Date());
  const [miniMonth, setMiniMonth] = useState(() => new Date());
  const [view, setView] = useState<CalView>("week");
  const [useUtc, setUseUtc] = useState(false);

  const [showMeetings, setShowMeetings] = useState(true);
  const [showTasks, setShowTasks] = useState(true);
  const [showMilestones, setShowMilestones] = useState(true);
  const [peopleQuery, setPeopleQuery] = useState("");
  const [selectedPeople, setSelectedPeople] = useState<string[]>([]);

  const [createOpen, setCreateOpen] = useState(false);
  const [createTab, setCreateTab] = useState<"event" | "task" | "schedule">("event");
  const [slotDate, setSlotDate] = useState(() => new Date());
  const [slotHour, setSlotHour] = useState(9);
  const [detailEvent, setDetailEvent] = useState<CalendarEventDTO | null>(null);

  useEffect(() => {
    if (searchParams.get("schedule") === "1") {
      const nowD = new Date();
      setSlotDate(nowD);
      setSlotHour(Math.min(22, nowD.getHours() + 1));
      setCreateTab("schedule");
      setCreateOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete("schedule");
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const gridScrollRef = useRef<HTMLDivElement | null>(null);
  const scrolledOnceRef = useRef(false);

  const tzLabel = useMemo(
    () => (useUtc ? "UTC" : getLocalUtcOffsetLabel()),
    [useUtc]
  );

  const { data: events = [] } = useQuery({
    queryKey: ["calendar", wid],
    queryFn: () => api.get<CalendarEventDTO[]>(`/workspaces/${wid}/calendar`),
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

  // Scroll 24h timeline cleanly to 7 AM on first mount
  useEffect(() => {
    if (view === "month" || scrolledOnceRef.current) return;
    if (gridScrollRef.current) {
      gridScrollRef.current.scrollTop = 7 * HOUR_HEIGHT;
      scrolledOnceRef.current = true;
    }
  }, [view]);

  const filteredEvents = useMemo(() => {
    return events.filter((ev) => {
      if (ev.kind === "MEETING" && !showMeetings) return false;
      if (ev.kind === "TASK" && !showTasks) return false;
      if (ev.kind === "MILESTONE" && !showMilestones) return false;
      if (isTeam && selectedPeople.length > 0) {
        if (ev.kind === "TASK") {
          return Boolean(ev.assigneeId && selectedPeople.includes(ev.assigneeId));
        }
        if (ev.kind === "MEETING") {
          return Boolean(
            (ev.organizerId && selectedPeople.includes(ev.organizerId)) ||
              ev.participantIds?.some((pid) => selectedPeople.includes(pid))
          );
        }
      }
      return true;
    });
  }, [events, showMeetings, showTasks, showMilestones, isTeam, selectedPeople]);

  // Assign a distinct color to every event so overlapping/sibling boxes never duplicate colors
  const eventColorMap = useMemo(() => {
    const map = new Map<string, string>();
    const used = new Set<string>();
    const sorted = [...filteredEvents].sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
    for (const ev of sorted) {
      const preferred = (ev.color || "").toLowerCase();
      if (preferred && !used.has(preferred)) {
        map.set(ev.id, ev.color);
        used.add(preferred);
        continue;
      }
      const nextFree = CALENDAR_PALETTE.find((c) => !used.has(c.toLowerCase()));
      if (nextFree) {
        map.set(ev.id, nextFree);
        used.add(nextFree.toLowerCase());
      } else {
        const fallback = CALENDAR_PALETTE[map.size % CALENDAR_PALETTE.length];
        map.set(ev.id, fallback);
      }
    }
    return map;
  }, [filteredEvents]);

  const getEvColor = (ev: CalendarEventDTO) => eventColorMap.get(ev.id) ?? ev.color;

  const deleteMeetingMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/workspaces/${wid}/meetings/${id}`),
    onSuccess: () => {
      toast.success("Event deleted");
      setDetailEvent(null);
      qc.invalidateQueries({ queryKey: ["calendar", wid] });
      qc.invalidateQueries({ queryKey: ["meetings", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const remindMutation = useMutation({
    mutationFn: (id: string) =>
      api.post<{ notified: number }>(`/workspaces/${wid}/meetings/${id}/remind`, {}),
    onSuccess: (res) => {
      toast.success(`Email reminder sent to ${res.notified} attendee(s)`);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const visibleDays = useMemo(() => {
    if (view === "day") return [selectedDate];
    if (view === "week") {
      const start = startOfWeek(selectedDate, { weekStartsOn: 0 });
      return eachDayOfInterval({ start, end: addDays(start, 6) });
    }
    const ms = startOfMonth(selectedDate);
    return eachDayOfInterval({
      start: startOfWeek(ms, { weekStartsOn: 0 }),
      end: endOfWeek(endOfMonth(selectedDate), { weekStartsOn: 0 }),
    });
  }, [selectedDate, view]);

  const miniDays = useMemo(() => {
    const ms = startOfMonth(miniMonth);
    return eachDayOfInterval({
      start: startOfWeek(ms, { weekStartsOn: 0 }),
      end: endOfWeek(endOfMonth(miniMonth), { weekStartsOn: 0 }),
    });
  }, [miniMonth]);

  const headerTitle = useMemo(() => {
    if (view === "day") return format(selectedDate, "EEEE, MMM d, yyyy");
    if (view === "month") return format(selectedDate, "MMMM yyyy");
    const first = visibleDays[0];
    const last = visibleDays[visibleDays.length - 1];
    if (first.getMonth() === last.getMonth()) {
      return `${format(first, "MMM d")} – ${format(last, "d, yyyy")}`;
    }
    return `${format(first, "MMM d")} – ${format(last, "MMM d, yyyy")}`;
  }, [selectedDate, view, visibleDays]);

  const stepPeriod = (dir: -1 | 1) => {
    const next =
      view === "day"
        ? dir === 1
          ? addDays(selectedDate, 1)
          : subDays(selectedDate, 1)
        : view === "week"
        ? dir === 1
          ? addWeeks(selectedDate, 1)
          : subWeeks(selectedDate, 1)
        : dir === 1
        ? addMonths(selectedDate, 1)
        : subMonths(selectedDate, 1);
    setSelectedDate(next);
    setMiniMonth(next);
  };

  const openSlot = (day: Date, hour: number) => {
    setSlotDate(day);
    setSlotHour(hour);
    setCreateTab("event");
    setCreateOpen(true);
  };

  const handleEventClick = (ev: CalendarEventDTO) => {
    if (ev.kind === "TASK") {
      openTask(ev.entityId);
    } else if (ev.kind === "MILESTONE") {
      navigate(`/app/tasks?project=${ev.entityId}`);
    } else {
      setDetailEvent(ev);
    }
  };

  const peopleList = useMemo(() => {
    const q = peopleQuery.trim().toLowerCase();
    return members.filter(
      (m) =>
        !q ||
        m.user.name.toLowerCase().includes(q) ||
        m.user.email.toLowerCase().includes(q)
    );
  }, [members, peopleQuery]);

  const now = new Date();
  const nowMinutes = useUtc
    ? now.getUTCHours() * 60 + now.getUTCMinutes()
    : now.getHours() * 60 + now.getMinutes();
  const nowTopPx = (nowMinutes / 60) * HOUR_HEIGHT;

  const isTimedTask = (ev: CalendarEventDTO) =>
    ev.kind === "TASK" && Boolean(ev.meta && /^\d{1,2}:\d{2}/.test(ev.meta));

  return (
    <div className="flex h-[calc(100vh-116px)] min-h-[600px] overflow-hidden rounded-[14px] border border-[#e5e7eb] bg-white dark:border-[#232327] dark:bg-[#111114]">
      {/* Left mini calendar rail */}
      <aside className="hidden w-[228px] shrink-0 flex-col gap-5 overflow-y-auto border-r border-[#e6e7eb] bg-[#f9f9f8] p-3.5 dark:border-[#232327] dark:bg-[#0d0d0f] lg:flex">
        <button
          type="button"
          onClick={() => openSlot(selectedDate, 9)}
          className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-full border border-[#e5e7eb] bg-white text-[13px] font-medium text-[#0f172a] transition hover:bg-[#f2f3f5] dark:border-[#2a2a30] dark:bg-[#17171c] dark:text-white dark:hover:bg-[#1f1f26]"
        >
          <HIcon icon={PlusSignIcon} size={15} />
          Create
        </button>

        {/* Mini Month Calendar */}
        <div className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <span className="text-[12.5px] font-semibold text-[#0f172a] dark:text-white">
              {format(miniMonth, "MMMM yyyy")}
            </span>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                aria-label="Previous month"
                onClick={() => setMiniMonth((m) => subMonths(m, 1))}
                className="flex h-6 w-6 items-center justify-center rounded-md text-[#71717a] hover:bg-[#eae9e7] hover:text-[#0f172a] dark:hover:bg-[#1f1f26]"
              >
                <HIcon icon={ArrowLeft01Icon} size={13} />
              </button>
              <button
                type="button"
                aria-label="Next month"
                onClick={() => setMiniMonth((m) => addMonths(m, 1))}
                className="flex h-6 w-6 items-center justify-center rounded-md text-[#71717a] hover:bg-[#eae9e7] hover:text-[#0f172a] dark:hover:bg-[#1f1f26]"
              >
                <HIcon icon={ArrowRight01Icon} size={13} />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 text-center text-[10px] font-medium text-[#8b8f98]">
            {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
              <div key={i} className="py-1">
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-y-0.5 text-center">
            {miniDays.map((d) => {
              const isSelected = isSameDay(d, selectedDate);
              const isToday = isSameDay(d, now);
              const inMonth = isSameMonth(d, miniMonth);
              const hasEvent = filteredEvents.some((ev) => matchesDay(ev.start, d, useUtc));
              return (
                <button
                  key={d.toISOString()}
                  type="button"
                  onClick={() => {
                    setSelectedDate(d);
                    if (!isSameMonth(d, miniMonth)) setMiniMonth(d);
                  }}
                  className={cn(
                    "relative mx-auto flex h-7 w-7 flex-col items-center justify-center rounded-full text-[11px] tabular-nums transition",
                    isSelected
                      ? "bg-[#0b6ef6] font-semibold text-white"
                      : isToday
                      ? "bg-[#111113] font-semibold text-white dark:bg-white dark:text-[#0a0a0a]"
                      : inMonth
                      ? "text-[#27272a] hover:bg-[#eae9e7] dark:text-[#d4d4d8] dark:hover:bg-[#1f1f26]"
                      : "text-[#a1a1aa] hover:bg-[#eae9e7] dark:text-[#52525b]"
                  )}
                >
                  {format(d, "d")}
                  {hasEvent && !isSelected && !isToday && (
                    <span className="absolute bottom-0.5 h-1 w-1 rounded-full bg-[#0b6ef6]" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Team People Filter */}
        {isTeam && members.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-medium text-[#8b8f98]">People</span>
              {selectedPeople.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedPeople([])}
                  className="text-[10.5px] font-medium text-[#0b6ef6] hover:underline"
                >
                  Clear
                </button>
              )}
            </div>
            <input
              value={peopleQuery}
              onChange={(e) => setPeopleQuery(e.target.value)}
              placeholder="Search for people"
              className="h-8 w-full rounded-[8px] border border-[#e5e7eb] bg-white px-2.5 text-[12px] outline-none placeholder:text-[#9ca3af] focus:border-[#a1a1aa] dark:border-[#27272c] dark:bg-[#16161b] dark:text-white"
            />
            <div className="max-h-40 space-y-0.5 overflow-y-auto">
              {peopleList.map((m) => {
                const active = selectedPeople.includes(m.userId);
                return (
                  <button
                    key={m.userId}
                    type="button"
                    onClick={() =>
                      setSelectedPeople((prev) =>
                        prev.includes(m.userId)
                          ? prev.filter((id) => id !== m.userId)
                          : [...prev, m.userId]
                      )
                    }
                    className={cn(
                      "flex h-7 w-full items-center gap-2 rounded-[7px] px-1.5 text-left text-[12px] transition",
                      active
                        ? "bg-[#eae9e7] font-medium text-[#0f172a] dark:bg-[#1d1d21] dark:text-white"
                        : "text-[#52525b] hover:bg-[#efeeec] dark:text-[#a1a1aa] dark:hover:bg-[#17171a]"
                    )}
                  >
                    <UserAvatar
                      user={m.user}
                      size="xs"
                      online={onlineUserIds.includes(m.userId)}
                      className="h-4 w-4"
                    />
                    <span className="truncate">{m.user.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Calendar Layers */}
        <div className="space-y-1.5">
          <p className="px-1 text-[11px] font-medium text-[#8b8f98]">Calendars</p>
          {(
            [
              {
                label: "Events & Meetings",
                checked: showMeetings,
                color: "#0b6ef6",
                toggle: () => setShowMeetings((v) => !v),
              },
              {
                label: "Tasks",
                checked: showTasks,
                color: "#10b981",
                toggle: () => setShowTasks((v) => !v),
              },
              {
                label: "Milestones",
                checked: showMilestones,
                color: "#f59e0b",
                toggle: () => setShowMilestones((v) => !v),
              },
            ] as const
          ).map((layer) => (
            <label
              key={layer.label}
              className="flex cursor-pointer items-center gap-2 rounded-[7px] px-1.5 py-1 text-[12px] text-[#374151] hover:bg-[#efeeec] dark:text-[#d4d4d8] dark:hover:bg-[#17171a]"
            >
              <input
                type="checkbox"
                checked={layer.checked}
                onChange={layer.toggle}
                className="h-3.5 w-3.5 rounded accent-[#0b6ef6]"
                style={{ accentColor: layer.color }}
              />
              <span>{layer.label}</span>
            </label>
          ))}
        </div>
      </aside>

      {/* Main calendar pane */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e6e7eb] px-4 py-2.5 dark:border-[#232327]">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => openSlot(selectedDate, 9)}
              className="inline-flex h-8 items-center gap-1 rounded-full bg-[#0b6ef6] px-3 text-[12px] font-medium text-white lg:hidden"
            >
              <HIcon icon={PlusSignIcon} size={13} />
              Create
            </button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 rounded-full px-3 text-[12px]"
              onClick={() => {
                const today = new Date();
                setSelectedDate(today);
                setMiniMonth(today);
              }}
            >
              Today
            </Button>
            <div className="flex items-center">
              <button
                type="button"
                aria-label="Previous period"
                onClick={() => stepPeriod(-1)}
                className="flex h-8 w-8 items-center justify-center rounded-full text-[#52525b] hover:bg-[#f2f3f5] dark:hover:bg-[#1c1c22]"
              >
                <HIcon icon={ArrowLeft01Icon} size={15} />
              </button>
              <button
                type="button"
                aria-label="Next period"
                onClick={() => stepPeriod(1)}
                className="flex h-8 w-8 items-center justify-center rounded-full text-[#52525b] hover:bg-[#f2f3f5] dark:hover:bg-[#1c1c22]"
              >
                <HIcon icon={ArrowRight01Icon} size={15} />
              </button>
            </div>
            <h1 className="text-[15.5px] font-semibold tracking-[-0.015em] text-[#0f172a] dark:text-white">
              {headerTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setUseUtc((u) => !u)}
              title="Toggle Local vs UTC time"
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#e5e7eb] bg-white px-2.5 text-[11.5px] font-medium text-[#374151] transition hover:bg-[#f5f6f8] dark:border-[#27272c] dark:bg-[#17171c] dark:text-[#d4d4d8]"
            >
              <HIcon icon={Globe02Icon} size={13} className="text-[#71717a]" />
              {tzLabel}
            </button>
            <div className="inline-flex items-center rounded-full border border-[#e5e7eb] bg-[#f9f9f8] p-0.5 dark:border-[#27272c] dark:bg-[#16161b]">
              {(["day", "week", "month"] as CalView[]).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setView(v)}
                  className={cn(
                    "rounded-full px-3 py-1 text-[12px] font-medium capitalize transition",
                    view === v
                      ? "border border-[#e5e7eb] bg-white text-[#0f172a] dark:border-[#303038] dark:bg-[#1f1f26] dark:text-white"
                      : "text-[#71717a] hover:text-[#0f172a] dark:hover:text-white"
                  )}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* MONTH VIEW */}
        {view === "month" ? (
          <div className="flex flex-1 flex-col overflow-hidden">
            <div className="grid grid-cols-7 border-b border-[#e6e7eb] bg-[#fafafa] text-center text-[11px] font-medium text-[#71717a] dark:border-[#232327] dark:bg-[#141418]">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                <div key={d} className="py-2">
                  {d}
                </div>
              ))}
            </div>
            <div className="grid flex-1 grid-cols-7 auto-rows-fr overflow-y-auto">
              {visibleDays.map((day) => {
                const dayEvents = filteredEvents.filter((ev) =>
                  matchesDay(ev.start, day, useUtc)
                );
                const isToday = isSameDay(day, now);
                const inMonth = isSameMonth(day, selectedDate);
                const dayColors = Array.from(
                  new Set(dayEvents.map((ev) => getEvColor(ev)))
                );
                const monthBarBg = buildSplitBackground(dayColors, "");
                const dayTintBg = buildSplitBackground(
                  dayColors,
                  darkMode ? "22" : "14"
                );
                return (
                  <div
                    key={day.toISOString()}
                    onClick={() => openSlot(day, 9)}
                    style={dayTintBg ? { background: dayTintBg } : undefined}
                    className={cn(
                      "relative min-h-[104px] cursor-pointer border-b border-r border-[#eceef1] p-1.5 transition hover:brightness-[0.98] dark:border-[#1f1f25]",
                      !inMonth && "opacity-45"
                    )}
                  >
                    {monthBarBg && (
                      <div
                        className="absolute left-0 right-0 top-0 h-[3px]"
                        style={{ background: monthBarBg }}
                      />
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedDate(day);
                        setView("day");
                      }}
                      className={cn(
                        "flex h-6 w-6 items-center justify-center rounded-full text-[11.5px] font-medium tabular-nums",
                        isToday
                          ? "bg-[#0b6ef6] text-white"
                          : "text-[#374151] hover:bg-[#eae9e7] dark:text-[#d4d4d8]"
                      )}
                    >
                      {format(day, "d")}
                    </button>
                    <div className="mt-1 space-y-1">
                      {dayEvents.slice(0, 3).map((ev) => (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleEventClick(ev);
                          }}
                          style={{ backgroundColor: getEvColor(ev) }}
                          className="block w-full truncate rounded-[5px] px-1.5 py-0.5 text-left text-[10.5px] font-medium text-white"
                        >
                          {ev.kind === "MEETING" ? `${formatShortTime(ev.start, useUtc)} ` : ""}
                          {ev.title}
                        </button>
                      ))}
                      {dayEvents.length > 3 && (
                        <p className="px-1 text-[10px] font-medium text-[#71717a]">
                          +{dayEvents.length - 3} more
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          /* DAY / WEEK 24-HOUR TIMELINE */
          <div className="flex flex-1 flex-col overflow-hidden">
            {/* Day header row */}
            <div className="shrink-0 border-b border-[#e6e7eb] dark:border-[#232327]">
              <div
                className="grid"
                style={{
                  gridTemplateColumns: `64px repeat(${visibleDays.length}, minmax(0, 1fr))`,
                }}
              >
                <div className="flex items-end justify-center border-r border-[#eceef1] pb-1.5 text-[10px] font-medium text-[#8b8f98] dark:border-[#232327]">
                  {tzLabel.replace(":00", "")}
                </div>
                {visibleDays.map((day) => {
                  const isToday = isSameDay(day, now);
                  return (
                    <div
                      key={day.toISOString()}
                      className="flex flex-col items-center border-r border-[#eceef1] py-2 last:border-r-0 dark:border-[#232327]"
                    >
                      <span
                        className={cn(
                          "text-[10.5px] font-medium uppercase tracking-wide",
                          isToday ? "text-[#0b6ef6]" : "text-[#8b8f98]"
                        )}
                      >
                        {format(day, "EEE")}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDate(day);
                          setMiniMonth(day);
                        }}
                        className={cn(
                          "mt-0.5 flex h-8 w-8 items-center justify-center rounded-full text-[15px] font-semibold tabular-nums transition",
                          isToday
                            ? "bg-[#0b6ef6] text-white"
                            : "text-[#0f172a] hover:bg-[#f2f3f5] dark:text-white dark:hover:bg-[#1f1f26]"
                        )}
                      >
                        {format(day, "d")}
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* All-day row (untimed tasks & milestones) */}
              <div
                className="grid border-t border-[#eceef1] bg-[#fafafa]/70 dark:border-[#1f1f25] dark:bg-[#141418]/70"
                style={{
                  gridTemplateColumns: `64px repeat(${visibleDays.length}, minmax(0, 1fr))`,
                }}
              >
                <div className="flex items-center justify-center border-r border-[#eceef1] px-1 py-1 text-[9.5px] text-[#8b8f98] dark:border-[#232327]">
                  All day
                </div>
                {visibleDays.map((day) => {
                  const allDay = filteredEvents.filter(
                    (ev) =>
                      ev.kind !== "MEETING" &&
                      !isTimedTask(ev) &&
                      matchesDay(ev.start, day, useUtc)
                  );
                  return (
                    <div
                      key={day.toISOString()}
                      onClick={() => openSlot(day, 9)}
                      className="min-h-[28px] cursor-pointer space-y-0.5 border-r border-[#eceef1] p-1 last:border-r-0 dark:border-[#232327]"
                    >
                      {allDay.slice(0, 3).map((ev) => (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleEventClick(ev);
                          }}
                          style={{ backgroundColor: getEvColor(ev) }}
                          className="block w-full truncate rounded-[4px] px-1.5 py-0.5 text-left text-[10px] font-medium text-white"
                        >
                          {ev.title}
                        </button>
                      ))}
                      {allDay.length > 3 && (
                        <span className="px-1 text-[9.5px] text-[#8b8f98]">
                          +{allDay.length - 3} more
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Scrollable 24-hour body */}
            <div ref={gridScrollRef} className="flex-1 overflow-y-auto">
              <div
                className="relative grid"
                style={{
                  gridTemplateColumns: `64px repeat(${visibleDays.length}, minmax(0, 1fr))`,
                  height: `${24 * HOUR_HEIGHT}px`,
                }}
              >
                {/* Left 24h ruler column */}
                <div className="relative border-r border-[#eceef1] dark:border-[#232327]">
                  {HOURS.map((h) => (
                    <div
                      key={h}
                      className="relative flex items-start justify-end pr-2 text-[10px] tabular-nums text-[#8b8f98]"
                      style={{ height: `${HOUR_HEIGHT}px` }}
                    >
                      {h > 0 && (
                        <span className="-translate-y-1.5">{formatHourLabel(h)}</span>
                      )}
                    </div>
                  ))}
                </div>

                {/* Day columns with clickable colored/split hour boxes + side-by-side events */}
                {visibleDays.map((day) => {
                  const isToday = isSameDay(day, now);
                  const timedEvents = filteredEvents.filter(
                    (ev) =>
                      (ev.kind === "MEETING" || isTimedTask(ev)) &&
                      matchesDay(ev.start, day, useUtc)
                  );
                  const positioned = layoutDayEvents(timedEvents, eventColorMap, useUtc);
                  return (
                    <div
                      key={day.toISOString()}
                      className="relative border-r border-[#eceef1] last:border-r-0 dark:border-[#232327]"
                    >
                      {/* Hour boxes — tinted with event color, or divided into distinct colors when 2+ overlap */}
                      {HOURS.map((h) => {
                        const hStart = h * 60;
                        const hEnd = (h + 1) * 60;
                        const coveringColors = Array.from(
                          new Set(
                            positioned
                              .filter((p) => p.startMins < hEnd && p.endMins > hStart)
                              .map((p) => p.color)
                          )
                        );
                        const boxBg = buildSplitBackground(
                          coveringColors,
                          darkMode ? "30" : "1f"
                        );
                        return (
                          <div
                            key={h}
                            onClick={() => openSlot(day, h)}
                            style={{
                              height: `${HOUR_HEIGHT}px`,
                              ...(boxBg ? { background: boxBg } : {}),
                            }}
                            className="cursor-pointer border-b border-[#f0f1f4] transition-colors hover:brightness-[0.97] dark:border-[#1c1c22]"
                          />
                        );
                      })}

                      {/* Current time indicator */}
                      {isToday && (
                        <div
                          className="pointer-events-none absolute left-0 right-0 z-20 flex items-center"
                          style={{ top: `${nowTopPx}px` }}
                        >
                          <span className="-ml-1 h-2 w-2 rounded-full bg-rose-500" />
                          <div className="h-[1.5px] flex-1 bg-rose-500" />
                        </div>
                      )}

                      {/* Side-by-side positioned timed chips (no overlap, unique colors) */}
                      {positioned.map(({ ev, color, startMins, endMins, col, totalCols }) => {
                        const top = (startMins / 60) * HOUR_HEIGHT + 1;
                        const height = Math.max(((endMins - startMins) / 60) * HOUR_HEIGHT - 3, 24);
                        const leftPct = (col / totalCols) * 100;
                        const widthPct = 100 / totalCols;

                        return (
                          <button
                            key={ev.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleEventClick(ev);
                            }}
                            style={{
                              top: `${top}px`,
                              height: `${height}px`,
                              left: `calc(${leftPct}% + 2px)`,
                              width: `calc(${widthPct}% - 4px)`,
                              backgroundColor: color,
                            }}
                            className="absolute z-10 flex flex-col overflow-hidden rounded-[6px] px-2 py-1 text-left text-white ring-1 ring-white/40 transition hover:brightness-95 dark:ring-black/30"
                          >
                            <span className="truncate text-[11px] font-semibold leading-tight">
                              {ev.title}
                            </span>
                            {height >= 36 && (
                              <span className="truncate text-[10px] opacity-90">
                                {ev.kind === "MEETING"
                                  ? `${formatShortTime(ev.start, useUtc)}${
                                      ev.end ? ` – ${formatShortTime(ev.end, useUtc)}` : ""
                                    }`
                                  : ev.meta}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Create Event / Task / Schedule Popover */}
      <CalendarCreatePopover
        open={createOpen}
        onOpenChange={setCreateOpen}
        initialDate={slotDate}
        initialHour={slotHour}
        initialTab={createTab}
        useUtc={useUtc}
        projects={activeProjects}
        members={members}
        isTeam={isTeam}
        tzLabel={tzLabel}
      />

      {/* Meeting / Event Detail Dialog */}
      <Dialog
        open={Boolean(detailEvent)}
        onOpenChange={(open) => {
          if (!open) setDetailEvent(null);
        }}
      >
        <DialogContent className="max-w-md border-[#e5e7eb] shadow-none dark:border-[#27272c]">
          {detailEvent && (
            <>
              <DialogHeader>
                <div className="flex items-center gap-2">
                  <span
                    className="h-3 w-3 shrink-0 rounded-[4px]"
                    style={{ backgroundColor: getEvColor(detailEvent) }}
                  />
                  <DialogTitle className="truncate">{detailEvent.title}</DialogTitle>
                </div>
                <DialogDescription className="tabular-nums">
                  {format(new Date(detailEvent.start), "EEEE, MMM d, yyyy")} ·{" "}
                  {formatShortTime(detailEvent.start, useUtc)}
                  {detailEvent.end ? ` – ${formatShortTime(detailEvent.end, useUtc)}` : ""}{" "}
                  ({tzLabel})
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-3 py-1">
                {detailEvent.description && (
                  <p className="whitespace-pre-line rounded-[9px] bg-[#fafafa] px-3 py-2 text-[12.5px] text-[#374151] dark:bg-[#16161b] dark:text-[#d4d4d8]">
                    {detailEvent.description}
                  </p>
                )}

                {detailEvent.participantIds && detailEvent.participantIds.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-medium text-[#8b8f98]">
                      Attendees ({detailEvent.participantIds.length})
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {detailEvent.participantIds.map((uid) => {
                        const m = members.find((x) => x.userId === uid);
                        if (!m) return null;
                        return (
                          <span
                            key={uid}
                            className="inline-flex items-center gap-1.5 rounded-full border border-[#e5e7eb] py-0.5 pl-1 pr-2.5 text-[11.5px] dark:border-[#2a2a32]"
                          >
                            <UserAvatar user={m.user} size="xs" className="h-4 w-4" />
                            {m.user.name}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  {detailEvent.roomCode && (
                    <Button
                      size="sm"
                      onClick={() => {
                        setDetailEvent(null);
                        navigate(
                          `/app/meetings?room=${encodeURIComponent(detailEvent.roomCode!)}`
                        );
                      }}
                      className="gap-1.5 bg-[#0b6ef6] text-white hover:bg-[#095bd1]"
                    >
                      <HIcon icon={Video01Icon} size={14} />
                      Join Video Call
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={remindMutation.isPending}
                    onClick={() => remindMutation.mutate(detailEvent.entityId)}
                    className="gap-1.5"
                  >
                    <HIcon icon={Mail01Icon} size={14} />
                    {remindMutation.isPending ? "Sending..." : "Email reminder"}
                  </Button>
                  {detailEvent.roomCode && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        navigator.clipboard.writeText(
                          `${window.location.origin}/app/meetings?room=${encodeURIComponent(
                            detailEvent.roomCode!
                          )}`
                        );
                        toast.success("Meeting link copied");
                      }}
                      className="gap-1.5"
                    >
                      <HIcon icon={CopyLinkIcon} size={14} />
                      Copy link
                    </Button>
                  )}
                </div>
              </div>

              <DialogFooter className="justify-between sm:justify-between">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (confirm(`Delete "${detailEvent.title}"?`)) {
                      deleteMeetingMutation.mutate(detailEvent.entityId);
                    }
                  }}
                  className="gap-1.5 text-rose-600 hover:text-rose-600"
                >
                  <HIcon icon={Delete01Icon} size={14} />
                  Delete
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setDetailEvent(null)}
                >
                  Close
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
