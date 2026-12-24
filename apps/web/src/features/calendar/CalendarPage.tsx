import { useState } from "react";
import { useNavigate, useOutletContext } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  startOfMonth,
  startOfWeek,
  subMonths,
} from "date-fns";
import { HiOutlineChevronLeft, HiOutlineChevronRight, HiOutlinePlus } from "react-icons/hi2";
import type { CalendarEventDTO } from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { OutletContextValue } from "@/components/layout/AppShell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export function CalendarPage() {
  const { activeWorkspace, can } = useAuth();
  const { openTask, openQuickTask } = useOutletContext<OutletContextValue>();
  const navigate = useNavigate();
  const wid = activeWorkspace?.workspaceId;

  const [month, setMonth] = useState(new Date());
  const [selectedDay, setSelectedDay] = useState<Date>(new Date());

  const { data: events = [] } = useQuery({
    queryKey: ["calendar", wid],
    queryFn: () => api.get<CalendarEventDTO[]>(`/workspaces/${wid}/calendar`),
    enabled: Boolean(wid),
  });

  const start = startOfWeek(startOfMonth(month));
  const end = endOfWeek(endOfMonth(month));
  const days = eachDayOfInterval({ start, end });

  const dayEvents = events.filter((e) => isSameDay(new Date(e.start), selectedDay));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Calendar</h1>
          <p className="text-sm text-muted-foreground">
            Unified schedule of task deadlines, project milestones, and team meetings.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" onClick={() => setMonth((m) => subMonths(m, 1))}>
            <HiOutlineChevronLeft className="h-4 w-4" />
          </Button>
          <span className="w-36 text-center text-sm font-bold">
            {format(month, "MMMM yyyy")}
          </span>
          <Button variant="outline" size="icon" onClick={() => setMonth((m) => addMonths(m, 1))}>
            <HiOutlineChevronRight className="h-4 w-4" />
          </Button>
          {can("tasks:create") && (
            <Button
              size="sm"
              onClick={() => openQuickTask({ dueDate: format(selectedDay, "yyyy-MM-dd") })}
            >
              <HiOutlinePlus className="h-4 w-4" />
              Add on Day
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="overflow-hidden p-4 lg:col-span-8">
          <div className="mb-2 grid grid-cols-7 text-center text-[11px] font-semibold uppercase text-muted-foreground">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
              <div key={d} className="py-1">{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {days.map((day) => {
              const items = events.filter((e) => isSameDay(new Date(e.start), day));
              const isSelected = isSameDay(day, selectedDay);
              const isToday = isSameDay(day, new Date());
              return (
                <button
                  key={day.toISOString()}
                  onClick={() => setSelectedDay(day)}
                  className={`flex min-h-[84px] flex-col items-start rounded-xl border p-2 text-left transition ${
                    isSelected
                      ? "border-primary bg-primary/5 ring-1 ring-primary"
                      : "hover:bg-muted/40"
                  } ${!isSameMonth(day, month) ? "opacity-40" : ""}`}
                >
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                      isToday ? "bg-primary text-primary-foreground" : ""
                    }`}
                  >
                    {format(day, "d")}
                  </span>
                  <div className="mt-1 w-full space-y-0.5">
                    {items.slice(0, 2).map((ev) => (
                      <div
                        key={ev.id}
                        className="truncate rounded px-1.5 py-0.5 text-[10px] font-medium text-white"
                        style={{ backgroundColor: ev.color }}
                      >
                        {ev.title}
                      </div>
                    ))}
                    {items.length > 2 && (
                      <span className="text-[10px] font-semibold text-muted-foreground">
                        +{items.length - 2} more
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </Card>

        <Card className="p-5 lg:col-span-4 space-y-3">
          <div>
            <p className="text-xs font-semibold uppercase text-muted-foreground">Selected Day</p>
            <h2 className="text-lg font-bold">{format(selectedDay, "EEEE, MMM d")}</h2>
          </div>
          <div className="space-y-2.5">
            {dayEvents.map((ev) => (
              <button
                key={ev.id}
                onClick={() => {
                  if (ev.kind === "TASK") openTask(ev.entityId);
                  else if (ev.kind === "MEETING") navigate("/app/meetings");
                  else navigate(`/app/projects?project=${ev.entityId}`);
                }}
                className="flex w-full items-start gap-3 rounded-xl border bg-canvas/50 p-3 text-left transition hover:border-primary/40"
              >
                <span
                  className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: ev.color }}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{ev.title}</p>
                  <div className="mt-1 flex items-center gap-2">
                    <Badge variant="outline">{ev.kind}</Badge>
                    {ev.meta && <span className="text-[11px] text-muted-foreground">{ev.meta}</span>}
                  </div>
                </div>
              </button>
            ))}
            {dayEvents.length === 0 && (
              <p className="py-8 text-center text-xs text-muted-foreground">
                No tasks, milestones, or meetings scheduled on this day.
              </p>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
