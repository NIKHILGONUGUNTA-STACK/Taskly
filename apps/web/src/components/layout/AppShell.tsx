import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  Analytics01Icon,
  Calendar03Icon,
  Cancel01Icon,
  HashtagIcon,
  Home01Icon,
  InboxDownloadIcon,
  Logout01Icon,
  Menu01Icon,
  Message01Icon,
  Moon01Icon,
  MoreHorizontalCircle01Icon,
  Notification02Icon,
  PlusSignIcon,
  PuzzleIcon,
  Search01Icon,
  Settings01Icon,
  SidebarLeftIcon,
  SparklesIcon,
  Sun01Icon,
  Task01Icon,
  UnfoldMoreIcon,
  UserCircleIcon,
  UserGroupIcon,
  Video01Icon,
  WorkUpdateIcon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import type {
  ChannelDTO,
  ProjectDTO,
  SearchResultDTO,
  TeamDTO,
  WorkspaceMemberDTO,
  WorkspaceMembership,
} from "@taskly/shared";
import { ROLE_LABELS } from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { getSocket } from "@/lib/socket";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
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
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/primitives";
import { UserAvatar } from "@/components/shared";
import { QuickTaskModal } from "@/components/tasks/QuickTaskModal";
import { TaskDetailDrawer } from "@/components/tasks/TaskDetailDrawer";

export interface OutletContextValue {
  openTask: (taskId: string) => void;
  openQuickTask: (defaults?: { projectId?: string; dueDate?: string }) => void;
  openCreateProject: () => void;
  searchQuery: string;
}

function HIcon({
  icon,
  size = 15,
  className,
}: {
  icon: IconSvgElement;
  size?: number;
  className?: string;
}) {
  return <HugeiconsIcon icon={icon} size={size} strokeWidth={1.65} className={className} />;
}

/** Temporary black rounded square brand mark placeholder */
function BrandMark({ onClick }: { onClick?: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Taskly Home"
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-[#0a0a0a] transition hover:opacity-90 dark:bg-white"
    />
  );
}

const ROUTE_TITLES: Record<string, string> = {
  "/app": "Tasks",
  "/app/tasks": "Tasks",
  "/app/inbox": "Inbox",
  "/app/projects": "Projects",
  "/app/calendar": "Calendar",
  "/app/updates": "Updates",
  "/app/chat": "Chat",
  "/app/meetings": "Meetings",
  "/app/teams": "Teams",
  "/app/analytics": "Analytics",
  "/app/integrations": "Integrations",
  "/app/settings": "Settings",
};

export function AppShell() {
  const {
    user,
    workspaces,
    activeWorkspace,
    role,
    onlineUserIds,
    darkMode,
    toggleDarkMode,
    setActiveWorkspaceId,
    refreshSession,
    logout,
    can,
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();

  const [panelOpen, setPanelOpen] = useState(true);
  const [suppressHover, setSuppressHover] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);

  const [wsDialogOpen, setWsDialogOpen] = useState(false);
  const [wsName, setWsName] = useState("");
  const [wsType, setWsType] = useState<"TEAM" | "PERSONAL">("TEAM");
  const [inviteCode, setInviteCode] = useState("");

  const [projOpen, setProjOpen] = useState(false);
  const [pName, setPName] = useState("");
  const [pKey, setPKey] = useState("");
  const [pDesc, setPDesc] = useState("");
  const [pTeam, setPTeam] = useState("");
  const [pColor, setPColor] = useState("#0b6ef6");

  const [chOpen, setChOpen] = useState(false);
  const [chName, setChName] = useState("");
  const [chDesc, setChDesc] = useState("");

  const [dmOpen, setDmOpen] = useState(false);

  const [quickTaskOpen, setQuickTaskOpen] = useState(false);
  const [quickTaskDefaults, setQuickTaskDefaults] = useState<{
    projectId?: string;
    dueDate?: string;
  }>({});
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);

  const wid = activeWorkspace?.workspaceId;
  const isPersonal = activeWorkspace?.type === "PERSONAL";
  const activeProjectParam = new URLSearchParams(location.search).get("project");
  const pageTitle = ROUTE_TITLES[location.pathname] || "Tasks";

  const { data: inboxUnread = [] } = useQuery({
    queryKey: ["inbox", wid, "UNREAD"],
    queryFn: () => api.get<{ id: string }[]>(`/workspaces/${wid}/inbox?filter=UNREAD`),
    enabled: Boolean(wid),
  });
  const unreadCount = inboxUnread.length;

  const { data: projects = [] } = useQuery({
    queryKey: ["projects", wid],
    queryFn: () => api.get<ProjectDTO[]>(`/workspaces/${wid}/projects`),
    enabled: Boolean(wid),
  });

  const { data: teams = [] } = useQuery({
    queryKey: ["teams", wid],
    queryFn: () => api.get<TeamDTO[]>(`/workspaces/${wid}/teams`),
    enabled: Boolean(wid && !isPersonal),
  });

  const { data: channels = [] } = useQuery({
    queryKey: ["channels", wid],
    queryFn: () => api.get<ChannelDTO[]>(`/workspaces/${wid}/channels`),
    enabled: Boolean(wid && !isPersonal),
  });

  const { data: members = [] } = useQuery({
    queryKey: ["members", wid],
    queryFn: () => api.get<WorkspaceMemberDTO[]>(`/workspaces/${wid}/members`),
    enabled: Boolean(wid),
  });

  const { data: searchResults } = useQuery({
    queryKey: ["search", wid, searchQuery],
    queryFn: () =>
      api.get<SearchResultDTO>(
        `/workspaces/${wid}/search?q=${encodeURIComponent(searchQuery)}`
      ),
    enabled: Boolean(wid && globalSearchOpen && searchQuery.trim().length > 0),
  });

  const publicChannels = channels.filter((c) => c.type !== "DM");
  const dmMembers = members.filter((m) => m.userId !== user?.id);

  // Ctrl+K shortcut for global search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setGlobalSearchOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Real-time Socket.IO cache invalidation
  useEffect(() => {
    const sock = getSocket();
    if (!sock || !wid) return;

    const onInbox = (item: { title?: string }) => {
      toast.info(item.title || "New inbox notification");
      qc.invalidateQueries({ queryKey: ["inbox", wid] });
    };
    const onTaskChange = () => {
      qc.invalidateQueries({ queryKey: ["tasks", wid] });
      qc.invalidateQueries({ queryKey: ["projects", wid] });
      qc.invalidateQueries({ queryKey: ["activities", wid] });
      qc.invalidateQueries({ queryKey: ["calendar", wid] });
    };
    const onUpdate = () => {
      qc.invalidateQueries({ queryKey: ["updates", wid] });
    };

    sock.on("inbox:new", onInbox);
    sock.on("task:created", onTaskChange);
    sock.on("task:updated", onTaskChange);
    sock.on("task:deleted", onTaskChange);
    sock.on("update:created", onUpdate);

    return () => {
      sock.off("inbox:new", onInbox);
      sock.off("task:created", onTaskChange);
      sock.off("task:updated", onTaskChange);
      sock.off("task:deleted", onTaskChange);
      sock.off("update:created", onUpdate);
    };
  }, [wid, qc]);

  const createProjectMutation = useMutation({
    mutationFn: () =>
      api.post<ProjectDTO>(`/workspaces/${wid}/projects`, {
        name: pName.trim(),
        key: pKey.trim().toUpperCase(),
        description: pDesc.trim() || undefined,
        color: pColor,
        teamId: pTeam || null,
      }),
    onSuccess: (created) => {
      toast.success(`Project "${created.name}" created`);
      setPName("");
      setPKey("");
      setPDesc("");
      setPTeam("");
      setProjOpen(false);
      qc.invalidateQueries({ queryKey: ["projects", wid] });
      qc.invalidateQueries({ queryKey: ["channels", wid] });
      qc.invalidateQueries({ queryKey: ["activities", wid] });
      navigate(`/app/tasks?project=${created.id}`);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const createChannelMutation = useMutation({
    mutationFn: () =>
      api.post<ChannelDTO>(`/workspaces/${wid}/channels`, {
        name: chName.trim(),
        description: chDesc.trim() || undefined,
        type: "PUBLIC",
      }),
    onSuccess: (created) => {
      toast.success(`#${created.name} created`);
      setChName("");
      setChDesc("");
      setChOpen(false);
      qc.invalidateQueries({ queryKey: ["channels", wid] });
      navigate(`/app/chat?channel=${created.id}`);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  async function openDirectMessage(target: WorkspaceMemberDTO) {
    if (!wid) return;
    try {
      const ch = await api.post<ChannelDTO>(`/workspaces/${wid}/channels`, {
        name: `dm-${target.user.name.split(" ")[0].toLowerCase()}`,
        type: "DM",
        memberIds: [target.userId],
      });
      qc.invalidateQueries({ queryKey: ["channels", wid] });
      setDmOpen(false);
      setMobileOpen(false);
      navigate(`/app/chat?channel=${ch.id}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not open direct message");
    }
  }

  async function handleCreateWorkspace(e: React.FormEvent) {
    e.preventDefault();
    if (!wsName.trim()) return;
    try {
      const created = await api.post<WorkspaceMembership>("/workspaces", {
        name: wsName.trim(),
        type: wsType,
      });
      await refreshSession();
      setActiveWorkspaceId(created.workspaceId);
      setWsName("");
      setWsDialogOpen(false);
      toast.success(`Created workspace "${created.name}"`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create workspace");
    }
  }

  async function handleJoinInvite(e: React.FormEvent) {
    e.preventDefault();
    if (!inviteCode.trim()) return;
    try {
      const res = await api.post<{ workspaceId: string; name: string }>(
        `/workspaces/invites/${inviteCode.trim().toUpperCase()}/accept`
      );
      await refreshSession();
      setActiveWorkspaceId(res.workspaceId);
      setInviteCode("");
      setWsDialogOpen(false);
      toast.success(`Joined "${res.name}"!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Invalid invite code");
    }
  }

  const railCategories: {
    to: string;
    icon: IconSvgElement;
    label: string;
    match: (path: string) => boolean;
  }[] = [
    {
      to: "/app",
      icon: Home01Icon,
      label: "Home & Tasks",
      match: (p) => p === "/app" || p.startsWith("/app/tasks") || p.startsWith("/app/inbox"),
    },
    {
      to: "/app/projects",
      icon: Task01Icon,
      label: "Projects",
      match: (p) => p.startsWith("/app/projects"),
    },
    ...(!isPersonal
      ? [
          {
            to: "/app/teams",
            icon: UserGroupIcon,
            label: "Teams",
            match: (p: string) => p.startsWith("/app/teams") || p.startsWith("/app/chat"),
          },
        ]
      : []),
    {
      to: "/app/calendar",
      icon: Calendar03Icon,
      label: "Calendar",
      match: (p) => p.startsWith("/app/calendar") || p.startsWith("/app/meetings"),
    },
    {
      to: "/app/analytics",
      icon: Analytics01Icon,
      label: "Analytics",
      match: (p) => p.startsWith("/app/analytics"),
    },
    ...(!isPersonal
      ? [
          {
            to: "/app/updates",
            icon: WorkUpdateIcon,
            label: "Daily Updates",
            match: (p: string) => p.startsWith("/app/updates"),
          },
        ]
      : []),
  ];

  const handleTogglePanel = () => {
    if (panelOpen) {
      setSuppressHover(true);
      setPanelOpen(false);
    } else {
      setSuppressHover(false);
      setPanelOpen(true);
    }
  };

  const renderRail = () => (
    <div
      onMouseEnter={() => {
        if (!panelOpen && !suppressHover) setPanelOpen(true);
      }}
      onMouseLeave={() => setSuppressHover(false)}
      className="flex h-full w-[52px] shrink-0 flex-col items-center border-r border-[#e6e7eb] bg-white py-3 dark:border-[#232327] dark:bg-[#0d0d0f]"
    >
      <BrandMark onClick={() => navigate("/app")} />

      <button
        type="button"
        onClick={handleTogglePanel}
        title={panelOpen ? "Collapse sidebar" : "Expand sidebar"}
        aria-label={panelOpen ? "Collapse sidebar" : "Expand sidebar"}
        className="mt-4 flex h-8 w-8 items-center justify-center rounded-[8px] text-[#71717a] transition hover:bg-[#f2f3f5] hover:text-[#0a0a0a] dark:hover:bg-[#1c1c20] dark:hover:text-white"
      >
        <HIcon icon={SidebarLeftIcon} size={16} />
      </button>

      <nav className="mt-3 flex flex-1 flex-col items-center gap-1.5">
        {railCategories.map((c) => {
          const active = c.match(location.pathname);
          return (
            <button
              key={c.to}
              type="button"
              onClick={() => {
                navigate(c.to);
                if (!panelOpen) setPanelOpen(true);
              }}
              title={c.label}
              className={cn(
                "flex h-9 w-9 items-center justify-center rounded-[10px] transition-colors",
                active
                  ? "bg-[#111113] text-white dark:bg-white dark:text-[#0a0a0a]"
                  : "text-[#6b7280] hover:bg-[#f2f3f5] hover:text-[#111827] dark:text-[#7a7a82] dark:hover:bg-[#1b1b20] dark:hover:text-white"
              )}
            >
              <HIcon icon={c.icon} size={16} />
            </button>
          );
        })}
      </nav>

      <div className="flex flex-col items-center gap-1.5 pt-2">
        <NavLink
          to="/app/settings"
          title="Settings"
          className={({ isActive }) =>
            cn(
              "flex h-8 w-8 items-center justify-center rounded-[8px] transition",
              isActive
                ? "bg-[#f2f3f5] text-[#0a0a0a] dark:bg-[#1e1e23] dark:text-white"
                : "text-[#6b7280] hover:bg-[#f2f3f5] hover:text-[#111827] dark:hover:bg-[#1b1b20] dark:hover:text-white"
            )
          }
        >
          <HIcon icon={Settings01Icon} size={16} />
        </NavLink>
        <button
          type="button"
          onClick={async () => {
            await logout();
            navigate("/login");
          }}
          title="Sign out"
          className="flex h-8 w-8 items-center justify-center rounded-[8px] text-[#6b7280] transition hover:bg-[#f2f3f5] hover:text-rose-600 dark:hover:bg-[#1b1b20]"
        >
          <HIcon icon={Logout01Icon} size={16} />
        </button>
      </div>
    </div>
  );

  const renderPanel = (onNavigate?: () => void) => (
    <div className="flex h-full w-[228px] shrink-0 flex-col border-r border-[#e6e7eb] bg-white dark:border-[#232327] dark:bg-[#111114]">
      {/* Workspace Header */}
      <div className="flex h-[54px] shrink-0 items-center justify-between px-3.5">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="flex w-full items-center justify-between rounded-[8px] px-1.5 py-1 text-left transition hover:bg-[#f5f6f8] dark:hover:bg-[#1b1b20]"
            >
              <div className="min-w-0 leading-tight">
                <p className="truncate text-[13.5px] font-semibold tracking-[-0.01em] text-[#0f172a] dark:text-white">
                  {activeWorkspace?.name || "Workspace"}
                </p>
                <p className="truncate text-[10.5px] text-[#8b8f98]">
                  {isPersonal ? "Personal Space" : `${role ? ROLE_LABELS[role] : "Team Plan"}`}
                </p>
              </div>
              <HIcon icon={UnfoldMoreIcon} size={14} className="shrink-0 text-[#9ca3af]" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-56 border-[#e5e7eb] shadow-none" align="start">
            <DropdownMenuLabel>Switch Workspace</DropdownMenuLabel>
            {workspaces.map((w) => (
              <DropdownMenuItem
                key={w.workspaceId}
                onClick={() => {
                  setActiveWorkspaceId(w.workspaceId);
                  qc.invalidateQueries();
                }}
                className="flex items-center justify-between"
              >
                <div className="min-w-0">
                  <p className="truncate text-[12.5px] font-medium">{w.name}</p>
                  <p className="text-[10.5px] text-muted-foreground">
                    {w.type === "PERSONAL" ? "Personal" : `${w.memberCount} members`}
                  </p>
                </div>
                {w.workspaceId === wid && (
                  <span className="h-1.5 w-1.5 rounded-full bg-[#0b6ef6]" />
                )}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setWsDialogOpen(true)}>
              <HIcon icon={PlusSignIcon} size={13} />
              Create or join workspace
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {onNavigate && (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="ml-1 flex h-7 w-7 items-center justify-center rounded-[7px] text-[#71717a]"
          >
            <HIcon icon={Cancel01Icon} size={15} />
          </button>
        )}
      </div>

      {/* Scrollable Sections */}
      <div className="flex-1 overflow-y-auto px-2.5 pb-4 space-y-5">
        {/* Main Menu */}
        <div className="space-y-0.5 pt-1">
          <p className="px-2 pb-1 text-[10.5px] font-medium text-[#8b8f98]">Main Menu</p>
          <NavLink
            to="/app/inbox"
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                "flex h-[32px] items-center justify-between rounded-[8px] px-2 text-[12.5px] transition-colors",
                isActive
                  ? "bg-[#f2f3f5] font-medium text-[#0f172a] dark:bg-[#1d1d21] dark:text-white"
                  : "text-[#52525b] hover:bg-[#f5f6f8] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:bg-[#17171a]"
              )
            }
          >
            <span className="flex items-center gap-2.5">
              <HIcon icon={InboxDownloadIcon} size={15} />
              Inbox
            </span>
            {unreadCount > 0 && (
              <span className="rounded-full bg-[#f1f3f6] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[#374151] dark:bg-[#232329] dark:text-[#e5e5e7]">
                {unreadCount}
              </span>
            )}
          </NavLink>

          <NavLink
            to="/app/inbox?filter=COMMENT"
            onClick={onNavigate}
            className="flex h-[32px] items-center gap-2.5 rounded-[8px] px-2 text-[12.5px] text-[#52525b] transition-colors hover:bg-[#f5f6f8] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:bg-[#17171a]"
          >
            <HIcon icon={Message01Icon} size={15} />
            Assigned Comments
          </NavLink>

          <NavLink
            to="/app/tasks"
            onClick={onNavigate}
            className={() =>
              cn(
                "flex h-[32px] items-center gap-2.5 rounded-[8px] px-2 text-[12.5px] transition-colors",
                location.pathname === "/app" || location.pathname === "/app/tasks"
                  ? "bg-[#f2f3f5] font-medium text-[#0f172a] dark:bg-[#1d1d21] dark:text-white"
                  : "text-[#52525b] hover:bg-[#f5f6f8] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:bg-[#17171a]"
              )
            }
          >
            <HIcon icon={Task01Icon} size={15} />
            My Tasks
          </NavLink>

          <NavLink
            to={isPersonal ? "/app/settings" : "/app/teams"}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                "flex h-[32px] items-center gap-2.5 rounded-[8px] px-2 text-[12.5px] transition-colors",
                isActive
                  ? "bg-[#f2f3f5] font-medium text-[#0f172a] dark:bg-[#1d1d21] dark:text-white"
                  : "text-[#52525b] hover:bg-[#f5f6f8] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:bg-[#17171a]"
              )
            }
          >
            <HIcon icon={Settings01Icon} size={15} />
            {isPersonal ? "Settings" : "Team Settings"}
          </NavLink>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="flex h-[32px] w-full items-center gap-2.5 rounded-[8px] px-2 text-[12.5px] text-[#52525b] transition-colors hover:bg-[#f5f6f8] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:bg-[#17171a]"
              >
                <HIcon icon={MoreHorizontalCircle01Icon} size={15} />
                More
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-48 border-[#e5e7eb] shadow-none" align="start">
              <DropdownMenuItem onClick={() => navigate("/app/calendar")}>
                <HIcon icon={Calendar03Icon} size={14} /> Calendar
              </DropdownMenuItem>
              {!isPersonal && (
                <DropdownMenuItem onClick={() => navigate("/app/meetings")}>
                  <HIcon icon={Video01Icon} size={14} /> Meetings
                </DropdownMenuItem>
              )}
              {!isPersonal && (
                <DropdownMenuItem onClick={() => navigate("/app/updates")}>
                  <HIcon icon={WorkUpdateIcon} size={14} /> Daily Updates
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={() => navigate("/app/analytics")}>
                <HIcon icon={Analytics01Icon} size={14} /> Analytics
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => navigate("/app/integrations")}>
                <HIcon icon={PuzzleIcon} size={14} /> Integrations
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Work Spaces (Live PostgreSQL Projects) */}
        <div className="space-y-0.5">
          <div className="flex items-center justify-between px-2 pb-1">
            <span className="text-[10.5px] font-medium text-[#8b8f98]">Work Spaces</span>
            {can("projects:manage") && (
              <button
                type="button"
                onClick={() => setProjOpen(true)}
                title="New Space / Project"
                className="flex h-[18px] w-[18px] items-center justify-center rounded-[5px] bg-[#0b6ef6] text-white transition hover:bg-[#095bd1]"
              >
                <HIcon icon={PlusSignIcon} size={11} />
              </button>
            )}
          </div>
          {projects.map((p) => {
            const active = activeProjectParam === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  navigate(`/app/tasks?project=${p.id}`);
                  onNavigate?.();
                }}
                className={cn(
                  "flex h-[32px] w-full items-center justify-between gap-2 rounded-[8px] px-2 text-left text-[12.5px] transition-colors",
                  active
                    ? "bg-[#f2f3f5] font-medium text-[#0f172a] dark:bg-[#1d1d21] dark:text-white"
                    : "text-[#374151] hover:bg-[#f5f6f8] dark:text-[#d4d4d8] dark:hover:bg-[#17171a]"
                )}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] text-[9px] font-bold text-white"
                    style={{ backgroundColor: p.color }}
                  >
                    {p.key.slice(0, 1)}
                  </span>
                  <span className="truncate">{p.name}</span>
                </span>
                <span className="text-[10.5px] tabular-nums text-[#9ca3af]">{p.taskCount}</span>
              </button>
            );
          })}
          {can("projects:manage") && (
            <button
              type="button"
              onClick={() => setProjOpen(true)}
              className="flex h-[30px] w-full items-center gap-2 rounded-[8px] px-2 text-[12px] text-[#8b8f98] transition hover:bg-[#f5f6f8] hover:text-[#111827] dark:hover:bg-[#17171a]"
            >
              <HIcon icon={PlusSignIcon} size={13} />
              New Space
            </button>
          )}
        </div>

        {/* Channels (Live PostgreSQL Channels — Team Mode) */}
        {!isPersonal && (
          <div className="space-y-0.5">
            <p className="px-2 pb-1 text-[10.5px] font-medium text-[#8b8f98]">Channels</p>
            {publicChannels.map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => {
                  navigate(`/app/chat?channel=${ch.id}`);
                  onNavigate?.();
                }}
                className="flex h-[30px] w-full items-center gap-2 rounded-[8px] px-2 text-left text-[12.5px] text-[#52525b] transition hover:bg-[#f5f6f8] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:bg-[#17171a]"
              >
                <HIcon icon={HashtagIcon} size={13} className="shrink-0 text-[#9ca3af]" />
                <span className="truncate">{ch.name}</span>
              </button>
            ))}
            {can("chat:send") && (
              <button
                type="button"
                onClick={() => setChOpen(true)}
                className="flex h-[30px] w-full items-center gap-2 rounded-[8px] px-2 text-[12px] text-[#8b8f98] transition hover:bg-[#f5f6f8] hover:text-[#111827] dark:hover:bg-[#17171a]"
              >
                <HIcon icon={PlusSignIcon} size={13} />
                Add Channel
              </button>
            )}
          </div>
        )}

        {/* Direct Messages (Live Workspace Members — Team Mode) */}
        {!isPersonal && (
          <div className="space-y-0.5">
            <p className="px-2 pb-1 text-[10.5px] font-medium text-[#8b8f98]">Direct Messages</p>
            {dmMembers.slice(0, 5).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => openDirectMessage(m)}
                className="flex h-[32px] w-full items-center gap-2 rounded-[8px] px-2 text-left text-[12px] text-[#374151] transition hover:bg-[#f5f6f8] dark:text-[#d4d4d8] dark:hover:bg-[#17171a]"
              >
                <UserAvatar
                  user={m.user}
                  size="xs"
                  online={onlineUserIds.includes(m.userId)}
                />
                <span className="truncate">{m.user.email}</span>
              </button>
            ))}
            {can("chat:send") && dmMembers.length > 0 && (
              <button
                type="button"
                onClick={() => setDmOpen(true)}
                className="flex h-[30px] w-full items-center gap-2 rounded-[8px] px-2 text-[12px] text-[#8b8f98] transition hover:bg-[#f5f6f8] hover:text-[#111827] dark:hover:bg-[#17171a]"
              >
                <HIcon icon={PlusSignIcon} size={13} />
                New Message
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex h-screen overflow-hidden bg-white font-sans text-[#0f172a] dark:bg-[#0f0f12] dark:text-[#f4f4f5]">
      {/* Desktop Dual-Rail Sidebar */}
      <aside className="hidden h-full shrink-0 lg:flex">
        {renderRail()}
        <div
          className={cn(
            "h-full overflow-hidden transition-[width] duration-200 ease-out",
            panelOpen ? "w-[228px]" : "w-0"
          )}
        >
          {panelOpen && renderPanel()}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/25" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 flex h-full">
            {renderRail()}
            {renderPanel(() => setMobileOpen(false))}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Crisp Minimal Topbar matching screenshot */}
        <header className="flex h-[54px] shrink-0 items-center justify-between gap-3 border-b border-[#e6e7eb] bg-white px-4 lg:px-6 dark:border-[#232327] dark:bg-[#0f0f12]">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              className="flex h-8 w-8 items-center justify-center rounded-[8px] border border-[#e5e7eb] text-[#52525b] lg:hidden dark:border-[#27272c]"
            >
              <HIcon icon={Menu01Icon} size={15} />
            </button>
            <span className="text-[13.5px] font-medium text-[#52525b] dark:text-[#a1a1aa]">
              {pageTitle}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Search Pill */}
            <div className="relative hidden w-60 sm:block lg:w-72">
              <HIcon
                icon={Search01Icon}
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#9ca3af]"
              />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && searchQuery.trim()) setGlobalSearchOpen(true);
                }}
                placeholder="Search"
                className="h-8 w-full rounded-full border border-[#e5e7eb] bg-[#fafafa] pl-8 pr-3 text-[12.5px] text-[#0f172a] outline-none transition placeholder:text-[#9ca3af] hover:border-[#d1d5db] focus:border-[#a1a1aa] focus:ring-1 focus:ring-[#a1a1aa]/30 dark:border-[#27272c] dark:bg-[#17171b] dark:text-white dark:focus:border-[#52525b]"
              />
            </div>

            <button
              type="button"
              onClick={toggleDarkMode}
              title={darkMode ? "Light mode" : "Dark mode"}
              className="flex h-8 w-8 items-center justify-center rounded-full text-[#52525b] transition hover:bg-[#f2f3f5] dark:text-[#a1a1aa] dark:hover:bg-[#1c1c20]"
            >
              <HIcon icon={darkMode ? Sun01Icon : Moon01Icon} size={16} />
            </button>

            <button
              type="button"
              onClick={() => navigate("/app/analytics")}
              title="Insights"
              className="hidden h-8 w-8 items-center justify-center rounded-full text-[#52525b] transition hover:bg-[#f2f3f5] sm:flex dark:text-[#a1a1aa] dark:hover:bg-[#1c1c20]"
            >
              <HIcon icon={SparklesIcon} size={16} />
            </button>

            {!isPersonal && (
              <button
                type="button"
                onClick={() => navigate("/app/meetings")}
                title="Meetings"
                className="flex h-8 w-8 items-center justify-center rounded-full text-[#52525b] transition hover:bg-[#f2f3f5] dark:text-[#a1a1aa] dark:hover:bg-[#1c1c20]"
              >
                <HIcon icon={Video01Icon} size={16} />
              </button>
            )}

            <button
              type="button"
              onClick={() => navigate("/app/inbox")}
              title="Notifications"
              className="relative flex h-8 w-8 items-center justify-center rounded-full text-[#52525b] transition hover:bg-[#f2f3f5] dark:text-[#a1a1aa] dark:hover:bg-[#1c1c20]"
            >
              <HIcon icon={Notification02Icon} size={16} />
              {unreadCount > 0 && (
                <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#ef4444] px-1 text-[9.5px] font-bold leading-none text-white">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              )}
            </button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="flex items-center gap-1 rounded-full p-0.5 transition hover:bg-[#f2f3f5] dark:hover:bg-[#1c1c20]"
                >
                  <UserAvatar user={user} size="sm" online />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52 border-[#e5e7eb] shadow-none">
                <DropdownMenuLabel>
                  <p className="text-[12.5px] font-semibold text-foreground">{user?.name}</p>
                  <p className="truncate text-[11px] font-normal text-muted-foreground">
                    {user?.email}
                  </p>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => navigate("/app/settings")}>
                  <HIcon icon={UserCircleIcon} size={14} /> Profile &amp; Security
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate("/app/settings")}>
                  <HIcon icon={Settings01Icon} size={14} /> Settings
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={async () => {
                    await logout();
                    navigate("/login");
                  }}
                  className="text-rose-600 focus:text-rose-600"
                >
                  <HIcon icon={Logout01Icon} size={14} /> Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto bg-white px-5 py-5 lg:px-7 dark:bg-[#0f0f12]">
          <Outlet
            context={
              {
                openTask: (taskId: string) => setSelectedTaskId(taskId),
                openQuickTask: (defaults = {}) => {
                  setQuickTaskDefaults(defaults);
                  setQuickTaskOpen(true);
                },
                openCreateProject: () => setProjOpen(true),
                searchQuery,
              } satisfies OutletContextValue
            }
          />
        </main>
      </div>

      {/* Global Search Modal */}
      <Dialog open={globalSearchOpen} onOpenChange={setGlobalSearchOpen}>
        <DialogContent className="max-w-xl gap-0 overflow-hidden border-[#e5e7eb] p-0 shadow-none">
          <div className="flex items-center border-b border-[#e5e7eb] px-4 dark:border-[#27272c]">
            <HIcon icon={Search01Icon} size={15} className="text-[#8b8f98]" />
            <input
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tasks, projects, teammates, meetings, chat..."
              className="h-12 w-full bg-transparent px-3 text-[13.5px] outline-none placeholder:text-[#9ca3af]"
            />
          </div>
          <div className="max-h-96 space-y-3 overflow-y-auto p-3">
            {!searchQuery.trim() && (
              <p className="py-8 text-center text-xs text-muted-foreground">
                Type to search across {activeWorkspace?.name}.
              </p>
            )}
            {searchResults && (
              <>
                {searchResults.tasks.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setGlobalSearchOpen(false);
                      setSelectedTaskId(t.id);
                    }}
                    className="flex w-full items-center justify-between rounded-[8px] px-3 py-2 text-left text-[13px] hover:bg-muted"
                  >
                    <span className="truncate">
                      <span className="mr-2 font-mono text-xs text-[#0b6ef6]">{t.code}</span>
                      {t.title}
                    </span>
                    <span className="ml-2 text-xs text-muted-foreground">{t.projectName}</span>
                  </button>
                ))}
                {searchResults.projects.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setGlobalSearchOpen(false);
                      navigate(`/app/tasks?project=${p.id}`);
                    }}
                    className="flex w-full items-center gap-2 rounded-[8px] px-3 py-2 text-left text-[13px] hover:bg-muted"
                  >
                    <span className="h-2.5 w-2.5 rounded-[4px]" style={{ backgroundColor: p.color }} />
                    <span className="font-medium">{p.name}</span>
                  </button>
                ))}
                {searchResults.tasks.length === 0 && searchResults.projects.length === 0 && (
                  <p className="py-6 text-center text-xs text-muted-foreground">
                    No results for &ldquo;{searchQuery}&rdquo;.
                  </p>
                )}
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Create Project / Space Modal */}
      <Dialog open={projOpen} onOpenChange={setProjOpen}>
        <DialogContent className="border-[#e5e7eb] shadow-none">
          <DialogHeader>
            <DialogTitle>New Project Space</DialogTitle>
            <DialogDescription>
              Creates a project board, list, calendar, timeline, and linked chat channel.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (pName.trim() && pKey.trim()) createProjectMutation.mutate();
            }}
            className="space-y-3.5"
          >
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <Label>Project Name</Label>
                <Input
                  value={pName}
                  onChange={(e) => {
                    setPName(e.target.value);
                    if (!pKey) {
                      setPKey(
                        e.target.value
                          .replace(/[^a-zA-Z0-9]/g, "")
                          .slice(0, 3)
                          .toUpperCase()
                      );
                    }
                  }}
                  placeholder="Design Tasks"
                  className="mt-1.5"
                  required
                />
              </div>
              <div>
                <Label>Key</Label>
                <Input
                  value={pKey}
                  onChange={(e) => setPKey(e.target.value.toUpperCase().slice(0, 6))}
                  placeholder="DES"
                  className="mt-1.5"
                  required
                />
              </div>
            </div>
            <div>
              <Label>Description</Label>
              <Textarea
                value={pDesc}
                onChange={(e) => setPDesc(e.target.value)}
                placeholder="Manage tasks, owners, timelines, and deliverables."
                className="mt-1.5"
              />
            </div>
            {teams.length > 0 && (
              <div>
                <Label>Team (optional)</Label>
                <Select value={pTeam} onValueChange={setPTeam}>
                  <SelectTrigger className="mt-1.5">
                    <SelectValue placeholder="No team" />
                  </SelectTrigger>
                  <SelectContent>
                    {teams.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="flex items-center gap-2">
              {["#0b6ef6", "#10b981", "#6366f1", "#f59e0b", "#ef4444", "#0a0a0a"].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setPColor(c)}
                  className={cn(
                    "h-6 w-6 rounded-full transition",
                    pColor === c && "ring-2 ring-[#a1a1aa] ring-offset-2"
                  )}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setProjOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={createProjectMutation.isPending}
                className="bg-[#0b6ef6] text-white hover:bg-[#095bd1]"
              >
                {createProjectMutation.isPending ? "Creating..." : "Create Project"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Create Channel Modal */}
      <Dialog open={chOpen} onOpenChange={setChOpen}>
        <DialogContent className="border-[#e5e7eb] shadow-none">
          <DialogHeader>
            <DialogTitle>Add Channel</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (chName.trim()) createChannelMutation.mutate();
            }}
            className="space-y-3"
          >
            <div>
              <Label>Channel name</Label>
              <Input
                value={chName}
                onChange={(e) => setChName(e.target.value)}
                placeholder="design-updates"
                className="mt-1.5"
                required
              />
            </div>
            <div>
              <Label>Description (optional)</Label>
              <Input
                value={chDesc}
                onChange={(e) => setChDesc(e.target.value)}
                placeholder="What is this channel about?"
                className="mt-1.5"
              />
            </div>
            <DialogFooter>
              <Button type="submit" disabled={createChannelMutation.isPending}>
                Create Channel
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Start DM Modal */}
      <Dialog open={dmOpen} onOpenChange={setDmOpen}>
        <DialogContent className="max-w-sm border-[#e5e7eb] shadow-none">
          <DialogHeader>
            <DialogTitle>New Direct Message</DialogTitle>
            <DialogDescription>Select a teammate to start or resume a 1:1 chat.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            {dmMembers.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => openDirectMessage(m)}
                className="flex w-full items-center gap-3 rounded-[9px] px-3 py-2 text-left text-sm transition hover:bg-muted"
              >
                <UserAvatar user={m.user} size="sm" online={onlineUserIds.includes(m.userId)} />
                <div className="min-w-0">
                  <p className="truncate font-medium">{m.user.name}</p>
                  <p className="truncate text-xs text-muted-foreground">{m.user.email}</p>
                </div>
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {/* Create / Join Workspace Modal */}
      <Dialog open={wsDialogOpen} onOpenChange={setWsDialogOpen}>
        <DialogContent className="border-[#e5e7eb] shadow-none">
          <DialogHeader>
            <DialogTitle>Create or Join Workspace</DialogTitle>
            <DialogDescription>
              Run a private personal space or collaborate with a full team.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateWorkspace} className="space-y-3">
            <div>
              <Label>Workspace name</Label>
              <Input
                value={wsName}
                onChange={(e) => setWsName(e.target.value)}
                placeholder="Workspace name"
                className="mt-1.5"
              />
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant={wsType === "TEAM" ? "default" : "outline"}
                onClick={() => setWsType("TEAM")}
              >
                Team Workspace
              </Button>
              <Button
                type="button"
                size="sm"
                variant={wsType === "PERSONAL" ? "default" : "outline"}
                onClick={() => setWsType("PERSONAL")}
              >
                Personal Space
              </Button>
            </div>
            <DialogFooter>
              <Button type="submit" disabled={!wsName.trim()}>
                Create Workspace
              </Button>
            </DialogFooter>
          </form>
          <div className="border-t pt-4">
            <form onSubmit={handleJoinInvite} className="space-y-2">
              <Label>Join with invite code</Label>
              <div className="flex gap-2">
                <Input
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  placeholder="Enter invite code"
                />
                <Button type="submit" variant="secondary" disabled={!inviteCode.trim()}>
                  Join
                </Button>
              </div>
            </form>
          </div>
        </DialogContent>
      </Dialog>

      <QuickTaskModal
        open={quickTaskOpen}
        onOpenChange={setQuickTaskOpen}
        defaultProjectId={quickTaskDefaults.projectId}
        defaultDueDate={quickTaskDefaults.dueDate}
      />
      <TaskDetailDrawer taskId={selectedTaskId} onClose={() => setSelectedTaskId(null)} />
    </div>
  );
}
