import { useQuery } from "@tanstack/react-query";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { Activity01Icon } from "@hugeicons/core-free-icons";
import type { ProjectDTO, UserSummary } from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { timeAgo } from "@/lib/utils";
import { UserAvatar } from "@/components/shared";

interface ActivityEntry {
  id: string;
  action: string;
  summary: string;
  actor: UserSummary | null;
  task: { id: string; code: string; title: string } | null;
  createdAt: string;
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

export function SpaceActivityView({
  project,
  onOpenTask,
}: {
  project: ProjectDTO;
  onOpenTask: (taskId: string) => void;
}) {
  const { activeWorkspace } = useAuth();
  const wid = activeWorkspace?.workspaceId;

  const { data: activities = [], isLoading } = useQuery({
    queryKey: ["activities", wid, project.id],
    queryFn: () =>
      api.get<ActivityEntry[]>(`/workspaces/${wid}/activities?projectId=${project.id}`),
    enabled: Boolean(wid),
  });

  return (
    <div className="rounded-[14px] border border-[#e5e7eb] bg-white dark:border-[#232327] dark:bg-[#141418]">
      <div className="flex items-center justify-between border-b border-[#eceef1] px-4 py-3 dark:border-[#232327]">
        <div className="flex items-center gap-2">
          <HIcon icon={Activity01Icon} size={15} className="text-[#71717a]" />
          <h2 className="text-[13.5px] font-semibold text-[#0f172a] dark:text-white">
            Activity
          </h2>
          <span className="rounded-[5px] bg-[#f1f3f5] px-1.5 py-0.5 text-[10.5px] font-medium tabular-nums text-[#52525b] dark:bg-[#1f1f24] dark:text-[#a1a1aa]">
            {activities.length}
          </span>
        </div>
      </div>

      <div className="divide-y divide-[#f1f3f5] dark:divide-[#1e1e23]">
        {isLoading ? (
          <div className="space-y-2 p-4">
            <div className="h-10 animate-pulse rounded-md bg-[#f1f3f5] dark:bg-[#1c1c22]" />
            <div className="h-10 animate-pulse rounded-md bg-[#f1f3f5] dark:bg-[#1c1c22]" />
          </div>
        ) : activities.length === 0 ? (
          <p className="px-4 py-14 text-center text-[12.5px] text-[#8b8f98]">
            No activity recorded for {project.name} yet.
          </p>
        ) : (
          activities.map((a) => (
            <div key={a.id} className="flex items-start gap-3 px-4 py-3">
              <div className="mt-0.5 shrink-0">
                <UserAvatar user={a.actor} size="xs" />
              </div>
              <div className="min-w-0 flex-1 text-[12.5px]">
                <p className="text-[#0f172a] dark:text-[#f4f4f5]">{a.summary}</p>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[#8b8f98]">
                  <span>{timeAgo(a.createdAt)}</span>
                  {a.task && (
                    <button
                      type="button"
                      onClick={() => onOpenTask(a.task!.id)}
                      className="rounded-[5px] border border-[#e5e7eb] bg-[#fafafa] px-1.5 py-0.5 font-mono text-[10.5px] text-[#374151] transition hover:border-[#cbd2dc] dark:border-[#27272c] dark:bg-[#17171b] dark:text-[#d4d4d8]"
                    >
                      {a.task.code}
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
