import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  Analytics01Icon,
  ArrowDown01Icon,
  ArrowRight01Icon,
  Calendar03Icon,
  Cancel01Icon,
  CommandIcon,
  HelpCircleIcon,
  Home01Icon,
  InboxDownloadIcon,
  Layers01Icon,
  Logout01Icon,
  Menu01Icon,
  Message01Icon,
  Moon01Icon,
  PlusSignIcon,
  PuzzleIcon,
  Search01Icon,
  Settings01Icon,
  SidebarLeftIcon,
  Sun01Icon,
  Task01Icon,
  UnfoldMoreIcon,
  UserCircleIcon,
  UserGroupIcon,
  Video01Icon,
  WorkUpdateIcon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import type { ProjectDTO, SearchResultDTO, WorkspaceMembership } from "@taskly/shared";
import { ROLE_LABELS } from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { getSocket } from "@/lib/socket";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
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
} from "@/components/ui/primitives";
import { UserAvatar } from "@/components/shared";
import { QuickTaskModal } from "@/components/tasks/QuickTaskModal";
import { TaskDetailDrawer } from "@/components/tasks/TaskDetailDrawer";

export interface OutletContextValue {
  openTask: (taskId: string) => void;
  openQuickTask: (defaults?: { projectId?: string; dueDate?: string }) => void;
}

interface SidebarLinkItem {
  to: string;
  label: string;
  icon: IconSvgElement;
  end?: boolean;
  badge?: number | string;
  action?: () => void;
}

function HIcon({
  icon,
  size = 16,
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

function CollapsibleSection({
  label,
  open,
  onToggle,
  onAdd,
  children,
}: {
  label: string;
  open: boolean;
  onToggle: () => void;
  onAdd?: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="pt-3">
      <div className="mb-1 flex items-center justify-between px-2">
        <button
          type="button"
          onClick={onToggle}
          className="flex items-center gap-1.5 text-[10.5px] font-medium uppercase tracking-[0.06em] text-[#8b8f98] transition hover:text-[#111827] dark:text-[#73737a] dark:hover:text-[#e5e5e7]"
        >
          <HIcon
            icon={open ? ArrowDown01Icon : ArrowRight01Icon}
            size={12}
            className="text-[#a0a4ac]"
          />
          {label}
        </button>
        {onAdd && (
          <button
            type="button"
            onClick={onAdd}
            title={`Add to ${label.toLowerCase()}`}
            className="flex h-5 w-5 items-center justify-center rounded-md text-[#9ca3af] transition hover:bg-[#f2f3f5] hover:text-[#111827] dark:hover:bg-[#1c1c20] dark:hover:text-white"
          >
            <HIcon icon={PlusSignIcon} size={13} />
          </button>
        )}
      </div>
      {open && <div className="space-y-0.5">{children}</div>}
    </div>
  );
}

function PanelNavRow({
  item,
  onNavigate,
}: {
  item: SidebarLinkItem;
  onNavigate?: () => void;
}) {
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          "group flex h-8 w-full items-center justify-between rounded-[8px] px-2.5 text-[13px] transition-colors",
          isActive
            ? "bg-[#f2f3f5] font-medium text-[#0a0a0a] dark:bg-[#1d1d21] dark:text-white"
            : "font-normal text-[#52525b] hover:bg-[#f5f6f8] hover:text-[#0a0a0a] dark:text-[#a1a1aa] dark:hover:bg-[#17171a] dark:hover:text-white"
        )
      }
    >
      {({ isActive }) => (
        <>
          <span className="flex min-w-0 items-center gap-2.5">
            <HIcon
              icon={item.icon}
              size={15}
              className={cn(
                "shrink-0",
                isActive
                  ? "text-[#0a0a0a] dark:text-white"
                  : "text-[#71717a] group-hover:text-[#0a0a0a] dark:text-[#71717a] dark:group-hover:text-white"
              )}
            />
            <span className="truncate">{item.label}</span>
          </span>
          {item.action ? (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                item.action?.();
              }}
              className="flex h-5 w-5 items-center justify-center rounded-md text-[#9ca3af] transition hover:bg-[#e5e7eb] hover:text-[#0a0a0a] dark:hover:bg-[#2c2c32] dark:hover:text-white"
            >
              <HIcon icon={PlusSignIcon} size={13} />
            </button>
          ) : item.badge !== undefined && Number(item.badge) > 0 ? (
            <span className="text-[11px] font-medium tabular-nums text-[#71717a] underline decoration-[#d4d4d8] underline-offset-2 dark:text-[#a1a1aa] dark:decoration-[#3f3f46]">
              {item.badge}
            </span>
          ) : null}
        </>
      )}
    </NavLink>
  );
}

export function AppShell() {
  const {
    user,
    workspaces,
    activeWorkspace,
    role,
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
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [wsDialogOpen, setWsDialogOpen] = useState(false);
  const [wsName, setWsName] = useState("");
  const [wsType, setWsType] = useState<"TEAM" | "PERSONAL">("TEAM");
  const [inviteCode, setInviteCode] = useState("");
  const [quickTaskOpen, setQuickTaskOpen] = useState(false);
  const [quickTaskDefaults, setQuickTaskDefaults] = useState<{
    projectId?: string;
    dueDate?: string;
  }>({});
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);

  const [openGroups, setOpenGroups] = useState({
    workspace: true,
    team: true,
    projects: true,
    insights: true,
  });

  const toggleGroup = (k: keyof typeof openGroups) =>
    setOpenGroups((prev) => ({ ...prev, [k]: !prev[k] }));

  const wid = activeWorkspace?.workspaceId;
  const isPersonal = activeWorkspace?.type === "PERSONAL";

  const { data: inboxItems = [] } = useQuery({
    queryKey: ["inbox", wid, "UNREAD"],
    queryFn: () => api.get<{ id: string }[]>(`/workspaces/${wid}/inbox?filter=UNREAD`),
    enabled: Boolean(wid),
  });
  const unreadCount = inboxItems.length;

  const { data: projects = [] } = useQuery({
    queryKey: ["projects", wid],
    queryFn: () => api.get<ProjectDTO[]>(`/workspaces/${wid}/projects`),
    enabled: Boolean(wid),
  });

  const { data: searchResults } = useQuery({
    queryKey: ["search", wid, searchQuery],
    queryFn: () =>
      api.get<SearchResultDTO>(
        `/workspaces/${wid}/search?q=${encodeURIComponent(searchQuery)}`
      ),
    enabled: Boolean(wid && searchOpen && searchQuery.trim().length > 0),
  });

  // Ctrl+K / Cmd+K global command search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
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

  const railItems: { to: string; icon: IconSvgElement; label: string; end?: boolean; dot?: boolean }[] = [
    { to: "/app", icon: Home01Icon, label: "Home", end: true },
    { to: "/app/inbox", icon: InboxDownloadIcon, label: "Inbox", dot: unreadCount > 0 },
    { to: "/app/tasks", icon: Task01Icon, label: "My Tasks" },
    { to: "/app/calendar", icon: Calendar03Icon, label: "Calendar" },
    { to: "/app/projects", icon: Layers01Icon, label: "Projects" },
    ...(!isPersonal
      ? [
          { to: "/app/chat", icon: Message01Icon, label: "Chat" },
          { to: "/app/meetings", icon: Video01Icon, label: "Meetings" },
          { to: "/app/teams", icon: UserGroupIcon, label: "Teams" },
        ]
      : []),
    { to: "/app/analytics", icon: Analytics01Icon, label: "Analytics" },
    { to: "/app/integrations", icon: PuzzleIcon, label: "Integrations" },
  ];

  const primaryLinks: SidebarLinkItem[] = [
    { to: "/app", label: "Home", icon: Home01Icon, end: true },
    ...(!isPersonal
      ? [{ to: "/app/updates", label: "Updates", icon: WorkUpdateIcon }]
      : []),
    { to: "/app/inbox", label: "Inbox", icon: InboxDownloadIcon, badge: unreadCount },
    {
      to: "/app/tasks",
      label: "My tasks",
      icon: Task01Icon,
      action: can("tasks:create")
        ? () => {
            setQuickTaskDefaults({});
            setQuickTaskOpen(true);
          }
        : undefined,
    },
    { to: "/app/calendar", label: "Calendar", icon: Calendar03Icon },
  ];

  const workspaceLinks: SidebarLinkItem[] = [
    { to: "/app/projects", label: "Projects", icon: Layers01Icon },
  ];

  const teamLinks: SidebarLinkItem[] = [
    { to: "/app/chat", label: "Chat", icon: Message01Icon },
    { to: "/app/meetings", label: "Meetings", icon: Video01Icon },
    {
      to: "/app/teams",
      label: "Teams",
      icon: UserGroupIcon,
      badge: activeWorkspace?.memberCount,
    },
  ];

  const insightLinks: SidebarLinkItem[] = [
    { to: "/app/analytics", label: "Analytics", icon: Analytics01Icon },
    { to: "/app/integrations", label: "Integrations", icon: PuzzleIcon },
  ];

  const renderIconRail = () => (
    <div className="flex h-full w-[52px] shrink-0 flex-col items-center border-r border-[#e5e7eb] bg-white py-3 dark:border-[#232327] dark:bg-[#0d0d0f]">
      <BrandMark onClick={() => navigate("/app")} />

      <button
        type="button"
        onClick={() => setSearchOpen(true)}
        title="Search (Ctrl+K)"
        className="mt-3 flex h-8 w-8 items-center justify-center rounded-[8px] text-[#71717a] transition hover:bg-[#f2f3f5] hover:text-[#0a0a0a] dark:hover:bg-[#1c1c20] dark:hover:text-white"
      >
        <HIcon icon={Search01Icon} size={16} />
      </button>

      {!panelOpen && (
        <button
          type="button"
          onClick={() => setPanelOpen(true)}
          title="Expand sidebar"
          className="mt-1 hidden h-8 w-8 items-center justify-center rounded-[8px] text-[#71717a] transition hover:bg-[#f2f3f5] hover:text-[#0a0a0a] lg:flex dark:hover:bg-[#1c1c20] dark:hover:text-white"
        >
          <HIcon icon={SidebarLeftIcon} size={16} />
        </button>
      )}

      <div className="my-2.5 h-px w-6 bg-[#eceef1] dark:bg-[#232327]" />

      <nav className="flex flex-1 flex-col items-center gap-1 overflow-y-auto px-1">
        {railItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            title={item.label}
            className={({ isActive }) =>
              cn(
                "relative flex h-8 w-8 items-center justify-center rounded-[8px] transition-colors",
                isActive
                  ? "bg-[#f2f3f5] text-[#0a0a0a] dark:bg-[#1f1f24] dark:text-white"
                  : "text-[#71717a] hover:bg-[#f5f6f8] hover:text-[#0a0a0a] dark:text-[#7a7a82] dark:hover:bg-[#17171a] dark:hover:text-white"
              )
            }
          >
            <HIcon icon={item.icon} size={16} />
            {item.dot && (
              <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[#3844e1]" />
            )}
          </NavLink>
        ))}

        {projects.length > 0 && (
          <>
            <div className="my-2 h-px w-6 bg-[#eceef1] dark:bg-[#232327]" />
            <div className="flex flex-col items-center gap-1.5">
              {projects.slice(0, 5).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  title={p.name}
                  onClick={() => navigate(`/app/projects?project=${p.id}`)}
                  className="flex h-6 w-6 items-center justify-center rounded-[6px] text-[10px] font-bold text-white transition hover:opacity-85"
                  style={{ backgroundColor: p.color }}
                >
                  {p.key.slice(0, 1)}
                </button>
              ))}
            </div>
          </>
        )}
      </nav>

      <div className="mt-2 flex flex-col items-center gap-1 pt-2">
        <button
          type="button"
          onClick={toggleDarkMode}
          title={darkMode ? "Light mode" : "Dark mode"}
          className="flex h-8 w-8 items-center justify-center rounded-[8px] text-[#71717a] transition hover:bg-[#f2f3f5] hover:text-[#0a0a0a] dark:hover:bg-[#1c1c20] dark:hover:text-white"
        >
          <HIcon icon={darkMode ? Sun01Icon : Moon01Icon} size={16} />
        </button>

        <NavLink
          to="/app/settings"
          title="Settings"
          className={({ isActive }) =>
            cn(
              "flex h-8 w-8 items-center justify-center rounded-[8px] transition",
              isActive
                ? "bg-[#f2f3f5] text-[#0a0a0a] dark:bg-[#1f1f24] dark:text-white"
                : "text-[#71717a] hover:bg-[#f5f6f8] hover:text-[#0a0a0a] dark:hover:bg-[#17171a] dark:hover:text-white"
            )
          }
        >
          <HIcon icon={Settings01Icon} size={16} />
        </NavLink>

        <button
          type="button"
          onClick={() => toast.info("Shortcuts: Ctrl+K to search anywhere in Taskly.")}
          title="Help & shortcuts"
          className="flex h-8 w-8 items-center justify-center rounded-[8px] text-[#71717a] transition hover:bg-[#f2f3f5] hover:text-[#0a0a0a] dark:hover:bg-[#1c1c20] dark:hover:text-white"
        >
          <HIcon icon={HelpCircleIcon} size={16} />
        </button>

        <div className="mt-1">
          <UserAvatar user={user} size="xs" />
        </div>
      </div>
    </div>
  );

  const renderContextPanel = (onNavigate?: () => void) => (
    <div className="flex h-full w-[244px] shrink-0 flex-col border-r border-[#e5e7eb] bg-white dark:border-[#232327] dark:bg-[#111114]">
      {/* Header: Workspace Switcher + Collapse Toggle */}
      <div className="flex h-[54px] shrink-0 items-center justify-between gap-2 px-3.5">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="flex min-w-0 items-center gap-2 rounded-[8px] px-1.5 py-1 text-left transition hover:bg-[#f5f6f8] dark:hover:bg-[#1c1c20]"
            >
              <span
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] text-[10px] font-bold text-white"
                style={{
                  background: isPersonal
                    ? "#0a0a0a"
                    : "linear-gradient(135deg, #3844e1 0%, #6366f1 100%)",
                }}
              >
                {(activeWorkspace?.name || "T").slice(0, 1).toUpperCase()}
              </span>
              <span className="truncate text-[13.5px] font-semibold tracking-[-0.01em] text-[#0a0a0a] dark:text-white">
                {activeWorkspace?.name || "Workspace"}
              </span>
              <HIcon
                icon={UnfoldMoreIcon}
                size={13}
                className="shrink-0 text-[#9ca3af]"
              />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-60 shadow-none border-[#e5e7eb]" align="start">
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
                  <p className="truncate text-[13px] font-medium">{w.name}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {w.type === "PERSONAL" ? "Personal" : `${w.memberCount} members`} · {ROLE_LABELS[w.role]}
                  </p>
                </div>
                {w.workspaceId === wid && (
                  <span className="h-1.5 w-1.5 rounded-full bg-[#3844e1]" />
                )}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setWsDialogOpen(true)}>
              <HIcon icon={PlusSignIcon} size={14} />
              Create or join workspace
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <button
          type="button"
          onClick={() => (onNavigate ? setMobileOpen(false) : setPanelOpen(false))}
          title="Collapse sidebar"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] text-[#8b8f98] transition hover:bg-[#f2f3f5] hover:text-[#0a0a0a] dark:hover:bg-[#1c1c20] dark:hover:text-white"
        >
          <HIcon icon={onNavigate ? Cancel01Icon : SidebarLeftIcon} size={15} />
        </button>
      </div>

      {/* Command Search Pill */}
      <div className="px-3 pb-3">
        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          className="flex h-8 w-full items-center justify-between rounded-[8px] border border-[#e5e7eb] bg-[#fafafa] px-2.5 text-[12.5px] text-[#8b8f98] transition hover:border-[#d1d5db] dark:border-[#27272c] dark:bg-[#17171b] dark:text-[#7a7a82]"
        >
          <span className="flex items-center gap-2">
            <HIcon icon={CommandIcon} size={13} />
            Command
          </span>
          <kbd className="rounded-[4px] border border-[#e5e7eb] bg-white px-1.5 py-0.5 text-[10px] font-medium leading-none text-[#8b8f98] dark:border-[#2f2f36] dark:bg-[#111114]">
            ⌘K
          </kbd>
        </button>
      </div>

      {/* Scrollable Navigation */}
      <div className="flex-1 overflow-y-auto px-2.5 pb-3">
        <div className="space-y-0.5">
          {primaryLinks.map((item) => (
            <PanelNavRow key={item.label} item={item} onNavigate={onNavigate} />
          ))}
        </div>

        <div className="my-3 h-px bg-[#f0f1f3] dark:bg-[#202025]" />

        <CollapsibleSection
          label="Workspace"
          open={openGroups.workspace}
          onToggle={() => toggleGroup("workspace")}
          onAdd={() => navigate("/app/projects")}
        >
          {workspaceLinks.map((item) => (
            <PanelNavRow key={item.label} item={item} onNavigate={onNavigate} />
          ))}
        </CollapsibleSection>

        {!isPersonal && (
          <CollapsibleSection
            label="Team"
            open={openGroups.team}
            onToggle={() => toggleGroup("team")}
          >
            {teamLinks.map((item) => (
              <PanelNavRow key={item.label} item={item} onNavigate={onNavigate} />
            ))}
          </CollapsibleSection>
        )}

        <CollapsibleSection
          label="Projects"
          open={openGroups.projects}
          onToggle={() => toggleGroup("projects")}
          onAdd={() => navigate("/app/projects")}
        >
          {projects.map((p) => {
            const active =
              location.pathname === "/app/projects" &&
              new URLSearchParams(location.search).get("project") === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  navigate(`/app/projects?project=${p.id}`);
                  onNavigate?.();
                }}
                className={cn(
                  "flex h-8 w-full items-center justify-between rounded-[8px] px-2.5 text-[13px] transition-colors",
                  active
                    ? "bg-[#f2f3f5] font-medium text-[#0a0a0a] dark:bg-[#1d1d21] dark:text-white"
                    : "font-normal text-[#52525b] hover:bg-[#f5f6f8] hover:text-[#0a0a0a] dark:text-[#a1a1aa] dark:hover:bg-[#17171a] dark:hover:text-white"
                )}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] text-[9.5px] font-bold text-white"
                    style={{ backgroundColor: p.color }}
                  >
                    {p.key.slice(0, 1)}
                  </span>
                  <span className="truncate">{p.name}</span>
                </span>
                <span className="text-[11px] tabular-nums text-[#9ca3af] dark:text-[#66666e]">
                  {p.taskCount}
                </span>
              </button>
            );
          })}
          {projects.length === 0 && (
            <p className="px-2.5 py-1.5 text-[11.5px] text-[#9ca3af]">No projects yet</p>
          )}
        </CollapsibleSection>

        <CollapsibleSection
          label="Insights"
          open={openGroups.insights}
          onToggle={() => toggleGroup("insights")}
        >
          {insightLinks.map((item) => (
            <PanelNavRow key={item.label} item={item} onNavigate={onNavigate} />
          ))}
        </CollapsibleSection>
      </div>

      {/* Footer: Appearance Toggle + Clean User Row */}
      <div className="shrink-0 border-t border-[#f0f1f3] px-3 py-2.5 dark:border-[#202025]">
        <div className="mb-2 flex items-center justify-between px-1">
          <span className="text-[11.5px] text-[#8b8f98]">Appearance</span>
          <div className="inline-flex items-center rounded-full border border-[#e5e7eb] bg-[#fafafa] p-0.5 dark:border-[#27272c] dark:bg-[#17171b]">
            <button
              type="button"
              onClick={() => darkMode && toggleDarkMode()}
              aria-label="Light theme"
              className={cn(
                "flex h-5 w-6 items-center justify-center rounded-full transition",
                !darkMode
                  ? "bg-white text-[#0a0a0a] border border-[#e5e7eb]"
                  : "text-[#71717a]"
              )}
            >
              <HIcon icon={Sun01Icon} size={11} />
            </button>
            <button
              type="button"
              onClick={() => !darkMode && toggleDarkMode()}
              aria-label="Dark theme"
              className={cn(
                "flex h-5 w-6 items-center justify-center rounded-full transition",
                darkMode
                  ? "bg-[#26262b] text-white"
                  : "text-[#9ca3af]"
              )}
            >
              <HIcon icon={Moon01Icon} size={11} />
            </button>
          </div>
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="flex w-full items-center justify-between gap-2 rounded-[9px] px-1.5 py-1.5 text-left transition hover:bg-[#f5f6f8] dark:hover:bg-[#17171a]"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <UserAvatar user={user} size="xs" />
                <div className="min-w-0 leading-tight">
                  <p className="truncate text-[12.5px] font-medium text-[#0a0a0a] dark:text-white">
                    {user?.name}
                  </p>
                  <p className="truncate text-[10.5px] text-[#8b8f98]">
                    {role ? ROLE_LABELS[role] : user?.email}
                  </p>
                </div>
              </div>
              <HIcon icon={UnfoldMoreIcon} size={13} className="shrink-0 text-[#9ca3af]" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" side="top" className="w-56 shadow-none border-[#e5e7eb]">
            <DropdownMenuLabel>
              <p className="text-[13px] font-semibold text-foreground">{user?.name}</p>
              <p className="truncate text-[11px] font-normal text-muted-foreground">{user?.email}</p>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => navigate("/app/settings")}>
              <HIcon icon={UserCircleIcon} size={15} />
              Profile &amp; Security
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => navigate("/app/settings")}>
              <HIcon icon={Settings01Icon} size={15} />
              Workspace Settings
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={async () => {
                await logout();
                navigate("/login");
              }}
              className="text-rose-600 focus:text-rose-600"
            >
              <HIcon icon={Logout01Icon} size={15} />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen overflow-hidden bg-white font-sans text-[#0f172a] dark:bg-[#0f0f12] dark:text-[#f4f4f5]">
      {/* Desktop Dual-Rail Sidebar */}
      <aside className="hidden h-full shrink-0 lg:flex">
        {renderIconRail()}
        {panelOpen && renderContextPanel()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/25"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex h-full">
            {renderIconRail()}
            {renderContextPanel(() => setMobileOpen(false))}
          </aside>
        </div>
      )}

      {/* Main Workspace Area — Minimal & Flat */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Mobile-only minimal trigger bar */}
        <header className="flex h-12 shrink-0 items-center justify-between border-b border-[#e5e7eb] bg-white px-3 lg:hidden dark:border-[#232327] dark:bg-[#0d0d0f]">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              className="flex h-8 w-8 items-center justify-center rounded-[8px] border border-[#e5e7eb] text-[#52525b] dark:border-[#27272c]"
            >
              <HIcon icon={Menu01Icon} size={16} />
            </button>
            <BrandMark onClick={() => navigate("/app")} />
            <span className="text-[13px] font-semibold">{activeWorkspace?.name}</span>
          </div>
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="flex h-8 w-8 items-center justify-center rounded-[8px] text-[#71717a]"
          >
            <HIcon icon={Search01Icon} size={16} />
          </button>
        </header>

        <main className="flex-1 overflow-y-auto bg-white p-5 lg:p-7 dark:bg-[#0f0f12]">
          <Outlet
            context={
              {
                openTask: (taskId: string) => setSelectedTaskId(taskId),
                openQuickTask: (defaults = {}) => {
                  setQuickTaskDefaults(defaults);
                  setQuickTaskOpen(true);
                },
              } satisfies OutletContextValue
            }
          />
        </main>
      </div>

      {/* Global Command Search Dialog */}
      <Dialog open={searchOpen} onOpenChange={setSearchOpen}>
        <DialogContent className="max-w-xl gap-0 overflow-hidden border-[#e5e7eb] p-0 shadow-none">
          <div className="flex items-center border-b border-[#e5e7eb] px-4 dark:border-[#27272c]">
            <HIcon icon={Search01Icon} size={16} className="text-[#8b8f98]" />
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
                Start typing to search across everything in {activeWorkspace?.name}.
              </p>
            )}
            {searchResults && (
              <>
                {searchResults.tasks.length > 0 && (
                  <div>
                    <p className="px-2 pb-1 text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">
                      Tasks
                    </p>
                    {searchResults.tasks.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setSearchOpen(false);
                          setSelectedTaskId(t.id);
                        }}
                        className="flex w-full items-center justify-between rounded-[8px] px-3 py-2 text-left text-[13px] hover:bg-muted"
                      >
                        <span className="truncate">
                          <span className="mr-2 font-mono text-xs text-primary">{t.code}</span>
                          {t.title}
                        </span>
                        <span className="ml-2 shrink-0 text-xs text-muted-foreground">
                          {t.projectName}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                {searchResults.projects.length > 0 && (
                  <div>
                    <p className="px-2 pb-1 text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">
                      Projects
                    </p>
                    {searchResults.projects.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setSearchOpen(false);
                          navigate(`/app/projects?project=${p.id}`);
                        }}
                        className="flex w-full items-center gap-2 rounded-[8px] px-3 py-2 text-left text-[13px] hover:bg-muted"
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-[4px]"
                          style={{ backgroundColor: p.color }}
                        />
                        <span className="font-medium">{p.name}</span>
                        <span className="text-xs text-muted-foreground">({p.key})</span>
                      </button>
                    ))}
                  </div>
                )}
                {searchResults.meetings.length > 0 && (
                  <div>
                    <p className="px-2 pb-1 text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">
                      Meetings
                    </p>
                    {searchResults.meetings.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setSearchOpen(false);
                          navigate("/app/meetings");
                        }}
                        className="flex w-full items-center justify-between rounded-[8px] px-3 py-2 text-left text-[13px] hover:bg-muted"
                      >
                        <span>{m.title}</span>
                        <span className="text-[11px] text-muted-foreground">{m.status}</span>
                      </button>
                    ))}
                  </div>
                )}
                {searchResults.messages.length > 0 && (
                  <div>
                    <p className="px-2 pb-1 text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">
                      Chat
                    </p>
                    {searchResults.messages.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setSearchOpen(false);
                          navigate(`/app/chat?channel=${m.channelId}`);
                        }}
                        className="flex w-full flex-col rounded-[8px] px-3 py-2 text-left text-[13px] hover:bg-muted"
                      >
                        <span className="text-xs font-medium text-primary">
                          #{m.channelName} · {m.authorName}
                        </span>
                        <span className="truncate text-xs text-muted-foreground">{m.body}</span>
                      </button>
                    ))}
                  </div>
                )}
                {searchResults.tasks.length === 0 &&
                  searchResults.projects.length === 0 &&
                  searchResults.meetings.length === 0 &&
                  searchResults.messages.length === 0 && (
                    <p className="py-8 text-center text-xs text-muted-foreground">
                      No results for &ldquo;{searchQuery}&rdquo;.
                    </p>
                  )}
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Create / Join Workspace Dialog */}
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
                placeholder="e.g. Acme Engineering"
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
              <Label>Or join with an invite code</Label>
              <div className="flex gap-2">
                <Input
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  placeholder="Enter 12-char code"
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
