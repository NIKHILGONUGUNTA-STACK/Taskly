import * as React from "react";
import * as LabelPrimitive from "@radix-ui/react-label";
import { cn } from "@/lib/utils";

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, ...props }, ref) => (
    <input
      type={type}
      className={cn(
        "flex h-10 w-full rounded-[10px] border border-[#e2e5ea] bg-background px-3 py-2 text-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground hover:border-[#cbd2dc] focus-visible:outline-none focus-visible:border-[#a1a1aa] focus-visible:ring-1 focus-visible:ring-[#a1a1aa]/30 disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#27272c] dark:hover:border-[#3f3f46] dark:focus-visible:border-[#52525b] dark:focus-visible:ring-[#52525b]/40",
        className
      )}
      ref={ref}
      {...props}
    />
  )
);
Input.displayName = "Input";

const Textarea = React.forwardRef<HTMLTextAreaElement, React.ComponentProps<"textarea">>(
  ({ className, ...props }, ref) => (
    <textarea
      className={cn(
        "flex min-h-[84px] w-full rounded-[10px] border border-[#e2e5ea] bg-background px-3 py-2 text-sm transition-colors placeholder:text-muted-foreground hover:border-[#cbd2dc] focus-visible:outline-none focus-visible:border-[#a1a1aa] focus-visible:ring-1 focus-visible:ring-[#a1a1aa]/30 disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#27272c] dark:hover:border-[#3f3f46] dark:focus-visible:border-[#52525b] dark:focus-visible:ring-[#52525b]/40",
        className
      )}
      ref={ref}
      {...props}
    />
  )
);
Textarea.displayName = "Textarea";

const Label = React.forwardRef<
  React.ElementRef<typeof LabelPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof LabelPrimitive.Root>
>(({ className, ...props }, ref) => (
  <LabelPrimitive.Root
    ref={ref}
    className={cn(
      "text-xs font-medium leading-none text-foreground/90 peer-disabled:cursor-not-allowed peer-disabled:opacity-70",
      className
    )}
    {...props}
  />
));
Label.displayName = LabelPrimitive.Root.displayName;

export { Input, Textarea, Label };
