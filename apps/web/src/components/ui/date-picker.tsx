import { useMemo, useState } from "react";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import {
  addDays,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isBefore,
  isSameDay,
  isSameMonth,
  startOfDay,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  ArrowDown01Icon,
  ArrowLeft01Icon,
  ArrowRight01Icon,
  Calendar01Icon,
} from "@hugeicons/core-free-icons";
import { cn } from "@/lib/utils";

type PickerView = "months" | "days" | "years";

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

function HIcon({
  icon,
  size = 14,
  className,
}: {
  icon: IconSvgElement;
  size?: number;
  className?: string;
}) {
  return <HugeiconsIcon icon={icon} size={size} strokeWidth={1.7} className={className} />;
}

function parseLocalDate(iso?: string): Date | null {
  if (!iso) return null;
  const parts = iso.slice(0, 10).split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return Number.isNaN(d.getTime()) ? null : d;
}

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function DatePicker({
  value,
  onChange,
  placeholder = "Select date",
  disablePast = true,
  className,
}: {
  value: string;
  onChange: (isoDate: string) => void;
  placeholder?: string;
  disablePast?: boolean;
  className?: string;
}) {
  const today = useMemo(() => startOfDay(new Date()), []);
  const currentYear = today.getFullYear();
  const currentMonth = today.getMonth();
  const selected = useMemo(() => parseLocalDate(value), [value]);

  const [open, setOpen] = useState(false);
  const [view, setView] = useState<PickerView>("months");
  const [viewYear, setViewYear] = useState(() => {
    const yr = (selected ?? today).getFullYear();
    return disablePast && yr < currentYear ? currentYear : yr;
  });
  const [viewMonth, setViewMonth] = useState(() => {
    const base = selected ?? today;
    if (disablePast && (base.getFullYear() < currentYear || (base.getFullYear() === currentYear && base.getMonth() < currentMonth))) {
      return currentMonth;
    }
    return base.getMonth();
  });

  const yearBlockStart = disablePast
    ? Math.max(currentYear, currentYear + Math.floor((viewYear - currentYear) / 12) * 12)
    : Math.floor(viewYear / 12) * 12;
  const years = useMemo(
    () => Array.from({ length: 12 }, (_, i) => yearBlockStart + i),
    [yearBlockStart]
  );

  const calendarDays = useMemo(() => {
    const first = startOfMonth(new Date(viewYear, viewMonth, 1));
    return eachDayOfInterval({
      start: startOfWeek(first),
      end: endOfWeek(endOfMonth(first)),
    });
  }, [viewYear, viewMonth]);

  const canGoPrev = !disablePast
    ? true
    : view === "months"
    ? viewYear > currentYear
    : view === "years"
    ? yearBlockStart > currentYear
    : viewYear > currentYear || (viewYear === currentYear && viewMonth > currentMonth);

  const handleOpenChange = (next: boolean) => {
    if (next) {
      const base =
        disablePast && selected && isBefore(selected, today) ? today : selected ?? today;
      setViewYear(base.getFullYear());
      setViewMonth(base.getMonth());
      setView("months");
    }
    setOpen(next);
  };

  const selectDate = (d: Date) => {
    if (disablePast && isBefore(startOfDay(d), today)) return;
    onChange(toIsoDate(d));
    setOpen(false);
  };

  const handlePrev = () => {
    if (!canGoPrev) return;
    if (view === "months") {
      setViewYear((y) => Math.max(disablePast ? currentYear : -Infinity, y - 1));
    } else if (view === "years") {
      setViewYear((y) => Math.max(disablePast ? currentYear : -Infinity, y - 12));
    } else {
      if (viewMonth === 0) {
        setViewMonth(11);
        setViewYear((y) => y - 1);
      } else {
        setViewMonth((m) => m - 1);
      }
    }
  };

  const handleNext = () => {
    if (view === "months") {
      setViewYear((y) => y + 1);
    } else if (view === "years") {
      setViewYear((y) => y + 12);
    } else {
      if (viewMonth === 11) {
        setViewMonth(0);
        setViewYear((y) => y + 1);
      } else {
        setViewMonth((m) => m + 1);
      }
    }
  };

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={handleOpenChange} modal>
      <PopoverPrimitive.Trigger asChild>
        <button
          type="button"
          className={cn(
            "flex h-8 w-full items-center justify-between gap-2 rounded-[9px] border border-[#e2e5ea] bg-white px-2.5 text-left text-[12px] outline-none transition hover:border-[#cbd2dc] focus:border-[#a1a1aa] focus:ring-1 focus:ring-[#a1a1aa]/30 dark:border-[#27272c] dark:bg-[#17171b] dark:hover:border-[#3f3f46] dark:focus:border-[#52525b]",
            selected
              ? "text-[#0f172a] dark:text-white"
              : "text-[#a3aab5] dark:text-[#71717a]",
            className
          )}
        >
          <span className="truncate tabular-nums">
            {selected ? format(selected, "dd/MM/yyyy") : placeholder}
          </span>
          <HIcon icon={Calendar01Icon} size={13} className="shrink-0 text-[#8b8f98]" />
        </button>
      </PopoverPrimitive.Trigger>

      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="start"
          sideOffset={6}
          className="z-[80] w-[264px] overflow-hidden rounded-[14px] border border-[#e5e7eb] bg-white p-3 text-[#0f172a] shadow-none outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 dark:border-[#27272c] dark:bg-[#111114] dark:text-white"
        >
          {/* Top Navigation Bar — Year on top, switches smoothly between Months / Days / Years */}
          <div className="mb-2.5 flex items-center justify-between gap-1">
            <button
              type="button"
              onClick={handlePrev}
              disabled={!canGoPrev}
              aria-label="Previous"
              className="flex h-7 w-7 items-center justify-center rounded-[8px] border border-transparent text-[#52525b] transition hover:border-[#e5e7eb] hover:bg-[#f2f3f5] hover:text-[#0f172a] disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:border-transparent disabled:hover:bg-transparent dark:text-[#a1a1aa] dark:hover:border-[#2a2a30] dark:hover:bg-[#1c1c22] dark:hover:text-white"
            >
              <HIcon icon={ArrowLeft01Icon} size={14} />
            </button>

            {view === "months" && (
              <button
                type="button"
                onClick={() => setView("years")}
                className="inline-flex h-7 items-center gap-1 rounded-[8px] px-2.5 text-[13.5px] font-semibold tracking-[-0.01em] tabular-nums text-[#0f172a] transition hover:bg-[#f2f3f5] dark:text-white dark:hover:bg-[#1c1c22]"
              >
                {viewYear}
                <HIcon icon={ArrowDown01Icon} size={12} className="text-[#8b8f98]" />
              </button>
            )}

            {view === "years" && (
              <button
                type="button"
                onClick={() => setView("months")}
                className="inline-flex h-7 items-center gap-1 rounded-[8px] px-2.5 text-[13px] font-semibold tabular-nums text-[#0f172a] transition hover:bg-[#f2f3f5] dark:text-white dark:hover:bg-[#1c1c22]"
              >
                {yearBlockStart} – {yearBlockStart + 11}
              </button>
            )}

            {view === "days" && (
              <button
                type="button"
                onClick={() => setView("months")}
                title="Choose month"
                className="inline-flex h-7 items-center gap-1 rounded-[8px] px-2.5 text-[13px] font-semibold tracking-[-0.01em] text-[#0f172a] transition hover:bg-[#f2f3f5] dark:text-white dark:hover:bg-[#1c1c22]"
              >
                <span>{MONTHS[viewMonth]}</span>
                <span className="tabular-nums text-[#71717a] dark:text-[#a1a1aa]">
                  {viewYear}
                </span>
                <HIcon icon={ArrowDown01Icon} size={12} className="text-[#8b8f98]" />
              </button>
            )}

            <button
              type="button"
              onClick={handleNext}
              aria-label="Next"
              className="flex h-7 w-7 items-center justify-center rounded-[8px] border border-transparent text-[#52525b] transition hover:border-[#e5e7eb] hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:border-[#2a2a30] dark:hover:bg-[#1c1c22] dark:hover:text-white"
            >
              <HIcon icon={ArrowRight01Icon} size={14} />
            </button>
          </div>

          {/* 4 rows x 3 cols Month Grid */}
          {view === "months" && (
            <div className="grid grid-cols-3 gap-1.5">
              {MONTHS.map((label, idx) => {
                const isPastMonth =
                  disablePast &&
                  (viewYear < currentYear ||
                    (viewYear === currentYear && idx < currentMonth));
                const isSelectedMonth =
                  selected &&
                  selected.getFullYear() === viewYear &&
                  selected.getMonth() === idx;
                const isCurrentMonth =
                  currentYear === viewYear && currentMonth === idx;

                return (
                  <button
                    key={label}
                    type="button"
                    disabled={isPastMonth}
                    onClick={() => {
                      if (isPastMonth) return;
                      setViewMonth(idx);
                      setView("days");
                    }}
                    className={cn(
                      "flex h-10 items-center justify-center rounded-[9px] border text-[12.5px] font-medium transition-colors",
                      isPastMonth
                        ? "cursor-not-allowed border-transparent bg-transparent text-[#c9cdd4] dark:text-[#3a3a43]"
                        : isSelectedMonth
                        ? "border-[#111113] bg-[#111113] text-white dark:border-white dark:bg-white dark:text-[#0a0a0a]"
                        : isCurrentMonth
                        ? "border-[#d4d4d8] bg-[#f9f9f8] text-[#0f172a] hover:bg-[#efeeec] dark:border-[#3f3f46] dark:bg-[#18181d] dark:text-white dark:hover:bg-[#222228]"
                        : "border-transparent bg-transparent text-[#374151] hover:border-[#eceef1] hover:bg-[#f2f3f5] dark:text-[#d4d4d8] dark:hover:border-[#26262c] dark:hover:bg-[#1c1c22]"
                    )}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          )}

          {/* 4 rows x 3 cols Year Grid */}
          {view === "years" && (
            <div className="grid grid-cols-3 gap-1.5">
              {years.map((yr) => {
                const isPastYear = disablePast && yr < currentYear;
                const isSelectedYear = selected && selected.getFullYear() === yr;
                const isCurrentYear = currentYear === yr;
                return (
                  <button
                    key={yr}
                    type="button"
                    disabled={isPastYear}
                    onClick={() => {
                      if (isPastYear) return;
                      setViewYear(yr);
                      setView("months");
                    }}
                    className={cn(
                      "flex h-10 items-center justify-center rounded-[9px] border text-[12.5px] font-medium tabular-nums transition-colors",
                      isPastYear
                        ? "cursor-not-allowed border-transparent bg-transparent text-[#c9cdd4] dark:text-[#3a3a43]"
                        : isSelectedYear
                        ? "border-[#111113] bg-[#111113] text-white dark:border-white dark:bg-white dark:text-[#0a0a0a]"
                        : isCurrentYear
                        ? "border-[#d4d4d8] bg-[#f9f9f8] text-[#0f172a] hover:bg-[#efeeec] dark:border-[#3f3f46] dark:bg-[#18181d] dark:text-white dark:hover:bg-[#222228]"
                        : "border-transparent bg-transparent text-[#374151] hover:border-[#eceef1] hover:bg-[#f2f3f5] dark:text-[#d4d4d8] dark:hover:border-[#26262c] dark:hover:bg-[#1c1c22]"
                    )}
                  >
                    {yr}
                  </button>
                );
              })}
            </div>
          )}

          {/* Month Days Calendar Grid */}
          {view === "days" && (
            <div>
              <div className="mb-1 grid grid-cols-7 text-center">
                {WEEKDAYS.map((wd) => (
                  <span
                    key={wd}
                    className="py-1 text-[10.5px] font-medium text-[#8b8f98]"
                  >
                    {wd}
                  </span>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-y-0.5">
                {calendarDays.map((day) => {
                  const inMonth = isSameMonth(day, new Date(viewYear, viewMonth, 1));
                  const isToday = isSameDay(day, today);
                  const isPastDay = disablePast && isBefore(startOfDay(day), today);
                  const isSel = selected ? isSameDay(day, selected) : false;

                  return (
                    <button
                      key={day.toISOString()}
                      type="button"
                      disabled={isPastDay}
                      onClick={() => selectDate(day)}
                      className={cn(
                        "mx-auto flex h-8 w-8 items-center justify-center rounded-[8px] text-[12px] tabular-nums transition-colors",
                        isPastDay
                          ? "cursor-not-allowed text-[#d1d5db] dark:text-[#35353e]"
                          : isSel
                          ? "bg-[#111113] font-semibold text-white dark:bg-white dark:text-[#0a0a0a]"
                          : isToday
                          ? "border border-[#d4d4d8] bg-[#f9f9f8] font-semibold text-[#0f172a] hover:bg-[#efeeec] dark:border-[#3f3f46] dark:bg-[#18181d] dark:text-white"
                          : inMonth
                          ? "text-[#111827] hover:bg-[#f2f3f5] dark:text-[#e4e4e7] dark:hover:bg-[#1c1c22]"
                          : "text-[#c4c8d0] hover:bg-[#f5f6f8] dark:text-[#45454f] dark:hover:bg-[#18181d]"
                      )}
                    >
                      {day.getDate()}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Compact Footer Shortcuts */}
          <div className="mt-2.5 flex items-center justify-between border-t border-[#eceef1] pt-2 dark:border-[#232327]">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => selectDate(today)}
                className="rounded-[7px] px-2 py-1 text-[11px] font-medium text-[#52525b] transition hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:bg-[#1c1c22] dark:hover:text-white"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => selectDate(addDays(today, 1))}
                className="rounded-[7px] px-2 py-1 text-[11px] font-medium text-[#52525b] transition hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:bg-[#1c1c22] dark:hover:text-white"
              >
                Tomorrow
              </button>
            </div>
            {value && (
              <button
                type="button"
                onClick={() => {
                  onChange("");
                  setOpen(false);
                }}
                className="rounded-[7px] px-2 py-1 text-[11px] font-medium text-[#8b8f98] transition hover:bg-[#f2f3f5] hover:text-rose-600 dark:hover:bg-[#1c1c22]"
              >
                Clear
              </button>
            )}
          </div>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

/**
 * Single-popover start + end date range picker.
 * Opens directly on the calendar days view so selecting a range takes two clicks in one go.
 */
export function DateRangePicker({
  startDate,
  endDate,
  onChange,
  placeholder = "Start → End date",
  disablePast = false,
  className,
}: {
  startDate: string;
  endDate: string;
  onChange: (start: string, end: string) => void;
  placeholder?: string;
  disablePast?: boolean;
  className?: string;
}) {
  const today = useMemo(() => startOfDay(new Date()), []);
  const currentYear = today.getFullYear();
  const currentMonth = today.getMonth();
  const start = useMemo(() => parseLocalDate(startDate), [startDate]);
  const end = useMemo(() => parseLocalDate(endDate), [endDate]);

  const [open, setOpen] = useState(false);
  const [view, setView] = useState<PickerView>("days");
  const [pickingEnd, setPickingEnd] = useState(false);
  const [hoverDate, setHoverDate] = useState<Date | null>(null);
  const [viewYear, setViewYear] = useState(() => (start ?? today).getFullYear());
  const [viewMonth, setViewMonth] = useState(() => (start ?? today).getMonth());

  const yearBlockStart = disablePast
    ? Math.max(currentYear, currentYear + Math.floor((viewYear - currentYear) / 12) * 12)
    : Math.floor(viewYear / 12) * 12;
  const years = useMemo(
    () => Array.from({ length: 12 }, (_, i) => yearBlockStart + i),
    [yearBlockStart]
  );

  const calendarDays = useMemo(() => {
    const first = startOfMonth(new Date(viewYear, viewMonth, 1));
    return eachDayOfInterval({
      start: startOfWeek(first),
      end: endOfWeek(endOfMonth(first)),
    });
  }, [viewYear, viewMonth]);

  const canGoPrev = !disablePast
    ? true
    : view === "months"
      ? viewYear > currentYear
      : view === "years"
        ? yearBlockStart > currentYear
        : viewYear > currentYear || (viewYear === currentYear && viewMonth > currentMonth);

  const handleOpenChange = (next: boolean) => {
    if (next) {
      const base = start ?? end ?? today;
      setViewYear(base.getFullYear());
      setViewMonth(base.getMonth());
      setView("days");
      setPickingEnd(Boolean(start && !end));
      setHoverDate(null);
    }
    setOpen(next);
  };

  const handleDayClick = (day: Date) => {
    if (disablePast && isBefore(startOfDay(day), today)) return;
    if (!pickingEnd || !start) {
      onChange(toIsoDate(day), "");
      setPickingEnd(true);
      setHoverDate(null);
    } else {
      const s = isBefore(day, start) ? day : start;
      const e = isBefore(day, start) ? start : day;
      onChange(toIsoDate(s), toIsoDate(e));
      setPickingEnd(false);
      setHoverDate(null);
      setOpen(false);
    }
  };

  const applyRange = (s: Date, e: Date) => {
    onChange(toIsoDate(s), toIsoDate(e));
    setPickingEnd(false);
    setHoverDate(null);
    setOpen(false);
  };

  const previewStart =
    pickingEnd && start && hoverDate
      ? isBefore(hoverDate, start)
        ? hoverDate
        : start
      : start;
  const previewEnd =
    pickingEnd && start && hoverDate
      ? isBefore(hoverDate, start)
        ? start
        : hoverDate
      : end;

  const displayLabel = useMemo(() => {
    if (start && end) {
      if (isSameDay(start, end)) return format(start, "MMM d, yyyy");
      if (start.getFullYear() === end.getFullYear()) {
        return `${format(start, "MMM d")} → ${format(end, "MMM d")}`;
      }
      return `${format(start, "MMM d, yy")} → ${format(end, "MMM d, yy")}`;
    }
    if (start) return `${format(start, "MMM d")} → ...`;
    if (end) return `Due ${format(end, "MMM d")}`;
    return placeholder;
  }, [start, end, placeholder]);

  const handlePrev = () => {
    if (!canGoPrev) return;
    if (view === "months") {
      setViewYear((y) => Math.max(disablePast ? currentYear : -Infinity, y - 1));
    } else if (view === "years") {
      setViewYear((y) => Math.max(disablePast ? currentYear : -Infinity, y - 12));
    } else if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNext = () => {
    if (view === "months") {
      setViewYear((y) => y + 1);
    } else if (view === "years") {
      setViewYear((y) => y + 12);
    } else if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={handleOpenChange} modal>
      <PopoverPrimitive.Trigger asChild>
        <button
          type="button"
          className={cn(
            "flex h-8 w-full items-center justify-between gap-2 rounded-[9px] border border-[#e2e5ea] bg-white px-2.5 text-left text-[12px] outline-none transition hover:border-[#cbd2dc] focus:border-[#a1a1aa] focus:ring-1 focus:ring-[#a1a1aa]/30 dark:border-[#27272c] dark:bg-[#17171b] dark:hover:border-[#3f3f46] dark:focus:border-[#52525b]",
            start || end
              ? "text-[#0f172a] dark:text-white"
              : "text-[#a3aab5] dark:text-[#71717a]",
            className
          )}
        >
          <span className="truncate tabular-nums">{displayLabel}</span>
          <HIcon icon={Calendar01Icon} size={13} className="shrink-0 text-[#8b8f98]" />
        </button>
      </PopoverPrimitive.Trigger>

      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="start"
          sideOffset={6}
          className="z-[80] w-[268px] overflow-hidden rounded-[14px] border border-[#e5e7eb] bg-white p-3 text-[#0f172a] shadow-none outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 dark:border-[#27272c] dark:bg-[#111114] dark:text-white"
        >
          {/* Hint chip */}
          <div className="mb-2 flex items-center justify-between text-[11px]">
            <span className="font-medium text-[#52525b] dark:text-[#a1a1aa]">
              {pickingEnd && start ? "Select end date" : "Select start date"}
            </span>
            {start && (
              <span className="tabular-nums text-[#8b8f98]">
                {format(start, "MMM d")}
                {end ? ` – ${format(end, "MMM d")}` : ""}
              </span>
            )}
          </div>

          {/* Nav header */}
          <div className="mb-2 flex items-center justify-between gap-1">
            <button
              type="button"
              onClick={handlePrev}
              disabled={!canGoPrev}
              aria-label="Previous"
              className="flex h-7 w-7 items-center justify-center rounded-[8px] border border-transparent text-[#52525b] transition hover:border-[#e5e7eb] hover:bg-[#f2f3f5] hover:text-[#0f172a] disabled:cursor-not-allowed disabled:opacity-30 dark:text-[#a1a1aa] dark:hover:border-[#2a2a30] dark:hover:bg-[#1c1c22] dark:hover:text-white"
            >
              <HIcon icon={ArrowLeft01Icon} size={14} />
            </button>

            {view === "days" && (
              <button
                type="button"
                onClick={() => setView("months")}
                className="inline-flex h-7 items-center gap-1 rounded-[8px] px-2.5 text-[13px] font-semibold tracking-[-0.01em] text-[#0f172a] transition hover:bg-[#f2f3f5] dark:text-white dark:hover:bg-[#1c1c22]"
              >
                <span>{MONTHS[viewMonth]}</span>
                <span className="tabular-nums text-[#71717a] dark:text-[#a1a1aa]">
                  {viewYear}
                </span>
                <HIcon icon={ArrowDown01Icon} size={12} className="text-[#8b8f98]" />
              </button>
            )}
            {view === "months" && (
              <button
                type="button"
                onClick={() => setView("years")}
                className="inline-flex h-7 items-center gap-1 rounded-[8px] px-2.5 text-[13.5px] font-semibold tabular-nums text-[#0f172a] transition hover:bg-[#f2f3f5] dark:text-white dark:hover:bg-[#1c1c22]"
              >
                {viewYear}
                <HIcon icon={ArrowDown01Icon} size={12} className="text-[#8b8f98]" />
              </button>
            )}
            {view === "years" && (
              <button
                type="button"
                onClick={() => setView("months")}
                className="inline-flex h-7 items-center gap-1 rounded-[8px] px-2.5 text-[13px] font-semibold tabular-nums text-[#0f172a] transition hover:bg-[#f2f3f5] dark:text-white dark:hover:bg-[#1c1c22]"
              >
                {yearBlockStart} – {yearBlockStart + 11}
              </button>
            )}

            <button
              type="button"
              onClick={handleNext}
              aria-label="Next"
              className="flex h-7 w-7 items-center justify-center rounded-[8px] border border-transparent text-[#52525b] transition hover:border-[#e5e7eb] hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:border-[#2a2a30] dark:hover:bg-[#1c1c22] dark:hover:text-white"
            >
              <HIcon icon={ArrowRight01Icon} size={14} />
            </button>
          </div>

          {view === "months" && (
            <div className="grid grid-cols-3 gap-1.5">
              {MONTHS.map((label, idx) => {
                const isPastMonth =
                  disablePast &&
                  (viewYear < currentYear ||
                    (viewYear === currentYear && idx < currentMonth));
                return (
                  <button
                    key={label}
                    type="button"
                    disabled={isPastMonth}
                    onClick={() => {
                      if (isPastMonth) return;
                      setViewMonth(idx);
                      setView("days");
                    }}
                    className={cn(
                      "flex h-10 items-center justify-center rounded-[9px] border text-[12.5px] font-medium transition-colors",
                      isPastMonth
                        ? "cursor-not-allowed border-transparent text-[#c9cdd4] dark:text-[#3a3a43]"
                        : "border-transparent text-[#374151] hover:border-[#eceef1] hover:bg-[#f2f3f5] dark:text-[#d4d4d8] dark:hover:border-[#26262c] dark:hover:bg-[#1c1c22]"
                    )}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          )}

          {view === "years" && (
            <div className="grid grid-cols-3 gap-1.5">
              {years.map((yr) => {
                const isPastYear = disablePast && yr < currentYear;
                return (
                  <button
                    key={yr}
                    type="button"
                    disabled={isPastYear}
                    onClick={() => {
                      if (isPastYear) return;
                      setViewYear(yr);
                      setView("months");
                    }}
                    className={cn(
                      "flex h-10 items-center justify-center rounded-[9px] border text-[12.5px] font-medium tabular-nums transition-colors",
                      isPastYear
                        ? "cursor-not-allowed border-transparent text-[#c9cdd4] dark:text-[#3a3a43]"
                        : "border-transparent text-[#374151] hover:border-[#eceef1] hover:bg-[#f2f3f5] dark:text-[#d4d4d8] dark:hover:border-[#26262c] dark:hover:bg-[#1c1c22]"
                    )}
                  >
                    {yr}
                  </button>
                );
              })}
            </div>
          )}

          {view === "days" && (
            <div onMouseLeave={() => setHoverDate(null)}>
              <div className="mb-1 grid grid-cols-7 text-center">
                {WEEKDAYS.map((wd) => (
                  <span
                    key={wd}
                    className="py-1 text-[10.5px] font-medium text-[#8b8f98]"
                  >
                    {wd}
                  </span>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-y-0.5">
                {calendarDays.map((day) => {
                  const inMonth = isSameMonth(day, new Date(viewYear, viewMonth, 1));
                  const isToday = isSameDay(day, today);
                  const isPastDay = disablePast && isBefore(startOfDay(day), today);
                  const isStart = previewStart ? isSameDay(day, previewStart) : false;
                  const isEnd = previewEnd ? isSameDay(day, previewEnd) : false;
                  const isEdge = isStart || isEnd;
                  const inRange =
                    Boolean(previewStart && previewEnd) &&
                    !isEdge &&
                    !isBefore(day, previewStart!) &&
                    !isBefore(previewEnd!, day);

                  return (
                    <button
                      key={day.toISOString()}
                      type="button"
                      disabled={isPastDay}
                      onMouseEnter={() => {
                        if (pickingEnd && start) setHoverDate(day);
                      }}
                      onClick={() => handleDayClick(day)}
                      className={cn(
                        "flex h-8 w-full items-center justify-center text-[12px] tabular-nums transition-colors",
                        isPastDay
                          ? "cursor-not-allowed text-[#d1d5db] dark:text-[#35353e]"
                          : isEdge
                            ? cn(
                                "bg-[#111113] font-semibold text-white dark:bg-white dark:text-[#0a0a0a]",
                                isStart && isEnd
                                  ? "rounded-[8px]"
                                  : isStart
                                    ? "rounded-l-[8px]"
                                    : "rounded-r-[8px]"
                              )
                            : inRange
                              ? "bg-[#eff6ff] text-[#1d4ed8] dark:bg-sky-950/50 dark:text-sky-200"
                              : isToday
                                ? "rounded-[8px] border border-[#d4d4d8] bg-[#f9f9f8] font-semibold text-[#0f172a] hover:bg-[#efeeec] dark:border-[#3f3f46] dark:bg-[#18181d] dark:text-white"
                                : inMonth
                                  ? "rounded-[8px] text-[#111827] hover:bg-[#f2f3f5] dark:text-[#e4e4e7] dark:hover:bg-[#1c1c22]"
                                  : "rounded-[8px] text-[#c4c8d0] hover:bg-[#f5f6f8] dark:text-[#45454f] dark:hover:bg-[#18181d]"
                      )}
                    >
                      {day.getDate()}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Quick range presets */}
          <div className="mt-2.5 flex items-center justify-between border-t border-[#eceef1] pt-2 dark:border-[#232327]">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => applyRange(today, today)}
                className="rounded-[7px] px-2 py-1 text-[11px] font-medium text-[#52525b] transition hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:bg-[#1c1c22] dark:hover:text-white"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => applyRange(today, addDays(today, 2))}
                className="rounded-[7px] px-2 py-1 text-[11px] font-medium text-[#52525b] transition hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:bg-[#1c1c22] dark:hover:text-white"
              >
                3 days
              </button>
              <button
                type="button"
                onClick={() => applyRange(today, addDays(today, 6))}
                className="rounded-[7px] px-2 py-1 text-[11px] font-medium text-[#52525b] transition hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:bg-[#1c1c22] dark:hover:text-white"
              >
                1 week
              </button>
            </div>
            {(startDate || endDate) && (
              <button
                type="button"
                onClick={() => {
                  onChange("", "");
                  setPickingEnd(false);
                  setHoverDate(null);
                  setOpen(false);
                }}
                className="rounded-[7px] px-2 py-1 text-[11px] font-medium text-[#8b8f98] transition hover:bg-[#f2f3f5] hover:text-rose-600 dark:hover:bg-[#1c1c22]"
              >
                Clear
              </button>
            )}
          </div>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
