import { useMemo, useState } from "react";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { Clock01Icon } from "@hugeicons/core-free-icons";
import { cn } from "@/lib/utils";

const HOURS_12 = Array.from({ length: 12 }, (_, i) => i + 1);
const MINUTES_5 = Array.from({ length: 12 }, (_, i) => i * 5);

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

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function parseHHmm(val?: string): { hour12: number; minute: number; period: "AM" | "PM" } | null {
  if (!val || !/^\d{1,2}:\d{2}$/.test(val)) return null;
  const [hh, mm] = val.split(":").map(Number);
  if (Number.isNaN(hh) || Number.isNaN(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return null;
  }
  const period: "AM" | "PM" = hh < 12 ? "AM" : "PM";
  const hour12 = hh % 12 || 12;
  return { hour12, minute: mm, period };
}

function toHHmm(hour12: number, minute: number, period: "AM" | "PM"): string {
  let hh = hour12 % 12;
  if (period === "PM") hh += 12;
  return `${pad2(hh)}:${pad2(minute)}`;
}

function formatDisplay(val?: string): string | null {
  const parsed = parseHHmm(val);
  if (!parsed) return null;
  return `${pad2(parsed.hour12)}:${pad2(parsed.minute)} ${parsed.period}`;
}

export function TimePicker({
  value,
  onChange,
  placeholder = "Select time",
  clearable = false,
  className,
}: {
  value: string;
  onChange: (hhmm: string) => void;
  placeholder?: string;
  clearable?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const parsed = useMemo(() => parseHHmm(value), [value]);

  const activeHour12 = parsed?.hour12 ?? 9;
  const activeMinute = parsed?.minute ?? 0;
  const activePeriod = parsed?.period ?? "AM";
  const display = formatDisplay(value);

  const commit = (hour12: number, minute: number, period: "AM" | "PM") => {
    onChange(toHHmm(hour12, minute, period));
  };

  const setNow = () => {
    const now = new Date();
    const roundedMin = Math.round(now.getMinutes() / 5) * 5;
    const d = new Date(now);
    d.setMinutes(roundedMin, 0, 0);
    onChange(`${pad2(d.getHours())}:${pad2(d.getMinutes())}`);
  };

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen} modal>
      <PopoverPrimitive.Trigger asChild>
        <button
          type="button"
          className={cn(
            "flex h-8 w-full items-center justify-between gap-2 rounded-[9px] border border-[#e2e5ea] bg-white px-2.5 text-left text-[12px] outline-none transition hover:border-[#cbd2dc] focus:border-[#a1a1aa] focus:ring-1 focus:ring-[#a1a1aa]/30 dark:border-[#27272c] dark:bg-[#17171b] dark:hover:border-[#3f3f46] dark:focus:border-[#52525b]",
            display
              ? "text-[#0f172a] dark:text-white"
              : "text-[#a3aab5] dark:text-[#71717a]",
            className
          )}
        >
          <span className="truncate tabular-nums">{display ?? placeholder}</span>
          <HIcon icon={Clock01Icon} size={13} className="shrink-0 text-[#8b8f98]" />
        </button>
      </PopoverPrimitive.Trigger>

      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="start"
          sideOffset={6}
          className="z-[80] w-[236px] overflow-hidden rounded-[14px] border border-[#e5e7eb] bg-white p-3 text-[#0f172a] shadow-none outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 dark:border-[#27272c] dark:bg-[#111114] dark:text-white"
        >
          {/* Current selection preview header */}
          <div className="mb-2.5 flex items-center justify-between border-b border-[#eceef1] pb-2 dark:border-[#232327]">
            <span className="text-[13px] font-semibold tabular-nums text-[#0f172a] dark:text-white">
              {`${pad2(activeHour12)}:${pad2(activeMinute)} ${activePeriod}`}
            </span>
            <button
              type="button"
              onClick={setNow}
              className="rounded-md px-1.5 py-0.5 text-[11px] font-medium text-[#71717a] transition hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:hover:bg-[#1c1c22] dark:hover:text-white"
            >
              Now
            </button>
          </div>

          {/* 3-column selector: Hour | Min | AM/PM */}
          <div className="grid grid-cols-3 gap-1.5">
            <div>
              <p className="mb-1 text-center text-[10px] font-medium text-[#8b8f98]">Hour</p>
              <div className="max-h-[192px] space-y-0.5 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {HOURS_12.map((h) => {
                  const active = parsed ? activeHour12 === h : h === 9;
                  return (
                    <button
                      key={h}
                      type="button"
                      onClick={() => commit(h, activeMinute, activePeriod)}
                      className={cn(
                        "flex h-7 w-full items-center justify-center rounded-[7px] text-[12px] font-medium tabular-nums transition",
                        active && parsed
                          ? "bg-[#111113] text-white dark:bg-white dark:text-[#0a0a0a]"
                          : "text-[#374151] hover:bg-[#f2f3f5] dark:text-[#d4d4d8] dark:hover:bg-[#1c1c22]"
                      )}
                    >
                      {pad2(h)}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="mb-1 text-center text-[10px] font-medium text-[#8b8f98]">Min</p>
              <div className="max-h-[192px] space-y-0.5 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {MINUTES_5.map((m) => {
                  const active = parsed && activeMinute === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => commit(activeHour12, m, activePeriod)}
                      className={cn(
                        "flex h-7 w-full items-center justify-center rounded-[7px] text-[12px] font-medium tabular-nums transition",
                        active
                          ? "bg-[#111113] text-white dark:bg-white dark:text-[#0a0a0a]"
                          : "text-[#374151] hover:bg-[#f2f3f5] dark:text-[#d4d4d8] dark:hover:bg-[#1c1c22]"
                      )}
                    >
                      {pad2(m)}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="mb-1 text-center text-[10px] font-medium text-[#8b8f98]">Period</p>
              <div className="space-y-1">
                {(["AM", "PM"] as const).map((p) => {
                  const active = parsed && activePeriod === p;
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => commit(activeHour12, activeMinute, p)}
                      className={cn(
                        "flex h-9 w-full items-center justify-center rounded-[8px] border text-[12px] font-medium transition",
                        active
                          ? "border-[#111113] bg-[#111113] text-white dark:border-white dark:bg-white dark:text-[#0a0a0a]"
                          : "border-[#eceef1] bg-[#fafafa] text-[#374151] hover:bg-[#f2f3f5] dark:border-[#232327] dark:bg-[#16161b] dark:text-[#d4d4d8] dark:hover:bg-[#1c1c22]"
                      )}
                    >
                      {p}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="mt-2.5 flex items-center justify-between border-t border-[#eceef1] pt-2 dark:border-[#232327]">
            {clearable ? (
              <button
                type="button"
                onClick={() => {
                  onChange("");
                  setOpen(false);
                }}
                className="rounded-md px-2 py-1 text-[11px] font-medium text-[#71717a] transition hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:hover:bg-[#1c1c22] dark:hover:text-white"
              >
                Clear
              </button>
            ) : (
              <span />
            )}
            <button
              type="button"
              onClick={() => {
                if (!parsed) commit(activeHour12, activeMinute, activePeriod);
                setOpen(false);
              }}
              className="rounded-[7px] bg-[#0b6ef6] px-3 py-1 text-[11.5px] font-medium text-white transition hover:bg-[#095bd1]"
            >
              Done
            </button>
          </div>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
