import * as React from "react";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import { cn } from "@/lib/utils";

const TooltipProvider = TooltipPrimitive.Provider;

function ActionTooltip({
  label,
  side = "top",
  sideOffset = 8,
  className,
  children,
}: {
  label: string;
  side?: "top" | "bottom" | "left" | "right";
  sideOffset?: number;
  className?: string;
  children: React.ReactElement;
}) {
  return (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={side}
          sideOffset={sideOffset}
          className={cn(
            "z-[120] select-none rounded-[8px] bg-[#111113] px-2.5 py-1 text-[11.5px] font-medium text-white shadow-none animate-in fade-in-0 zoom-in-95 duration-100 dark:border dark:border-[#2e2e36] dark:bg-[#1f1f26]",
            className
          )}
        >
          {label}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}

export { TooltipProvider, ActionTooltip };
