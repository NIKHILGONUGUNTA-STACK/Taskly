import React from "react";
import { cn, getInitials } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import type { TaskPriority, TaskStatus, UserSummary, WorkspaceRole } from "@taskly/shared";
import { ROLE_LABELS } from "@taskly/shared";

// Crisp inline SVG brand mark for Docket (auto-adapts to light & dark mode via currentColor)
export function DocketMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={cn("h-7 w-7 shrink-0 text-[#0a0a0a] dark:text-white", className)}
    >
      <path
        d="M36.16,6.04L38.48,6.02L41.27,6.87L74.02,24.9L78.53,27.67L81.45,30.11L84.45,33.82L86.42,38.0L87.22,42.09L87.23,59.96L86.98,62.22L86.3,64.73L85.13,67.42L82.41,71.2L79.39,73.99L75.65,76.39L40.93,93.24L38.04,94.0L35.24,93.51L21.73,85.95L60.17,67.51L62.71,66.06L63.69,65.23L65.59,62.69L66.27,60.07L66.28,42.55L66.14,41.2L65.48,39.24L64.43,37.68L62.63,35.95L30.63,18.2L30.54,12.15L31.07,10.06L31.99,8.48L32.9,7.57L34.37,6.65Z"
        fill="currentColor"
      />
      <path
        d="M18.97,16.86L21.4,16.95L22.97,17.43L48.25,31.43L49.01,32.38L49.07,33.3L48.6,34.2L47.18,35.51L43.4,37.99L12.87,53.27L12.8,22.87L13.39,20.74L14.12,19.53L15.02,18.61L17.41,17.23Z"
        fill="currentColor"
      />
      <path
        d="M45.26,43.5L46.54,43.5L48.13,44.3L49.16,45.55L49.52,46.44L49.65,57.11L49.27,58.66L48.26,60.27L47.11,61.28L45.64,62.09L12.84,77.98L12.78,63.27L13.39,60.69L14.74,58.4L16.35,56.93L18.54,55.71L41.01,44.59Z"
        fill="currentColor"
      />
    </svg>
  );
}

// Crisp SVG logo for Docket
export function TasklyLogo({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "inline-flex items-center gap-2 select-none text-[#0a0a0a] dark:text-white",
        className
      )}
    >
      <DocketMark className="h-8 w-8 text-current dark:text-current" />
      {!compact && (
        <span className="text-xl font-extrabold tracking-tight text-current">
          Docket
        </span>
      )}
    </div>
  );
}

export function UserAvatar({
  user,
  size = "sm",
  online,
  className,
}: {
  user?: Pick<UserSummary, "name" | "avatarColor" | "avatarUrl"> | null;
  size?: "xs" | "sm" | "md" | "lg";
  online?: boolean;
  className?: string;
}) {
  const [imgFailed, setImgFailed] = React.useState(false);

  React.useEffect(() => {
    setImgFailed(false);
  }, [user?.avatarUrl]);

  const sizes = {
    xs: "h-6 w-6 text-[10px]",
    sm: "h-8 w-8 text-xs",
    md: "h-9 w-9 text-xs",
    lg: "h-11 w-11 text-sm",
  };

  const showImg = Boolean(user?.avatarUrl && !imgFailed);

  return (
    <div className={cn("relative inline-flex shrink-0", className)}>
      {showImg ? (
        <img
          src={user!.avatarUrl!}
          alt={user?.name || "User"}
          title={user?.name || "User"}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className={cn(
            "rounded-full object-cover ring-2 ring-background",
            sizes[size]
          )}
        />
      ) : (
        <div
          className={cn(
            "flex items-center justify-center rounded-full font-semibold text-white ring-2 ring-background",
            sizes[size]
          )}
          style={{ backgroundColor: user?.avatarColor || "#1D63ED" }}
          title={user?.name || "Unassigned"}
        >
          {user?.name ? getInitials(user.name) : "?"}
        </div>
      )}
      {online !== undefined && (
        <span
          className={cn(
            "absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full ring-2 ring-background",
            online ? "bg-emerald-500" : "bg-slate-300"
          )}
        />
      )}
    </div>
  );
}

export function AvatarStack({
  users,
  max = 4,
}: {
  users: Pick<UserSummary, "id" | "name" | "avatarColor" | "avatarUrl">[];
  max?: number;
}) {
  const shown = users.slice(0, max);
  const extra = users.length - shown.length;
  return (
    <div className="flex items-center -space-x-2">
      {shown.map((u) => (
        <UserAvatar key={u.id} user={u} size="xs" />
      ))}
      {extra > 0 && (
        <div className="flex h-6 w-6 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-muted-foreground ring-2 ring-background">
          +{extra}
        </div>
      )}
    </div>
  );
}

export const STATUS_META: Record<
  TaskStatus,
  { label: string; variant: "outline" | "default" | "warning" | "indigo" | "success" | "destructive" }
> = {
  BACKLOG: { label: "Backlog", variant: "outline" },
  TODO: { label: "To Do", variant: "default" },
  IN_PROGRESS: { label: "In Progress", variant: "warning" },
  IN_REVIEW: { label: "In Review", variant: "indigo" },
  DONE: { label: "Done", variant: "success" },
  BLOCKED: { label: "Blocked", variant: "destructive" },
};

export function StatusBadge({ status }: { status: TaskStatus }) {
  const m = STATUS_META[status];
  return <Badge variant={m.variant}>{m.label}</Badge>;
}

export const PRIORITY_META: Record<
  TaskPriority,
  { label: string; variant: "outline" | "default" | "warning" | "destructive" }
> = {
  LOW: { label: "Low", variant: "outline" },
  MEDIUM: { label: "Medium", variant: "default" },
  HIGH: { label: "High", variant: "warning" },
  URGENT: { label: "Urgent", variant: "destructive" },
};

export function PriorityBadge({ priority }: { priority: TaskPriority }) {
  const m = PRIORITY_META[priority];
  return <Badge variant={m.variant}>{m.label}</Badge>;
}

export function RoleBadge({ role }: { role: WorkspaceRole }) {
  const variant =
    role === "OWNER"
      ? "solid"
      : role === "ADMIN"
      ? "indigo"
      : role === "TEAM_LEAD"
      ? "warning"
      : role === "MEMBER"
      ? "default"
      : "outline";
  return <Badge variant={variant}>{ROLE_LABELS[role]}</Badge>;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card/50 px-6 py-12 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary text-2xl">
        {icon}
      </div>
      <h4 className="text-sm font-semibold text-foreground">{title}</h4>
      <p className="mt-1 max-w-sm text-xs text-muted-foreground">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
