import React from "react";
import { cn, getInitials } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import type { TaskPriority, TaskStatus, UserSummary, WorkspaceRole } from "@taskly/shared";
import { ROLE_LABELS } from "@taskly/shared";

// Crisp SVG logo matching original public/assets/images/logo.png
export function TasklyLogo({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      <svg
        width="32"
        height="32"
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
      >
        <rect
          x="3"
          y="5"
          width="30"
          height="30"
          rx="8"
          stroke="#1D63ED"
          strokeWidth="3.8"
          fill="#EEF4FF"
        />
        <path
          d="M11 20.5L16.5 26L34.5 8.5"
          stroke="#1D63ED"
          strokeWidth="4.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {!compact && (
        <span className="text-xl font-extrabold tracking-tight text-foreground">
          Taskly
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
