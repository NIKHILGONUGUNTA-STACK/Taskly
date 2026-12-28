import { useMemo, useState } from "react";
import { useNavigate, useOutletContext, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  Archive02Icon,
  ArchiveRestoreIcon,
  Calendar01Icon,
  CopyLinkIcon,
  Delete01Icon,
  HashtagIcon,
  LockIcon,
  MoreHorizontalCircle01Icon,
  PinIcon,
  PinOffIcon,
  PlusSignIcon,
  Search01Icon,
  Task01Icon,
  UserGroupIcon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import type {
  ProjectDTO,
  ProjectMemberDTO,
  WorkspaceMemberDTO,
} from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/utils";
import type { OutletContextValue } from "@/components/layout/AppShell";
import { UserAvatar } from "@/components/shared";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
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

function fmtDate(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return format(d, "dd/MM/yyyy");
}

export function ProjectsPage() {
  const { activeWorkspace, can } = useAuth();
  const { openCreateProject } = useOutletContext<OutletContextValue>();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const qc = useQueryClient();

  const wid = activeWorkspace?.workspaceId;
  const isTeam = activeWorkspace?.type === "TEAM";
  const statusParam = (params.get("status") || "ALL").toUpperCase();
  const [query, setQuery] = useState("");
  const [accessSpace, setAccessSpace] = useState<ProjectDTO | null>(null);
  const [addMemberId, setAddMemberId] = useState("");
  const [addMemberRole, setAddMemberRole] = useState<"LEAD" | "MEMBER" | "VIEWER">("MEMBER");

  const { data: projects = [], isLoading } = useQuery({
    queryKey: ["projects", wid],
    queryFn: () => api.get<ProjectDTO[]>(`/workspaces/${wid}/projects`),
    enabled: Boolean(wid),
  });

  const { data: wsMembers = [] } = useQuery({
    queryKey: ["members", wid],
    queryFn: () => api.get<WorkspaceMemberDTO[]>(`/workspaces/${wid}/members`),
    enabled: Boolean(wid && isTeam && accessSpace),
  });

  const { data: spaceMembers = [] } = useQuery({
    queryKey: ["project-members", wid, accessSpace?.id],
    queryFn: () =>
      api.get<ProjectMemberDTO[]>(`/workspaces/${wid}/projects/${accessSpace!.id}/members`),
    enabled: Boolean(wid && accessSpace),
  });

  const activeCount = projects.filter((p) => p.status !== "ARCHIVED").length;
  const archivedCount = projects.filter((p) => p.status === "ARCHIVED").length;

  const filtered = useMemo(() => {
    let list = projects;
    if (statusParam === "ACTIVE") list = list.filter((p) => p.status !== "ARCHIVED");
    else if (statusParam === "ARCHIVED") list = list.filter((p) => p.status === "ARCHIVED");
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.key.toLowerCase().includes(q) ||
        (p.description?.toLowerCase().includes(q) ?? false)
    );
  }, [projects, statusParam, query]);

  const patchSpace = useMutation({
    mutationFn: ({
      id,
      body,
    }: {
      id: string;
      body: Partial<{ isPinned: boolean; status: ProjectDTO["status"]; isPrivate: boolean }>;
      msg?: string;
    }) => api.patch(`/workspaces/${wid}/projects/${id}`, body),
    onSuccess: (_res, vars) => {
      if (vars.msg) toast.success(vars.msg);
      qc.invalidateQueries({ queryKey: ["projects", wid] });
      qc.invalidateQueries({ queryKey: ["activities", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteSpace = useMutation({
    mutationFn: (id: string) => api.delete(`/workspaces/${wid}/projects/${id}`),
    onSuccess: () => {
      toast.success("Space deleted");
      qc.invalidateQueries({ queryKey: ["projects", wid] });
      qc.invalidateQueries({ queryKey: ["tasks", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const addMemberMutation = useMutation({
    mutationFn: () =>
      api.post(`/workspaces/${wid}/projects/${accessSpace!.id}/members`, {
        userId: addMemberId,
        role: addMemberRole,
      }),
    onSuccess: () => {
      toast.success("Member added to space");
      setAddMemberId("");
      qc.invalidateQueries({ queryKey: ["project-members", wid, accessSpace?.id] });
      qc.invalidateQueries({ queryKey: ["projects", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const removeMemberMutation = useMutation({
    mutationFn: (uid: string) =>
      api.delete(`/workspaces/${wid}/projects/${accessSpace!.id}/members/${uid}`),
    onSuccess: () => {
      toast.success("Member removed");
      qc.invalidateQueries({ queryKey: ["project-members", wid, accessSpace?.id] });
      qc.invalidateQueries({ queryKey: ["projects", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const availableMembers = wsMembers.filter(
    (m) => !spaceMembers.some((sm) => sm.userId === m.userId)
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#0f172a] dark:text-white">
            Work Spaces
          </h1>
          <p className="mt-1 text-[13px] text-[#71717a] dark:text-[#a1a1aa]">
            All spaces, progress, schedules, and access controls in one place.
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <div className="relative hidden w-52 sm:block">
            <HIcon
              icon={Search01Icon}
              size={13}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#9ca3af]"
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter spaces..."
              className="h-8 w-full rounded-[8px] border border-[#e5e7eb] bg-[#fafafa] pl-8 pr-2.5 text-[12px] outline-none placeholder:text-[#9ca3af] focus:border-[#a1a1aa] focus:bg-white focus:ring-1 focus:ring-[#a1a1aa]/30 dark:border-[#27272c] dark:bg-[#17171b] dark:text-white"
            />
          </div>
          {can("projects:manage") && (
            <button
              type="button"
              onClick={openCreateProject}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-[#0b6ef6] px-3.5 text-[12.5px] font-medium text-white transition hover:bg-[#095bd1]"
            >
              <HIcon icon={PlusSignIcon} size={13} />
              New Space
            </button>
          )}
        </div>
      </div>

      {/* Tabs (normal case) */}
      <div className="flex items-center gap-1 border-b border-[#e6e7eb] dark:border-[#232327]">
        {(
          [
            { id: "ALL", label: "All spaces", count: projects.length },
            { id: "ACTIVE", label: "Active", count: activeCount },
            { id: "ARCHIVED", label: "Archived", count: archivedCount },
          ] as const
        ).map((tab) => {
          const active = statusParam === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() =>
                tab.id === "ALL" ? setParams({}) : setParams({ status: tab.id })
              }
              className={cn(
                "relative flex items-center gap-1.5 px-3 py-2.5 text-[12.5px] font-medium transition-colors",
                active
                  ? "text-[#0f172a] dark:text-white"
                  : "text-[#71717a] hover:text-[#0f172a] dark:text-[#8e8e96] dark:hover:text-white"
              )}
            >
              {tab.label}
              <span className="text-[11px] tabular-nums text-[#9ca3af]">{tab.count}</span>
              {active && (
                <span className="absolute bottom-[-1px] left-0 right-0 h-[2px] rounded-full bg-[#0f172a] dark:bg-white" />
              )}
            </button>
          );
        })}
      </div>

      {/* Grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-44 animate-pulse rounded-[14px] border border-[#eceef1] bg-[#fafafa] dark:border-[#232327] dark:bg-[#16161b]"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-[14px] border border-dashed border-[#e5e7eb] px-6 py-20 text-center dark:border-[#27272c]">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-[10px] border border-[#e5e7eb] bg-[#fafafa] text-[#71717a] dark:border-[#27272c] dark:bg-[#17171b]">
            <HIcon icon={Task01Icon} size={18} />
          </div>
          <p className="text-[14px] font-semibold text-[#0f172a] dark:text-white">
            No spaces found
          </p>
          <p className="mt-1 max-w-sm text-[12.5px] text-[#8b8f98]">
            Create a Work Space to organize tasks, milestones, files, and its linked channel.
          </p>
          {can("projects:manage") && (
            <button
              type="button"
              onClick={openCreateProject}
              className="mt-4 inline-flex h-8 items-center gap-1.5 rounded-full bg-[#0b6ef6] px-4 text-[12.5px] font-medium text-white hover:bg-[#095bd1]"
            >
              <HIcon icon={PlusSignIcon} size={13} />
              New Space
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((p) => (
            <div
              key={p.id}
              onClick={() =>
                navigate(`/app/tasks?project=${p.id}`, {
                  state: { keepRail: "projects" },
                })
              }
              className="flex cursor-pointer flex-col justify-between rounded-[14px] border border-[#e6e7eb] bg-white p-4 transition-colors hover:border-[#cbd2dc] dark:border-[#24242a] dark:bg-[#131317] dark:hover:border-[#3f3f46]"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] text-[12px] font-bold text-white"
                      style={{ backgroundColor: p.color }}
                    >
                      {p.key.slice(0, 2)}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h3 className="truncate text-[14px] font-semibold text-[#0f172a] dark:text-white">
                          {p.name}
                        </h3>
                        {p.isPrivate && (
                          <span title="Private space" className="shrink-0 text-[#8b8f98]">
                            <HIcon icon={LockIcon} size={12} />
                          </span>
                        )}
                        {p.isPinned && (
                          <span title="Pinned" className="shrink-0 text-[#8b8f98]">
                            <HIcon icon={PinIcon} size={12} />
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-[10.5px] text-[#8b8f98]">{p.key}</span>
                    </div>
                  </div>

                  <div onClick={(e) => e.stopPropagation()}>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          aria-label="Space options"
                          className="flex h-6 w-6 items-center justify-center rounded-md text-[#71717a] hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:hover:bg-[#1e1e24]"
                        >
                          <HIcon icon={MoreHorizontalCircle01Icon} size={15} />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-44">
                        <DropdownMenuItem
                          onClick={() =>
                            navigate(`/app/tasks?project=${p.id}`, {
                              state: { keepRail: "projects" },
                            })
                          }
                        >
                          Open space
                        </DropdownMenuItem>
                        {isTeam && can("projects:manage") && (
                          <DropdownMenuItem onClick={() => setAccessSpace(p)}>
                            <HIcon icon={UserGroupIcon} size={13} /> Manage access
                          </DropdownMenuItem>
                        )}
                        {can("projects:manage") && (
                          <DropdownMenuItem
                            onClick={() =>
                              patchSpace.mutate({
                                id: p.id,
                                body: { isPinned: !p.isPinned },
                                msg: p.isPinned ? "Unpinned" : "Pinned to top",
                              })
                            }
                          >
                            <HIcon icon={p.isPinned ? PinOffIcon : PinIcon} size={13} />
                            {p.isPinned ? "Unpin" : "Pin to top"}
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem
                          onClick={() => {
                            navigator.clipboard.writeText(
                              `${window.location.origin}/app/tasks?project=${p.id}`
                            );
                            toast.success("Space link copied");
                          }}
                        >
                          <HIcon icon={CopyLinkIcon} size={13} /> Copy link
                        </DropdownMenuItem>
                        {can("projects:manage") && (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              onClick={() =>
                                patchSpace.mutate({
                                  id: p.id,
                                  body: {
                                    status: p.status === "ARCHIVED" ? "ACTIVE" : "ARCHIVED",
                                    ...(p.status !== "ARCHIVED" ? { isPinned: false } : {}),
                                  },
                                  msg:
                                    p.status === "ARCHIVED"
                                      ? `Restored "${p.name}"`
                                      : `Archived "${p.name}"`,
                                })
                              }
                            >
                              <HIcon
                                icon={p.status === "ARCHIVED" ? ArchiveRestoreIcon : Archive02Icon}
                                size={13}
                              />
                              {p.status === "ARCHIVED" ? "Restore" : "Archive"}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => {
                                if (confirm(`Delete "${p.name}" and all its tasks?`)) {
                                  deleteSpace.mutate(p.id);
                                }
                              }}
                              className="text-rose-600 focus:text-rose-600"
                            >
                              <HIcon icon={Delete01Icon} size={13} /> Delete
                            </DropdownMenuItem>
                          </>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>

                <p className="mt-2.5 line-clamp-2 min-h-[34px] text-[12px] leading-[1.45] text-[#6b7280] dark:text-[#9ca3af]">
                  {p.description || "Organize tasks, links, files, and discussions for this space."}
                </p>

                {/* Progress */}
                <div className="mt-3.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[11.5px]">
                    <span className="text-[#52525b] dark:text-[#a1a1aa]">Progress</span>
                    <span className="font-medium tabular-nums text-[#374151] dark:text-[#d4d4d8]">
                      {p.completedCount}/{p.taskCount} ({p.progress}%)
                    </span>
                  </div>
                  <div className="h-[4px] w-full overflow-hidden rounded-full bg-[#eceef2] dark:bg-[#24242b]">
                    <div
                      className="h-full rounded-full bg-[#0b6ef6] transition-all"
                      style={{ width: `${p.progress}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#f1f3f5] pt-2.5 text-[11px] text-[#6b7280] dark:border-[#202026] dark:text-[#9ca3af]">
                <div className="flex items-center gap-2">
                  {p.overdueCount > 0 ? (
                    <span className="rounded-full bg-[#fdecec] px-2 py-0.5 text-[10.5px] font-medium text-[#b91c1c] dark:bg-rose-950/50 dark:text-rose-300">
                      {p.overdueCount} overdue
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <HIcon icon={Calendar01Icon} size={12} />
                      {p.dueDate ? fmtDate(p.dueDate) : "No due date"}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                  {p.linkedChannelId && (
                    <button
                      type="button"
                      onClick={() => navigate(`/app/chat?channel=${p.linkedChannelId}`)}
                      title="Open linked channel"
                      className="flex h-6 w-6 items-center justify-center rounded-md text-[#71717a] hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:hover:bg-[#1e1e24]"
                    >
                      <HIcon icon={HashtagIcon} size={13} />
                    </button>
                  )}
                  {isTeam && p.lead && <UserAvatar user={p.lead} size="xs" />}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Manage Space Access Modal */}
      <Dialog
        open={Boolean(accessSpace)}
        onOpenChange={(open) => {
          if (!open) setAccessSpace(null);
        }}
      >
        <DialogContent className="max-w-md border-[#e5e7eb] shadow-none">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {accessSpace?.isPrivate && <HIcon icon={LockIcon} size={15} />}
              Access — {accessSpace?.name}
            </DialogTitle>
            <DialogDescription>
              {accessSpace?.isPrivate
                ? "Private space: only Owners, Admins, the space Lead, and listed members can view tasks and its linked channel."
                : "Open space: visible to everyone in this Team workspace."}
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-56 space-y-1.5 overflow-y-auto">
            {spaceMembers.map((sm) => (
              <div
                key={sm.id}
                className="flex items-center justify-between gap-2 rounded-[9px] border border-[#f1f3f5] px-3 py-2 dark:border-[#232327]"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <UserAvatar user={sm.user} size="xs" />
                  <div className="min-w-0">
                    <p className="truncate text-[12.5px] font-medium">{sm.user.name}</p>
                    <p className="truncate text-[10.5px] text-[#8b8f98]">{sm.user.email}</p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <span className="rounded-full bg-[#f1f2f4] px-2 py-0.5 text-[10.5px] font-medium text-[#374151] dark:bg-[#232329] dark:text-[#d4d4d8]">
                    {sm.role === "LEAD" ? "Lead" : sm.role === "VIEWER" ? "Viewer" : "Member"}
                  </span>
                  {sm.userId !== accessSpace?.leadId && can("projects:manage") && (
                    <button
                      type="button"
                      onClick={() => removeMemberMutation.mutate(sm.userId)}
                      title="Remove member"
                      className="flex h-6 w-6 items-center justify-center rounded-md text-[#71717a] hover:bg-[#f2f3f5] hover:text-rose-600"
                    >
                      <HIcon icon={Delete01Icon} size={12} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {availableMembers.length > 0 && can("projects:manage") && (
            <div className="flex gap-2 border-t border-[#eceef1] pt-3 dark:border-[#232327]">
              <Select value={addMemberId} onValueChange={setAddMemberId}>
                <SelectTrigger className="h-9 flex-1 text-[12px]">
                  <SelectValue placeholder="Add member..." />
                </SelectTrigger>
                <SelectContent>
                  {availableMembers.map((m) => (
                    <SelectItem key={m.userId} value={m.userId} className="text-[12px]">
                      {m.user.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={addMemberRole}
                onValueChange={(v) => setAddMemberRole(v as "LEAD" | "MEMBER" | "VIEWER")}
              >
                <SelectTrigger className="h-9 w-24 text-[12px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="MEMBER">Member</SelectItem>
                  <SelectItem value="LEAD">Lead</SelectItem>
                  <SelectItem value="VIEWER">Viewer</SelectItem>
                </SelectContent>
              </Select>
              <button
                type="button"
                disabled={!addMemberId || addMemberMutation.isPending}
                onClick={() => addMemberMutation.mutate()}
                className="h-9 shrink-0 rounded-[8px] bg-[#111113] px-3 text-[12px] font-medium text-white disabled:opacity-50 dark:bg-white dark:text-[#0a0a0a]"
              >
                Add
              </button>
            </div>
          )}

          <DialogFooter>
            <button
              type="button"
              onClick={() => setAccessSpace(null)}
              className="h-8 rounded-[8px] border border-[#e5e7eb] px-3 text-[12.5px] font-medium text-[#374151] dark:border-[#27272c] dark:text-[#d4d4d8]"
            >
              Done
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
