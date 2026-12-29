import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { Delete01Icon, UserAdd01Icon, UserGroupIcon } from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import type {
  HistoryMode,
  ProjectDTO,
  ProjectMemberDTO,
  WorkspaceMemberDTO,
} from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { UserAvatar } from "@/components/shared";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/primitives";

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

export function SpaceTeamsView({
  project,
  wsMembers,
  onOpenInvite,
}: {
  project: ProjectDTO;
  wsMembers: WorkspaceMemberDTO[];
  onOpenInvite: () => void;
}) {
  const { activeWorkspace, onlineUserIds, can } = useAuth();
  const qc = useQueryClient();
  const wid = activeWorkspace?.workspaceId;
  const canManage = can("projects:manage");

  const [selectedUid, setSelectedUid] = useState("");
  const [selectedRole, setSelectedRole] = useState<"LEAD" | "MEMBER" | "VIEWER">("MEMBER");
  const [historyMode, setHistoryMode] = useState<HistoryMode>("NONE");

  const { data: spaceMembers = [], isLoading } = useQuery({
    queryKey: ["project-members", wid, project.id],
    queryFn: () =>
      api.get<ProjectMemberDTO[]>(`/workspaces/${wid}/projects/${project.id}/members`),
    enabled: Boolean(wid),
  });

  const addMutation = useMutation({
    mutationFn: () =>
      api.post(`/workspaces/${wid}/projects/${project.id}/members`, {
        userId: selectedUid,
        role: selectedRole,
        historyMode,
      }),
    onSuccess: () => {
      toast.success("Member added to space");
      setSelectedUid("");
      setHistoryMode("NONE");
      qc.invalidateQueries({ queryKey: ["project-members", wid, project.id] });
      qc.invalidateQueries({ queryKey: ["projects", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const removeMutation = useMutation({
    mutationFn: (uid: string) =>
      api.delete(`/workspaces/${wid}/projects/${project.id}/members/${uid}`),
    onSuccess: () => {
      toast.success("Member removed from space");
      qc.invalidateQueries({ queryKey: ["project-members", wid, project.id] });
      qc.invalidateQueries({ queryKey: ["projects", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const available = wsMembers.filter(
    (m) => !spaceMembers.some((sm) => sm.userId === m.userId)
  );

  return (
    <div className="space-y-4">
      <div className="rounded-[14px] border border-[#e5e7eb] bg-white dark:border-[#232327] dark:bg-[#141418]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eceef1] px-4 py-3 dark:border-[#232327]">
          <div className="flex items-center gap-2">
            <HIcon icon={UserGroupIcon} size={15} className="text-[#71717a]" />
            <h2 className="text-[13.5px] font-semibold text-[#0f172a] dark:text-white">
              Space members
            </h2>
            <span className="rounded-[5px] bg-[#f1f3f5] px-1.5 py-0.5 text-[10.5px] font-medium tabular-nums text-[#52525b] dark:bg-[#1f1f24] dark:text-[#a1a1aa]">
              {spaceMembers.length}
            </span>
          </div>
          {can("members:invite") && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onOpenInvite}
              className="h-8 gap-1.5 text-[12px]"
            >
              <HIcon icon={UserAdd01Icon} size={13} />
              Invite to workspace
            </Button>
          )}
        </div>

        {canManage && available.length > 0 && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (selectedUid) addMutation.mutate();
            }}
            className="flex flex-wrap items-center gap-2 border-b border-[#eceef1] bg-[#fafafa] px-4 py-3 dark:border-[#232327] dark:bg-[#111114]"
          >
            <Select value={selectedUid} onValueChange={setSelectedUid}>
              <SelectTrigger className="h-8 w-52 bg-white text-[12px] dark:bg-[#17171b]">
                <SelectValue placeholder="Add workspace member..." />
              </SelectTrigger>
              <SelectContent>
                {available.map((m) => (
                  <SelectItem key={m.userId} value={m.userId}>
                    {m.user.name} ({m.user.email})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={selectedRole}
              onValueChange={(v) => setSelectedRole(v as "LEAD" | "MEMBER" | "VIEWER")}
            >
              <SelectTrigger className="h-8 w-28 bg-white text-[12px] dark:bg-[#17171b]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="LEAD">Lead</SelectItem>
                <SelectItem value="MEMBER">Member</SelectItem>
                <SelectItem value="VIEWER">Viewer</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={historyMode}
              onValueChange={(v) => setHistoryMode(v as HistoryMode)}
            >
              <SelectTrigger className="h-8 w-44 bg-white text-[12px] dark:bg-[#17171b]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="NONE">No past chat history</SelectItem>
                <SelectItem value="7D">Last 7 days history</SelectItem>
                <SelectItem value="30D">Last 30 days history</SelectItem>
                <SelectItem value="ALL">Full chat history</SelectItem>
              </SelectContent>
            </Select>
            <Button
              type="submit"
              size="sm"
              disabled={!selectedUid || addMutation.isPending}
              className="h-8 bg-[#0b6ef6] text-[12px] text-white hover:bg-[#095bd1]"
            >
              {addMutation.isPending ? "Adding..." : "Add member"}
            </Button>
          </form>
        )}

        <div className="divide-y divide-[#f1f3f5] dark:divide-[#1e1e23]">
          {isLoading ? (
            <div className="space-y-2 p-4">
              <div className="h-10 animate-pulse rounded-md bg-[#f1f3f5] dark:bg-[#1c1c22]" />
              <div className="h-10 animate-pulse rounded-md bg-[#f1f3f5] dark:bg-[#1c1c22]" />
            </div>
          ) : spaceMembers.length === 0 ? (
            <p className="px-4 py-10 text-center text-[12.5px] text-[#8b8f98]">
              No explicit members listed for this space yet.
            </p>
          ) : (
            spaceMembers.map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between gap-3 px-4 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <UserAvatar
                    user={m.user}
                    size="sm"
                    online={onlineUserIds.includes(m.userId)}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[13px] font-medium text-[#0f172a] dark:text-white">
                        {m.user.name}
                      </span>
                      {m.user.username && (
                        <span className="truncate text-[11.5px] text-[#8b8f98]">
                          @{m.user.username}
                        </span>
                      )}
                    </div>
                    <p className="truncate text-[11.5px] text-[#8b8f98]">{m.user.email}</p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="rounded-full bg-[#f2f3f5] px-2.5 py-0.5 text-[11px] font-medium text-[#374151] dark:bg-[#232329] dark:text-[#d4d4d8]">
                    {m.role === "LEAD" ? "Lead" : m.role === "VIEWER" ? "Viewer" : "Member"}
                  </span>
                  {canManage && spaceMembers.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (confirm(`Remove ${m.user.name} from ${project.name}?`)) {
                          removeMutation.mutate(m.userId);
                        }
                      }}
                      title="Remove from space"
                      className="flex h-7 w-7 items-center justify-center rounded-md text-[#9ca3af] transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/30"
                    >
                      <HIcon icon={Delete01Icon} size={13} />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
