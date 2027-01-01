import { useEffect, useMemo, useRef, useState } from "react";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  Analytics01Icon,
  Archive02Icon,
  ArchiveRestoreIcon,
  ArrowDown01Icon,
  ArrowLeft01Icon,
  ArrowRight01Icon,
  AtIcon,
  Building02Icon,
  Calendar01Icon,
  Calendar03Icon,
  Cancel01Icon,
  CopyLinkIcon,
  Delete01Icon,
  Folder01Icon,
  FolderAddIcon,
  HashtagIcon,
  Home01Icon,
  InboxDownloadIcon,
  LockIcon,
  Logout01Icon,
  Megaphone01Icon,
  Menu01Icon,
  Message01Icon,
  MessageMultiple01Icon,
  Moon01Icon,
  MoreHorizontalCircle01Icon,
  Notification02Icon,
  NotificationOff01Icon,
  PencilEdit01Icon,
  PinIcon,
  PinOffIcon,
  Plug01Icon,
  PlusSignIcon,
  PuzzleIcon,
  Search01Icon,
  Settings01Icon,
  SidebarLeftIcon,
  Sun01Icon,
  Task01Icon,
  Tick02Icon,
  UserAdd01Icon,
  UserCircleIcon,
  UserGroupIcon,
  UserIcon,
  Video01Icon,
  VolumeHighIcon,
  WorkUpdateIcon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import type {
  ChannelCategoryDTO,
  ChannelDTO,
  ChannelKind,
  ProjectDTO,
  SearchResultDTO,
  TaskDTO,
  TeamDTO,
  WorkspaceMemberDTO,
  WorkspaceMembership,
} from "@taskly/shared";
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
  Switch,
} from "@/components/ui/primitives";
import { DatePicker } from "@/components/ui/date-picker";
import { DocketMark, UserAvatar } from "@/components/shared";
import { QuickTaskModal } from "@/components/tasks/QuickTaskModal";
import { TaskDetailDrawer } from "@/components/tasks/TaskDetailDrawer";
import { NotificationsDrawer } from "@/components/layout/NotificationsDrawer";

const PROJECT_COLOR_PALETTE = [
  "#0b6ef6",
  "#10b981",
  "#f59e0b",
  "#ef4444",
  "#8b5cf6",
  "#ec4899",
  "#06b6d4",
  "#f97316",
  "#14b8a6",
  "#6366f1",
  "#84cc16",
  "#0f172a",
] as const;

export interface OutletContextValue {
  openTask: (taskId: string) => void;
  openQuickTask: (defaults?: { projectId?: string; dueDate?: string }) => void;
  openCreateProject: () => void;
  setSidebarOpen: (open: boolean) => void;
  sidebarOpen: boolean;
  setMeetingActive: (active: boolean) => void;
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

function RailTooltip({
  label,
  children,
}: {
  label: string;
  children: React.ReactElement;
}) {
  return (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side="right"
          sideOffset={10}
          className="z-[90] select-none rounded-[8px] bg-[#111113] px-2.5 py-1 text-[11.5px] font-medium text-white shadow-none animate-in fade-in-0 zoom-in-95 duration-100 dark:border dark:border-[#2e2e36] dark:bg-[#1f1f26]"
        >
          {label}
          <TooltipPrimitive.Arrow className="fill-[#111113] dark:fill-[#1f1f26]" />
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}

/** Docket brand mark button (auto-adapts to light & dark modes) */
function BrandMark({ onClick }: { onClick?: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Docket Home"
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] text-[#0a0a0a] transition hover:bg-[#efeeec] dark:text-white dark:hover:bg-[#1b1b20]"
    >
      <DocketMark className="h-[26px] w-[26px] text-current dark:text-current" />
    </button>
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
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  const [wsSwitcherOpen, setWsSwitcherOpen] = useState(false);
  const [wsDialogOpen, setWsDialogOpen] = useState(false);
  const [wsName, setWsName] = useState("");
  const [wsType, setWsType] = useState<"TEAM" | "PERSONAL">("TEAM");
  const [inviteCode, setInviteCode] = useState("");

  const [pinnedWsIds, setPinnedWsIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem("taskly_pinned_workspaces");
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [renameWs, setRenameWs] = useState<WorkspaceMembership | null>(null);
  const [renameWsName, setRenameWsName] = useState("");
  const [deleteWs, setDeleteWs] = useState<WorkspaceMembership | null>(null);
  const [deleteWsConfirm, setDeleteWsConfirm] = useState("");
  const [leaveWs, setLeaveWs] = useState<WorkspaceMembership | null>(null);

  const togglePinWs = (wsId: string) => {
    setPinnedWsIds((prev) => {
      const exists = prev.includes(wsId);
      const next = exists ? prev.filter((id) => id !== wsId) : [...prev, wsId];
      try {
        localStorage.setItem("taskly_pinned_workspaces", JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      toast.success(exists ? "Unpinned workspace" : "Pinned workspace");
      return next;
    });
  };

  async function handleRenameWs(e: React.FormEvent) {
    e.preventDefault();
    if (!renameWs || renameWsName.trim().length < 2) return;
    try {
      await api.patch(`/workspaces/${renameWs.workspaceId}`, {
        name: renameWsName.trim(),
      });
      await refreshSession();
      toast.success("Workspace renamed");
      setRenameWs(null);
      setRenameWsName("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not rename workspace");
    }
  }

  async function handleLeaveWs() {
    if (!leaveWs) return;
    try {
      await api.post(`/workspaces/${leaveWs.workspaceId}/leave`);
      const nextWs = workspaces.find((w) => w.workspaceId !== leaveWs.workspaceId);
      if (leaveWs.workspaceId === activeWorkspace?.workspaceId && nextWs) {
        setActiveWorkspaceId(nextWs.workspaceId);
      }
      await refreshSession();
      toast.success(`Left "${leaveWs.name}"`);
      setLeaveWs(null);
      navigate("/app");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not leave workspace");
    }
  }

  async function handleDeleteWs() {
    if (!deleteWs || deleteWsConfirm !== deleteWs.name) return;
    try {
      await api.delete(`/workspaces/${deleteWs.workspaceId}`);
      const nextWs = workspaces.find((w) => w.workspaceId !== deleteWs.workspaceId);
      if (deleteWs.workspaceId === activeWorkspace?.workspaceId && nextWs) {
        setActiveWorkspaceId(nextWs.workspaceId);
      }
      await refreshSession();
      toast.success(`Deleted "${deleteWs.name}"`);
      setDeleteWs(null);
      setDeleteWsConfirm("");
      navigate("/app");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete workspace");
    }
  }

  const [projOpen, setProjOpen] = useState(false);
  const [pName, setPName] = useState("");
  const [pKey, setPKey] = useState("");
  const [pDesc, setPDesc] = useState("");
  const [pTeam, setPTeam] = useState("");
  const [pColor, setPColor] = useState("#0b6ef6");
  const [pIsPrivate, setPIsPrivate] = useState(false);
  const [pStartDate, setPStartDate] = useState("");
  const [pDueDate, setPDueDate] = useState("");

  const [editProj, setEditProj] = useState<ProjectDTO | null>(null);
  const [epName, setEpName] = useState("");
  const [epKey, setEpKey] = useState("");
  const [epDesc, setEpDesc] = useState("");
  const [epTeam, setEpTeam] = useState("");
  const [epColor, setEpColor] = useState("#0b6ef6");
  const [epIsPrivate, setEpIsPrivate] = useState(false);
  const [epStartDate, setEpStartDate] = useState("");
  const [epDueDate, setEpDueDate] = useState("");
  const [showArchived, setShowArchived] = useState(false);

  const [chOpen, setChOpen] = useState(false);
  const [chName, setChName] = useState("");
  const [chDesc, setChDesc] = useState("");
  const [chKind, setChKind] = useState<ChannelKind>("TEXT");
  const [chCategoryId, setChCategoryId] = useState<string>("");
  const [chIsPrivate, setChIsPrivate] = useState(false);
  const [chMemberIds, setChMemberIds] = useState<string[]>([]);
  const [chProjectId, setChProjectId] = useState<string>("");
  const chSourceRailRef = useRef<"projects" | "chat" | null>(null);
  const [allProjectsTreeOpen, setAllProjectsTreeOpen] = useState(true);
  const [collapsedProjChIds, setCollapsedProjChIds] = useState<string[]>([]);
  const [catOpen, setCatOpen] = useState(false);
  const [catName, setCatName] = useState("");
  const [collapsedCatIds, setCollapsedCatIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem("taskly_collapsed_cats");
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [pinnedChannelIds, setPinnedChannelIds] = useState<string[]>([]);
  const [pinnedChannelsLoadedFor, setPinnedChannelsLoadedFor] = useState<string>("");

  const [dmOpen, setDmOpen] = useState(false);

  const [quickTaskOpen, setQuickTaskOpen] = useState(false);
  const [meetingActive, setMeetingActive] = useState(false);
  const [headerPeek, setHeaderPeek] = useState(false);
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
    queryKey: ["inbox", wid, "unread"],
    queryFn: () =>
      api.get<{ id: string; type?: string }[]>(`/workspaces/${wid}/inbox?filter=unread`),
    enabled: Boolean(wid),
  });
  const unreadCount = inboxUnread.length;
  const assignedMentionsCount = inboxUnread.filter(
    (i) => i.type === "ASSIGNMENT" || i.type === "MENTION"
  ).length;

  const { data: workspaceTasks = [] } = useQuery({
    queryKey: ["tasks", wid, ""],
    queryFn: () => api.get<TaskDTO[]>(`/workspaces/${wid}/tasks`),
    enabled: Boolean(wid),
  });

  const now = new Date();
  const todayCount = workspaceTasks.filter((t) => {
    if (t.status === "DONE" || !t.dueDate) return false;
    if (!isPersonal && t.assignee?.id !== user?.id) return false;
    const due = new Date(t.dueDate);
    if (Number.isNaN(due.getTime())) return false;
    return (
      due.getFullYear() === now.getFullYear() &&
      due.getMonth() === now.getMonth() &&
      due.getDate() === now.getDate()
    );
  }).length;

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
    enabled: Boolean(wid),
  });

  const { data: channelCategories = [] } = useQuery({
    queryKey: ["channel-categories", wid],
    queryFn: () => api.get<ChannelCategoryDTO[]>(`/workspaces/${wid}/channel-categories`),
    enabled: Boolean(wid),
  });

  const { data: dmThreads = [] } = useQuery({
    queryKey: ["dm-threads"],
    queryFn: () =>
      api.get<
        {
          pairKey: string;
          peer: {
            id: string;
            name: string;
            email: string;
            username?: string | null;
            avatarUrl?: string | null;
            avatarColor: string;
          };
          unreadCount: number;
          lastMessagePreview: string | null;
          lastMessageAt: string | null;
        }[]
      >("/dm/threads"),
    enabled: Boolean(user),
  });

  const { data: dmRequests = { incoming: [], outgoing: [] } } = useQuery({
    queryKey: ["dm-requests"],
    queryFn: () =>
      api.get<{ incoming: { id: string }[]; outgoing: { id: string }[] }>("/dm/requests"),
    enabled: Boolean(user),
  });
  const pendingDmCount = dmRequests.incoming.length;
  const dmUnreadTotal = dmThreads.reduce((sum, t) => sum + (t.unreadCount || 0), 0);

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

  const publicChannels = useMemo(
    () => channels.filter((c) => c.type !== "DM"),
    [channels]
  );
  const dmMembers = useMemo(
    () => members.filter((m) => m.userId !== user?.id),
    [members, user?.id]
  );
  const activeProjects = useMemo(
    () => projects.filter((p) => p.status !== "ARCHIVED"),
    [projects]
  );
  const archivedProjects = useMemo(
    () => projects.filter((p) => p.status === "ARCHIVED"),
    [projects]
  );
  const pinnedProjects = useMemo(
    () => activeProjects.filter((p) => p.isPinned),
    [activeProjects]
  );
  const usedProjectColors = useMemo(
    () => new Set(activeProjects.map((p) => p.color.toLowerCase())),
    [activeProjects]
  );
  const usedOtherProjectColors = useMemo(
    () =>
      new Set(
        activeProjects
          .filter((p) => p.id !== editProj?.id)
          .map((p) => p.color.toLowerCase())
      ),
    [activeProjects, editProj?.id]
  );

  // Auto-select first unused color only when New Space dialog transitions open
  const prevProjOpenRef = useRef(false);
  useEffect(() => {
    if (projOpen && !prevProjOpenRef.current) {
      const free = PROJECT_COLOR_PALETTE.find(
        (c) => !activeProjects.some((p) => p.color.toLowerCase() === c.toLowerCase())
      );
      if (free) setPColor(free);
    }
    prevProjOpenRef.current = projOpen;
  }, [projOpen, activeProjects]);

  // Hydrate pinned channels once per workspace (defaulting #general on first visit)
  useEffect(() => {
    if (!wid) {
      if (pinnedChannelsLoadedFor !== "") {
        setPinnedChannelIds([]);
        setPinnedChannelsLoadedFor("");
      }
      return;
    }
    if (pinnedChannelsLoadedFor === wid) return;
    const storageKey = `taskly_pinned_channels_${wid}`;
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        setPinnedChannelIds(Array.isArray(parsed) ? (parsed as string[]) : []);
        setPinnedChannelsLoadedFor(wid);
        return;
      }
    } catch {
      // ignore storage errors
    }
    if (publicChannels.length > 0) {
      const def =
        publicChannels.find((c) => c.name.toLowerCase() === "general") ??
        publicChannels[0];
      const initial = def ? [def.id] : [];
      setPinnedChannelIds(initial);
      setPinnedChannelsLoadedFor(wid);
      try {
        localStorage.setItem(storageKey, JSON.stringify(initial));
      } catch {
        // ignore storage errors
      }
    }
  }, [wid, publicChannels, pinnedChannelsLoadedFor]);

  const togglePinChannel = (ch: ChannelDTO) => {
    if (!wid) return;
    setPinnedChannelIds((prev) => {
      const exists = prev.includes(ch.id);
      const next = exists ? prev.filter((id) => id !== ch.id) : [...prev, ch.id];
      try {
        localStorage.setItem(`taskly_pinned_channels_${wid}`, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      toast.success(
        exists ? `Unpinned #${ch.name} from Home` : `Pinned #${ch.name} to Home`
      );
      return next;
    });
  };

  const copyChannelLink = (ch: ChannelDTO) => {
    const url = `${window.location.origin}/app/chat?channel=${ch.id}`;
    navigator.clipboard.writeText(url);
    toast.success("Channel link copied");
  };

  const pinnedChannels = publicChannels.filter((ch) => pinnedChannelIds.includes(ch.id));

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
    const onChatActivity = () => {
      qc.invalidateQueries({ queryKey: ["channels", wid] });
    };
    const onDmUpdate = () => {
      qc.invalidateQueries({ queryKey: ["dm-threads"] });
      qc.invalidateQueries({ queryKey: ["dm-requests"] });
    };
    const onDmRequest = (payload: { senderName?: string }) => {
      toast.info(`${payload?.senderName || "Someone"} sent you a DM request`);
      qc.invalidateQueries({ queryKey: ["dm-requests"] });
    };

    sock.on("inbox:new", onInbox);
    sock.on("task:created", onTaskChange);
    sock.on("task:updated", onTaskChange);
    sock.on("task:deleted", onTaskChange);
    sock.on("update:created", onUpdate);
    sock.on("chat:activity", onChatActivity);
    sock.on("dm:updated", onDmUpdate);
    sock.on("dm:message", onDmUpdate);
    sock.on("dm:request", onDmRequest);

    return () => {
      sock.off("inbox:new", onInbox);
      sock.off("task:created", onTaskChange);
      sock.off("task:updated", onTaskChange);
      sock.off("task:deleted", onTaskChange);
      sock.off("update:created", onUpdate);
      sock.off("chat:activity", onChatActivity);
      sock.off("dm:updated", onDmUpdate);
      sock.off("dm:message", onDmUpdate);
      sock.off("dm:request", onDmRequest);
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
        isPrivate: isPersonal ? false : pIsPrivate,
        startDate: pStartDate || null,
        dueDate: pDueDate || null,
      }),
    onSuccess: (created) => {
      toast.success(`Space "${created.name}" created`);
      setPName("");
      setPKey("");
      setPDesc("");
      setPTeam("");
      setPIsPrivate(false);
      setPStartDate("");
      setPDueDate("");
      setProjOpen(false);
      qc.invalidateQueries({ queryKey: ["projects", wid] });
      qc.invalidateQueries({ queryKey: ["channels", wid] });
      qc.invalidateQueries({ queryKey: ["activities", wid] });
      navigate(`/app/tasks?project=${created.id}`);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const updateProjectMutation = useMutation({
    mutationFn: ({
      id,
      body,
    }: {
      id: string;
      body: Partial<{
        name: string;
        key: string;
        description: string;
        color: string;
        teamId: string | null;
        isPinned: boolean;
        isPrivate: boolean;
        startDate: string | null;
        dueDate: string | null;
        status: ProjectDTO["status"];
      }>;
      successMessage?: string;
      navigateAway?: boolean;
    }) => api.patch<ProjectDTO>(`/workspaces/${wid}/projects/${id}`, body),
    onSuccess: (_res, vars) => {
      if (vars.successMessage) toast.success(vars.successMessage);
      if (editProj?.id === vars.id) setEditProj(null);
      qc.invalidateQueries({ queryKey: ["projects", wid] });
      qc.invalidateQueries({ queryKey: ["activities", wid] });
      if (vars.navigateAway && activeProjectParam === vars.id) {
        navigate("/app/tasks");
      }
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteProjectMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/workspaces/${wid}/projects/${id}`),
    onSuccess: (_res, id) => {
      toast.success("Project deleted");
      qc.invalidateQueries({ queryKey: ["projects", wid] });
      qc.invalidateQueries({ queryKey: ["tasks", wid] });
      qc.invalidateQueries({ queryKey: ["activities", wid] });
      if (activeProjectParam === id) navigate("/app/tasks");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  function openEditProject(p: ProjectDTO) {
    setEditProj(p);
    setEpName(p.name);
    setEpKey(p.key);
    setEpDesc(p.description || "");
    setEpTeam(p.teamId || "");
    setEpColor(p.color);
    setEpIsPrivate(p.isPrivate);
    setEpStartDate(p.startDate ? p.startDate.slice(0, 10) : "");
    setEpDueDate(p.dueDate ? p.dueDate.slice(0, 10) : "");
  }

  function copyProjectLink(p: ProjectDTO) {
    const url = `${window.location.origin}/app/tasks?project=${p.id}`;
    navigator.clipboard.writeText(url);
    toast.success("Project link copied");
  }

  const toggleCategoryCollapse = (catId: string) => {
    setCollapsedCatIds((prev) => {
      const next = prev.includes(catId)
        ? prev.filter((id) => id !== catId)
        : [...prev, catId];
      try {
        localStorage.setItem("taskly_collapsed_cats", JSON.stringify(next));
      } catch {
        // ignore storage failures
      }
      return next;
    });
  };

  const createCategoryMutation = useMutation({
    mutationFn: () =>
      api.post<ChannelCategoryDTO>(`/workspaces/${wid}/channel-categories`, {
        name: catName.trim(),
      }),
    onSuccess: (created) => {
      toast.success(`Category "${created.name}" created`);
      setCatName("");
      setCatOpen(false);
      qc.invalidateQueries({ queryKey: ["channel-categories", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteCategoryMutation = useMutation({
    mutationFn: (catId: string) =>
      api.delete(`/workspaces/${wid}/channel-categories/${catId}`),
    onSuccess: () => {
      toast.success("Category removed");
      qc.invalidateQueries({ queryKey: ["channel-categories", wid] });
      qc.invalidateQueries({ queryKey: ["channels", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const renameCategoryMutation = useMutation({
    mutationFn: ({ catId, name }: { catId: string; name: string }) =>
      api.patch(`/workspaces/${wid}/channel-categories/${catId}`, { name }),
    onSuccess: () => {
      toast.success("Category renamed");
      qc.invalidateQueries({ queryKey: ["channel-categories", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const toggleChannelMuteMutation = useMutation({
    mutationFn: (ch: ChannelDTO) =>
      api.patch(`/workspaces/${wid}/channels/${ch.id}/preferences`, {
        notifyLevel: ch.notifyLevel === "MUTED" ? "ALL" : "MUTED",
      }),
    onSuccess: (_res, ch) => {
      toast.success(ch.notifyLevel === "MUTED" ? `#${ch.name} unmuted` : `#${ch.name} muted`);
      qc.invalidateQueries({ queryKey: ["channels", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteChannelSidebarMutation = useMutation({
    mutationFn: (ch: ChannelDTO) =>
      api.delete(`/workspaces/${wid}/channels/${ch.id}`),
    onSuccess: (_res, ch) => {
      toast.success(`Deleted #${ch.name}`);
      qc.invalidateQueries({ queryKey: ["channels", wid] });
      if (searchParams.get("channel") === ch.id) navigate("/app/chat");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const createChannelMutation = useMutation({
    mutationFn: () =>
      api.post<ChannelDTO>(`/workspaces/${wid}/channels`, {
        name: chName.trim(),
        description: chDesc.trim() || undefined,
        type: chProjectId ? "PROJECT" : "PUBLIC",
        kind: isPersonal ? "TEXT" : chKind,
        categoryId: !chProjectId && chCategoryId && chCategoryId !== "none" ? chCategoryId : null,
        projectId: chProjectId || null,
        isPrivate: isPersonal ? false : chIsPrivate,
        memberIds: !isPersonal && chIsPrivate ? chMemberIds : undefined,
      }),
    onSuccess: (created) => {
      const keepRail = chSourceRailRef.current === "projects" ? "projects" : undefined;
      chSourceRailRef.current = null;
      toast.success(`#${created.name} created`);
      setChName("");
      setChDesc("");
      setChKind("TEXT");
      setChCategoryId("");
      setChProjectId("");
      setChIsPrivate(false);
      setChMemberIds([]);
      setChOpen(false);
      qc.invalidateQueries({ queryKey: ["channels", wid] });
      navigate(`/app/chat?channel=${created.id}`, {
        state: keepRail ? { keepRail } : undefined,
      });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  async function openDirectMessage(target: WorkspaceMemberDTO, keepHomeRail = false) {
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
      navigate(`/app/chat?channel=${ch.id}`, {
        state: keepHomeRail ? { keepRail: "home" } : undefined,
      });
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
      setActiveWorkspaceId(created.workspaceId);
      await refreshSession();
      setSelectedTaskId(null);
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
      setActiveWorkspaceId(res.workspaceId);
      await refreshSession();
      setSelectedTaskId(null);
      setInviteCode("");
      setWsDialogOpen(false);
      toast.success(`Joined "${res.name}"!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Invalid invite code");
    }
  }

  type RailSection =
    | "home"
    | "projects"
    | "chat"
    | "calendar"
    | "teams"
    | "analytics"
    | "settings";

  const navState = location.state as { keepRail?: RailSection } | null;
  const activeSection: RailSection = (() => {
    if (navState?.keepRail) return navState.keepRail;
    const p = location.pathname;
    if (p.startsWith("/app/projects")) return "projects";
    if (p.startsWith("/app/chat")) return "chat";
    if (p.startsWith("/app/calendar") || p.startsWith("/app/meetings")) return "calendar";
    if (p.startsWith("/app/teams") || (!isPersonal && p.startsWith("/app/updates"))) return "teams";
    if (p.startsWith("/app/analytics")) return "analytics";
    if (p.startsWith("/app/settings") || p.startsWith("/app/integrations")) return "settings";
    return "home";
  })();

  const searchParams = new URLSearchParams(location.search);
  const taskScopeParam = searchParams.get("scope");
  const projStatusParam = searchParams.get("status");
  const analyticsTabParam = searchParams.get("tab");
  const settingsTabParam = searchParams.get("tab");

  const railCategories: {
    id: RailSection;
    to: string;
    icon: IconSvgElement;
    label: string;
  }[] = [
    { id: "home", to: "/app", icon: Home01Icon, label: "Home & Tasks" },
    { id: "projects", to: "/app/projects", icon: Task01Icon, label: "Projects" },
    { id: "chat", to: "/app/chat", icon: Message01Icon, label: "Channels" },
    { id: "calendar", to: "/app/calendar", icon: Calendar03Icon, label: "Calendar" },
    { id: "teams", to: "/app/teams", icon: UserGroupIcon, label: "Teams" },
    { id: "analytics", to: "/app/analytics", icon: Analytics01Icon, label: "Analytics" },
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
    <TooltipPrimitive.Provider delayDuration={120} skipDelayDuration={200}>
    <div
      onMouseEnter={() => {
        if (!panelOpen && !suppressHover) setPanelOpen(true);
      }}
      onMouseLeave={() => setSuppressHover(false)}
      className={cn(
        "flex h-full w-[52px] shrink-0 flex-col items-center bg-[#f9f9f8] py-3 dark:bg-[#0d0d0f]",
        (panelOpen || mobileOpen) && "border-r border-[#e6e7eb] dark:border-[#232327]"
      )}
    >
      <RailTooltip label="Docket Home">
        <div>
          <BrandMark onClick={() => navigate("/app")} />
        </div>
      </RailTooltip>

      <RailTooltip label={panelOpen ? "Collapse sidebar" : "Expand sidebar"}>
        <button
          type="button"
          onClick={handleTogglePanel}
          aria-label={panelOpen ? "Collapse sidebar" : "Expand sidebar"}
          className="mt-4 flex h-8 w-8 items-center justify-center rounded-[8px] text-[#71717a] transition hover:bg-[#efeeec] hover:text-[#0a0a0a] dark:hover:bg-[#1c1c20] dark:hover:text-white"
        >
          <HIcon icon={SidebarLeftIcon} size={16} />
        </button>
      </RailTooltip>

      <nav className="mt-3 flex flex-1 flex-col items-center gap-1.5">
        {railCategories.map((c) => {
          const active = activeSection === c.id;
          return (
            <RailTooltip key={c.id} label={c.label}>
              <button
                type="button"
                aria-label={c.label}
                onClick={() => {
                  if (c.id === "projects" && activeProjects.length > 0) {
                    navigate(`/app/tasks?project=${activeProjects[0].id}`, {
                      state: { keepRail: "projects" },
                    });
                  } else {
                    navigate(c.to);
                  }
                  if (!panelOpen) setPanelOpen(true);
                }}
                className={cn(
                  "relative flex h-9 w-9 items-center justify-center rounded-[10px] transition-colors",
                  active
                    ? "bg-[#111113] text-white dark:bg-white dark:text-[#0a0a0a]"
                    : "text-[#6b7280] hover:bg-[#efeeec] hover:text-[#111827] dark:text-[#7a7a82] dark:hover:bg-[#1b1b20] dark:hover:text-white"
                )}
              >
                <HIcon icon={c.icon} size={16} />
                {c.id === "chat" && (pendingDmCount > 0 || dmUnreadTotal > 0) && (
                  <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-[#0b6ef6]" />
                )}
              </button>
            </RailTooltip>
          );
        })}
      </nav>

      <div className="flex flex-col items-center gap-1.5 pt-2">
        <RailTooltip label="Settings & Integrations">
          <button
            type="button"
            aria-label="Settings & Integrations"
            onClick={() => {
              navigate("/app/settings");
              if (!panelOpen) setPanelOpen(true);
            }}
            className={cn(
              "flex h-8 w-8 items-center justify-center rounded-[8px] transition",
              activeSection === "settings"
                ? "bg-[#111113] text-white dark:bg-white dark:text-[#0a0a0a]"
                : "text-[#6b7280] hover:bg-[#efeeec] hover:text-[#111827] dark:text-[#7a7a82] dark:hover:bg-[#1b1b20] dark:hover:text-white"
            )}
          >
            <HIcon icon={Settings01Icon} size={16} />
          </button>
        </RailTooltip>
        <RailTooltip label="Sign out">
          <button
            type="button"
            aria-label="Sign out"
            onClick={async () => {
              await logout();
              navigate("/login");
            }}
            className="flex h-8 w-8 items-center justify-center rounded-[8px] text-[#6b7280] transition hover:bg-[#efeeec] hover:text-rose-600 dark:hover:bg-[#1b1b20]"
          >
            <HIcon icon={Logout01Icon} size={16} />
          </button>
        </RailTooltip>
      </div>
    </div>
    </TooltipPrimitive.Provider>
  );

  const renderPanel = (onNavigate?: () => void) => (
    <div
      className={cn(
        "flex h-full w-[228px] shrink-0 flex-col bg-[#f9f9f8] dark:bg-[#0d0d0f]",
        onNavigate && "border-r border-[#e6e7eb] dark:border-[#232327]"
      )}
    >
      {/* Brand Header / Plan & Workspace Switcher */}
      <div className="mt-[6px] shrink-0 px-3">
        <div className="flex h-[54px] items-center justify-between border-b border-dotted border-[#d4d4d8] dark:border-[#3f3f46]">
        {activeWorkspace ? (
          <DropdownMenu open={wsSwitcherOpen} onOpenChange={setWsSwitcherOpen}>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="Switch plan or workspace"
                className="flex w-full min-w-0 items-center justify-between gap-2 rounded-[8px] px-1.5 py-1 text-left outline-none transition hover:bg-[#efeeec] focus-visible:bg-[#efeeec] dark:hover:bg-[#1b1b20] dark:focus-visible:bg-[#1b1b20]"
              >
                <div className="min-w-0 leading-tight">
                  <p className="truncate text-[13.5px] font-semibold tracking-[-0.015em] text-[#0a0a0a] dark:text-white">
                    Docket
                  </p>
                  <p className="truncate text-[10.5px] text-[#8b8f98]">
                    {isPersonal ? "Personal Plan" : activeWorkspace.name}
                  </p>
                </div>
                <HIcon
                  icon={ArrowDown01Icon}
                  size={13}
                  className="shrink-0 text-[#8b8f98]"
                />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              sideOffset={6}
              className="w-[var(--radix-dropdown-menu-trigger-width)] min-w-0 rounded-[12px] border border-[#e5e7eb] bg-white p-1.5 shadow-none dark:border-[#27272c] dark:bg-[#111114]"
            >
              {(() => {
                const sortByPin = (list: WorkspaceMembership[]) =>
                  [...list].sort(
                    (a, b) =>
                      Number(pinnedWsIds.includes(b.workspaceId)) -
                      Number(pinnedWsIds.includes(a.workspaceId))
                  );
                const personalList = sortByPin(
                  workspaces.filter((w) => w.type === "PERSONAL")
                );
                const teamList = sortByPin(
                  workspaces.filter((w) => w.type === "TEAM")
                );
                const switchTo = (ws: WorkspaceMembership) => {
                  setWsSwitcherOpen(false);
                  if (ws.workspaceId === activeWorkspace.workspaceId) return;
                  setActiveWorkspaceId(ws.workspaceId);
                  setSelectedTaskId(null);
                  const qs = new URLSearchParams(location.search);
                  if (qs.has("project") || qs.has("channel")) {
                    navigate(location.pathname);
                  }
                  onNavigate?.();
                  toast.success(`Switched to ${ws.name}`);
                };

                const renderWsRow = (ws: WorkspaceMembership, isTeamRow: boolean) => {
                  const active = ws.workspaceId === activeWorkspace.workspaceId;
                  const pinned = pinnedWsIds.includes(ws.workspaceId);
                  const canRename = ws.role === "OWNER" || ws.role === "ADMIN";
                  const canDelete = ws.role === "OWNER" && workspaces.length > 1;
                  const canLeave = ws.role !== "OWNER";

                  return (
                    <div
                      key={ws.workspaceId}
                      className="group relative flex items-center justify-between gap-1 rounded-[8px] px-2 py-1.5 transition-colors hover:bg-[#f2f3f5] dark:hover:bg-[#1c1c22]"
                    >
                      <button
                        type="button"
                        onClick={() => switchTo(ws)}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left outline-none"
                      >
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px] border border-[#e5e7eb] bg-[#f9f9f8] text-[#52525b] dark:border-[#27272c] dark:bg-[#1a1a1f] dark:text-[#a1a1aa]">
                          <HIcon
                            icon={isTeamRow ? Building02Icon : UserIcon}
                            size={12.5}
                          />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1">
                            <p className="truncate text-[12.5px] font-medium text-[#0f172a] dark:text-white">
                              {ws.name}
                            </p>
                            {pinned && (
                              <HIcon
                                icon={PinIcon}
                                size={10}
                                className="shrink-0 text-[#8b8f98]"
                              />
                            )}
                          </div>
                          <p className="truncate text-[10.5px] text-[#8b8f98]">
                            {isTeamRow
                              ? `${ws.memberCount} ${ws.memberCount === 1 ? "member" : "members"} · ${ws.projectCount} ${ws.projectCount === 1 ? "space" : "spaces"}`
                              : `${ws.projectCount} ${ws.projectCount === 1 ? "space" : "spaces"}`}
                          </p>
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-0.5">
                        {active && (
                          <HIcon
                            icon={Tick02Icon}
                            size={13}
                            className="text-[#0f172a] group-hover:hidden dark:text-white"
                          />
                        )}
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              type="button"
                              aria-label={`${ws.name} options`}
                              onClick={(e) => e.stopPropagation()}
                              className={cn(
                                "flex h-6 w-6 items-center justify-center rounded-[6px] text-[#71717a] outline-none transition hover:bg-[#e5e7eb] hover:text-[#0f172a] dark:hover:bg-[#2a2a32] dark:hover:text-white",
                                active ? "hidden group-hover:flex" : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                              )}
                            >
                              <HIcon icon={MoreHorizontalCircle01Icon} size={14} />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent
                            side="right"
                            align="start"
                            sideOffset={6}
                            className="w-40 rounded-[10px] border border-[#e5e7eb] bg-white p-1 shadow-none dark:border-[#27272c] dark:bg-[#111114]"
                          >
                            <DropdownMenuItem
                              onClick={() => togglePinWs(ws.workspaceId)}
                              className="rounded-[7px] px-2 py-1.5 text-[12px]"
                            >
                              <HIcon
                                icon={pinned ? PinOffIcon : PinIcon}
                                size={13}
                                className="text-[#71717a]"
                              />
                              {pinned ? "Unpin" : "Pin"}
                            </DropdownMenuItem>
                            {canRename && (
                              <DropdownMenuItem
                                onClick={() => {
                                  setWsSwitcherOpen(false);
                                  setRenameWs(ws);
                                  setRenameWsName(ws.name);
                                }}
                                className="rounded-[7px] px-2 py-1.5 text-[12px]"
                              >
                                <HIcon
                                  icon={PencilEdit01Icon}
                                  size={13}
                                  className="text-[#71717a]"
                                />
                                Rename
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem
                              onClick={() => {
                                setWsSwitcherOpen(false);
                                setActiveWorkspaceId(ws.workspaceId);
                                navigate("/app/settings?tab=workspace");
                                onNavigate?.();
                              }}
                              className="rounded-[7px] px-2 py-1.5 text-[12px]"
                            >
                              <HIcon
                                icon={Settings01Icon}
                                size={13}
                                className="text-[#71717a]"
                              />
                              Settings
                            </DropdownMenuItem>
                            {(canLeave || canDelete) && <DropdownMenuSeparator />}
                            {canLeave && (
                              <DropdownMenuItem
                                onClick={() => {
                                  setWsSwitcherOpen(false);
                                  setLeaveWs(ws);
                                }}
                                className="rounded-[7px] px-2 py-1.5 text-[12px] text-rose-600 focus:text-rose-600"
                              >
                                <HIcon icon={Logout01Icon} size={13} />
                                Leave
                              </DropdownMenuItem>
                            )}
                            {canDelete && (
                              <DropdownMenuItem
                                onClick={() => {
                                  setWsSwitcherOpen(false);
                                  setDeleteWs(ws);
                                  setDeleteWsConfirm("");
                                }}
                                className="rounded-[7px] px-2 py-1.5 text-[12px] text-rose-600 focus:text-rose-600"
                              >
                                <HIcon icon={Delete01Icon} size={13} />
                                Delete
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>
                  );
                };

                const ownedTeamCount = workspaces.filter(
                  (w) => w.type === "TEAM" && w.role === "OWNER"
                ).length;
                const canCreateTeam = ownedTeamCount < 2;

                return (
                  <>
                    {personalList.length > 0 && (
                      <>
                        <DropdownMenuLabel className="px-2 py-1 text-[11px] font-medium text-[#8b8f98]">
                          Personal
                        </DropdownMenuLabel>
                        {personalList.map((ws) => renderWsRow(ws, false))}
                      </>
                    )}

                    {teamList.length > 0 && (
                      <>
                        {personalList.length > 0 && <DropdownMenuSeparator />}
                        <DropdownMenuLabel className="px-2 py-1 text-[11px] font-medium text-[#8b8f98]">
                          Teams
                        </DropdownMenuLabel>
                        {teamList.map((ws) => renderWsRow(ws, true))}
                      </>
                    )}

                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      disabled={!canCreateTeam}
                      onClick={() => {
                        if (!canCreateTeam) return;
                        setWsSwitcherOpen(false);
                        setWsType("TEAM");
                        setWsDialogOpen(true);
                        onNavigate?.();
                      }}
                      className="flex items-center justify-between rounded-[8px] px-2 py-1.5 text-[12px]"
                    >
                      <span className="flex items-center gap-2">
                        <HIcon icon={PlusSignIcon} size={13} className="text-[#71717a]" />
                        Team Plan
                      </span>
                      <span className="text-[10.5px] tabular-nums text-[#8b8f98]">
                        {ownedTeamCount}/2
                      </span>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => {
                        setWsSwitcherOpen(false);
                        setWsDialogOpen(true);
                        onNavigate?.();
                      }}
                      className="rounded-[8px] px-2 py-1.5 text-[12px]"
                    >
                      <HIcon icon={UserAdd01Icon} size={13} className="text-[#71717a]" />
                      Join with invite code
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => {
                        setWsSwitcherOpen(false);
                        navigate("/app/teams");
                        onNavigate?.();
                      }}
                      className="rounded-[8px] px-2 py-1.5 text-[12px]"
                    >
                      <HIcon icon={UserGroupIcon} size={13} className="text-[#71717a]" />
                      Manage accounts
                    </DropdownMenuItem>
                  </>
                );
              })()}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <button
            type="button"
            onClick={() => {
              navigate("/app");
              onNavigate?.();
            }}
            className="flex w-full items-center rounded-[8px] px-1.5 py-1 text-left transition hover:bg-[#efeeec] dark:hover:bg-[#1b1b20]"
          >
            <div className="min-w-0 leading-tight">
              <p className="truncate text-[14px] font-semibold tracking-[-0.015em] text-[#0a0a0a] dark:text-white">
                Docket
              </p>
              <p className="truncate text-[10.5px] text-[#8b8f98]">
                {isPersonal ? "Personal Plan" : "Team Plan"}
              </p>
            </div>
          </button>
        )}

        {onNavigate && (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="ml-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] text-[#71717a]"
          >
            <HIcon icon={Cancel01Icon} size={15} />
          </button>
        )}
        </div>
      </div>

      {/* Context-Aware Panel Sections (compact, scrollbar hidden) */}
      <div className="flex-1 overflow-y-auto px-2.5 pt-1.5 pb-2 space-y-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {activeSection === "home" && (
          <>
            <div className="space-y-0.5">
              <p className="px-2 pb-0.5 text-[10.5px] font-medium text-[#8b8f98]">Main Menu</p>
              <NavLink
                to="/app/inbox"
                onClick={onNavigate}
                className={() =>
                  cn(
                    "flex h-[28px] items-center justify-between rounded-[8px] px-2 text-[12.5px] transition-colors",
                    location.pathname === "/app/inbox" &&
                      searchParams.get("filter") !== "assigned_mentions"
                      ? "bg-[#eae9e7] font-medium text-[#0f172a] dark:bg-[#1d1d21] dark:text-white"
                      : "text-[#52525b] hover:bg-[#efeeec] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:bg-[#17171a]"
                  )
                }
              >
                <span className="flex items-center gap-2.5">
                  <HIcon icon={InboxDownloadIcon} size={15} />
                  Inbox
                </span>
                {unreadCount > 0 && (
                  <span className="rounded-full bg-[#e7e6e4] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[#374151] dark:bg-[#232329] dark:text-[#e5e5e7]">
                    {unreadCount}
                  </span>
                )}
              </NavLink>

              {isPersonal ? (
                <NavLink
                  to="/app/tasks?scope=today"
                  onClick={onNavigate}
                  className={() =>
                    cn(
                      "flex h-[28px] items-center justify-between rounded-[8px] px-2 text-[12.5px] transition-colors",
                      location.pathname === "/app/tasks" && taskScopeParam === "today"
                        ? "bg-[#eae9e7] font-medium text-[#0f172a] dark:bg-[#1d1d21] dark:text-white"
                        : "text-[#52525b] hover:bg-[#efeeec] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:bg-[#17171a]"
                    )
                  }
                >
                  <span className="flex items-center gap-2.5">
                    <HIcon icon={Calendar01Icon} size={15} />
                    Today
                  </span>
                  {todayCount > 0 && (
                    <span className="rounded-full bg-[#e7e6e4] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[#374151] dark:bg-[#232329] dark:text-[#e5e5e7]">
                      {todayCount}
                    </span>
                  )}
                </NavLink>
              ) : (
                <NavLink
                  to="/app/inbox?filter=assigned_mentions"
                  onClick={onNavigate}
                  className={() =>
                    cn(
                      "flex h-[28px] items-center justify-between rounded-[8px] px-2 text-[12.5px] transition-colors",
                      location.pathname === "/app/inbox" &&
                        searchParams.get("filter") === "assigned_mentions"
                        ? "bg-[#eae9e7] font-medium text-[#0f172a] dark:bg-[#1d1d21] dark:text-white"
                        : "text-[#52525b] hover:bg-[#efeeec] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:bg-[#17171a]"
                    )
                  }
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <HIcon icon={AtIcon} size={15} className="shrink-0" />
                    <span className="truncate">Assigned &amp; mentions</span>
                  </span>
                  {assignedMentionsCount > 0 && (
                    <span className="rounded-full bg-[#e7e6e4] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[#374151] dark:bg-[#232329] dark:text-[#e5e5e7]">
                      {assignedMentionsCount}
                    </span>
                  )}
                </NavLink>
              )}

              <NavLink
                to="/app/tasks"
                onClick={onNavigate}
                className={() =>
                  cn(
                    "flex h-[28px] items-center gap-2.5 rounded-[8px] px-2 text-[12.5px] transition-colors",
                    (location.pathname === "/app" || location.pathname === "/app/tasks") &&
                      !activeProjectParam &&
                      taskScopeParam !== "today"
                      ? "bg-[#eae9e7] font-medium text-[#0f172a] dark:bg-[#1d1d21] dark:text-white"
                      : "text-[#52525b] hover:bg-[#efeeec] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:bg-[#17171a]"
                  )
                }
              >
                <HIcon icon={Task01Icon} size={15} />
                My Tasks
              </NavLink>
            </div>

            {/* Work Spaces quick-jump list (matching design) */}
            <div className="space-y-0.5">
          <div className="flex items-center justify-between px-2 pb-0.5">
            <span className="text-[10.5px] font-medium text-[#8b8f98]">Work Spaces</span>
            {can("projects:manage") && (
              <button
                type="button"
                onClick={() => setProjOpen(true)}
                title="New Space"
                className="flex h-[18px] w-[18px] items-center justify-center rounded-[5px] bg-[#0b6ef6] text-white transition hover:bg-[#095bd1]"
              >
                <HIcon icon={PlusSignIcon} size={11} />
              </button>
            )}
          </div>
          {pinnedProjects.length === 0 ? (
            <div className="flex items-center justify-between px-2 py-1 text-[11.5px] text-[#8b8f98]">
              <span>No pinned spaces</span>
              <button
                type="button"
                onClick={() => {
                  navigate("/app/projects");
                  onNavigate?.();
                }}
                className="font-medium text-[#52525b] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:text-white"
              >
                Browse
              </button>
            </div>
          ) : (
            pinnedProjects.map((p) => {
            const active = activeProjectParam === p.id;
            return (
              <div
                key={p.id}
                className={cn(
                  "group flex h-[28px] w-full items-center gap-1 rounded-[8px] px-2 text-[12.5px] transition-colors",
                  active
                    ? "bg-[#eae9e7] font-medium text-[#0f172a] dark:bg-[#1d1d21] dark:text-white"
                    : "text-[#374151] hover:bg-[#efeeec] dark:text-[#d4d4d8] dark:hover:bg-[#17171a]"
                )}
              >
                <button
                  type="button"
                  onClick={() => {
                    navigate(`/app/tasks?project=${p.id}`);
                    onNavigate?.();
                  }}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                >
                  <span
                    className="flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] text-[9px] font-bold text-white"
                    style={{ backgroundColor: p.color }}
                  >
                    {p.key.slice(0, 1)}
                  </span>
                  <span className="truncate">{p.name}</span>
                  {p.isPrivate && (
                    <HIcon
                      icon={LockIcon}
                      size={11}
                      className="shrink-0 text-[#8b8f98]"
                    />
                  )}
                  {p.isPinned && (
                    <HIcon
                      icon={PinIcon}
                      size={11}
                      className="shrink-0 text-[#8b8f98]"
                    />
                  )}
                </button>

                <div className="relative flex shrink-0 items-center">
                  <span className="text-[10.5px] tabular-nums text-[#9ca3af] transition-opacity group-hover:opacity-0">
                    {p.taskCount}
                  </span>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        aria-label={`${p.name} options`}
                        onClick={(e) => e.stopPropagation()}
                        className="absolute right-0 flex h-5 w-5 items-center justify-center rounded-md text-[#71717a] opacity-0 transition hover:bg-[#e2e1df] hover:text-[#0f172a] focus:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100 dark:hover:bg-[#27272c] dark:hover:text-white"
                      >
                        <HIcon icon={MoreHorizontalCircle01Icon} size={14} />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="end"
                      className="w-44 border-[#e5e7eb] shadow-none"
                    >
                      {can("projects:manage") && (
                        <DropdownMenuItem onClick={() => openEditProject(p)}>
                          <HIcon icon={PencilEdit01Icon} size={13} /> Edit
                        </DropdownMenuItem>
                      )}
                      {can("projects:manage") && (
                        <DropdownMenuItem
                          onClick={() =>
                            updateProjectMutation.mutate({
                              id: p.id,
                              body: { isPinned: !p.isPinned },
                              successMessage: p.isPinned
                                ? "Project unpinned"
                                : "Project pinned",
                            })
                          }
                        >
                          <HIcon icon={p.isPinned ? PinOffIcon : PinIcon} size={13} />
                          {p.isPinned ? "Unpin" : "Pin to top"}
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem onClick={() => copyProjectLink(p)}>
                        <HIcon icon={CopyLinkIcon} size={13} /> Copy link
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => {
                          navigate(`/app/tasks?project=${p.id}&view=plugins`);
                          onNavigate?.();
                        }}
                      >
                        <HIcon icon={Plug01Icon} size={13} /> Plugins
                      </DropdownMenuItem>
                      {can("projects:manage") && (
                        <>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            onClick={() =>
                              updateProjectMutation.mutate({
                                id: p.id,
                                body: { status: "ARCHIVED", isPinned: false },
                                successMessage: `Archived "${p.name}"`,
                                navigateAway: true,
                              })
                            }
                          >
                            <HIcon icon={Archive02Icon} size={13} /> Archive
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => {
                              if (confirm(`Delete project "${p.name}" and all its tasks?`)) {
                                deleteProjectMutation.mutate(p.id);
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
            );
            })
          )}
          {can("projects:manage") && (
            <button
              type="button"
              onClick={() => setProjOpen(true)}
              className="flex h-[30px] w-full items-center gap-2 rounded-[8px] px-2 text-[12px] text-[#8b8f98] transition hover:bg-[#efeeec] hover:text-[#111827] dark:hover:bg-[#17171a]"
            >
              <HIcon icon={PlusSignIcon} size={13} />
              New Space
            </button>
          )}
          {archivedProjects.length > 0 && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowArchived((v) => !v)}
                className="flex h-[28px] w-full items-center justify-between rounded-[8px] px-2 text-[11.5px] text-[#8b8f98] transition hover:bg-[#efeeec] hover:text-[#52525b] dark:hover:bg-[#17171a]"
              >
                <span className="inline-flex items-center gap-1.5">
                  <HIcon icon={Archive02Icon} size={12} />
                  Archived
                </span>
                <span className="tabular-nums text-[10.5px]">{archivedProjects.length}</span>
              </button>
              {showArchived && (
                <div className="mt-0.5 space-y-0.5 pl-2">
                  {archivedProjects.map((p) => (
                    <div
                      key={p.id}
                      className="group flex h-[30px] w-full items-center gap-1 rounded-[8px] px-2 text-[12px] text-[#8b8f98] transition hover:bg-[#efeeec] dark:hover:bg-[#17171a]"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          navigate(`/app/tasks?project=${p.id}`);
                          onNavigate?.();
                        }}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      >
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-[3px] opacity-60"
                          style={{ backgroundColor: p.color }}
                        />
                        <span className="truncate">{p.name}</span>
                      </button>
                      {can("projects:manage") && (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              type="button"
                              aria-label={`${p.name} archived options`}
                              className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[#71717a] opacity-0 transition hover:bg-[#e2e1df] focus:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100 dark:hover:bg-[#27272c]"
                            >
                              <HIcon icon={MoreHorizontalCircle01Icon} size={13} />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent
                            align="end"
                            className="w-40 border-[#e5e7eb] shadow-none"
                          >
                            <DropdownMenuItem
                              onClick={() =>
                                updateProjectMutation.mutate({
                                  id: p.id,
                                  body: { status: "ACTIVE" },
                                  successMessage: `Restored "${p.name}"`,
                                })
                              }
                            >
                              <HIcon icon={ArchiveRestoreIcon} size={13} /> Restore
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => {
                                if (confirm(`Permanently delete "${p.name}" and its tasks?`)) {
                                  deleteProjectMutation.mutate(p.id);
                                }
                              }}
                              className="text-rose-600 focus:text-rose-600"
                            >
                              <HIcon icon={Delete01Icon} size={13} /> Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

            {/* Pinned Channels in Home sidebar */}
            {(() => {
              const channelIcon = (ch: ChannelDTO) => {
                if (ch.isPrivate) return LockIcon;
                if (ch.kind === "ANNOUNCEMENT") return Megaphone01Icon;
                if (ch.kind === "FORUM") return MessageMultiple01Icon;
                if (ch.kind === "VOICE") return VolumeHighIcon;
                return HashtagIcon;
              };
              const renderChRow = (ch: ChannelDTO) => {
                const isPinnedCh = pinnedChannelIds.includes(ch.id);
                return (
                <div
                  key={ch.id}
                  className={cn(
                    "group flex h-[28px] w-full items-center gap-1 rounded-[8px] px-2 text-[12.5px] transition",
                    location.pathname === "/app/chat" && searchParams.get("channel") === ch.id
                      ? "bg-[#eae9e7] font-medium text-[#0f172a] dark:bg-[#1d1d21] dark:text-white"
                      : ch.notifyLevel === "MUTED"
                      ? "text-[#9ca3af] hover:bg-[#efeeec] hover:text-[#52525b] dark:hover:bg-[#17171a]"
                      : "text-[#52525b] hover:bg-[#efeeec] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:bg-[#17171a]"
                  )}
                >
                  <button
                    type="button"
                    onClick={() => {
                      navigate(`/app/chat?channel=${ch.id}`, {
                        state: { keepRail: "home" },
                      });
                      onNavigate?.();
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <HIcon
                      icon={channelIcon(ch)}
                      size={13}
                      className="shrink-0 text-[#9ca3af]"
                    />
                    <span className="truncate">{ch.name}</span>
                  </button>
                  <div className="relative flex shrink-0 items-center">
                    {ch.notifyLevel === "MUTED" ? (
                      <HIcon icon={NotificationOff01Icon} size={11} className="text-[#a1a1aa] group-hover:opacity-0" />
                    ) : Boolean(ch.unreadCount && ch.unreadCount > 0) ? (
                      <span className="rounded-full bg-[#111113] px-1.5 py-0.5 text-[9.5px] font-semibold leading-none tabular-nums text-white transition-opacity group-hover:opacity-0 dark:bg-white dark:text-[#0a0a0a]">
                        {ch.unreadCount}
                      </span>
                    ) : null}
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          aria-label={`${ch.name} options`}
                          onClick={(e) => e.stopPropagation()}
                          className="absolute right-0 flex h-5 w-5 items-center justify-center rounded-md text-[#71717a] opacity-0 transition hover:bg-[#e2e1df] hover:text-[#0f172a] focus:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100 dark:hover:bg-[#27272c] dark:hover:text-white"
                        >
                          <HIcon icon={MoreHorizontalCircle01Icon} size={13} />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-44 border-[#e5e7eb] shadow-none">
                        <DropdownMenuItem onClick={() => togglePinChannel(ch)}>
                          <HIcon icon={isPinnedCh ? PinOffIcon : PinIcon} size={13} />
                          {isPinnedCh ? "Unpin from Home" : "Pin to Home"}
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => toggleChannelMuteMutation.mutate(ch)}>
                          <HIcon icon={NotificationOff01Icon} size={13} />
                          {ch.notifyLevel === "MUTED" ? "Unmute" : "Mute channel"}
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => copyChannelLink(ch)}>
                          <HIcon icon={CopyLinkIcon} size={13} /> Copy link
                        </DropdownMenuItem>
                        {can("projects:manage") && (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              onClick={() => {
                                if (confirm(`Delete #${ch.name} and all messages?`)) {
                                  deleteChannelSidebarMutation.mutate(ch);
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
                );
              };
              return (
                <div className="space-y-0.5">
                  <div className="flex items-center justify-between px-2 pb-0.5">
                    <p className="text-[10.5px] font-medium text-[#8b8f98]">Channels</p>
                    <div className="flex items-center gap-0.5">
                      {can("chat:send") && (
                        <button
                          type="button"
                          onClick={() => setChOpen(true)}
                          title="Add channel"
                          className="flex h-[18px] w-[18px] items-center justify-center rounded-[5px] text-[#71717a] transition hover:bg-[#efeeec] hover:text-[#0f172a] dark:hover:bg-[#1f1f26]"
                        >
                          <HIcon icon={PlusSignIcon} size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                  {pinnedChannels.length === 0 ? (
                    <div className="flex items-center justify-between px-2 py-1 text-[11.5px] text-[#8b8f98]">
                      <span>No pinned channels</span>
                      <button
                        type="button"
                        onClick={() => {
                          navigate("/app/chat");
                          onNavigate?.();
                        }}
                        className="font-medium text-[#52525b] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:text-white"
                      >
                        Browse
                      </button>
                    </div>
                  ) : (
                    pinnedChannels.map(renderChRow)
                  )}
                </div>
              );
            })()}

            {/* Direct Messages (unified: team members by email directly + external accepted DMs) */}
            <div className="space-y-0.5">
              <div className="flex items-center justify-between px-2 pb-0.5">
                <p className="text-[10.5px] font-medium text-[#8b8f98]">Direct Messages</p>
                <div className="flex items-center gap-1">
                  {pendingDmCount > 0 && (
                    <span className="rounded-full bg-[#0b6ef6] px-1.5 py-0.5 text-[9px] font-semibold leading-none tabular-nums text-white">
                      {pendingDmCount}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      navigate("/app/chat?tab=requests", { state: { keepRail: "home" } });
                      onNavigate?.();
                    }}
                    title="Find people or requests"
                    className="flex h-[18px] w-[18px] items-center justify-center rounded-[5px] text-[#71717a] transition hover:bg-[#efeeec] hover:text-[#0f172a] dark:hover:bg-[#1f1f26]"
                  >
                    <HIcon icon={PlusSignIcon} size={12} />
                  </button>
                </div>
              </div>
              {!isPersonal &&
                dmMembers.slice(0, 6).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => openDirectMessage(m, true)}
                    className="flex h-[28px] w-full items-center gap-2 rounded-[8px] px-2 text-left text-[12px] text-[#374151] transition hover:bg-[#efeeec] dark:text-[#d4d4d8] dark:hover:bg-[#17171a]"
                  >
                    <UserAvatar
                      user={m.user}
                      size="xs"
                      online={onlineUserIds.includes(m.userId)}
                    />
                    <span className="truncate">{m.user.email}</span>
                  </button>
                ))}
              {dmThreads
                .filter((th) => isPersonal || !dmMembers.some((m) => m.userId === th.peer.id))
                .map((th) => (
                  <button
                    key={th.pairKey}
                    type="button"
                    onClick={() => {
                      navigate(`/app/chat?dm=${th.peer.id}`, { state: { keepRail: "home" } });
                      onNavigate?.();
                    }}
                    className={cn(
                      "flex h-[28px] w-full items-center justify-between gap-2 rounded-[8px] px-2 text-left text-[12px] transition",
                      location.pathname === "/app/chat" && searchParams.get("dm") === th.peer.id
                        ? "bg-[#eae9e7] font-medium text-[#0f172a] dark:bg-[#1d1d21] dark:text-white"
                        : "text-[#374151] hover:bg-[#efeeec] dark:text-[#d4d4d8] dark:hover:bg-[#17171a]"
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <UserAvatar
                        user={th.peer}
                        size="xs"
                        online={onlineUserIds.includes(th.peer.id)}
                      />
                      <span className="truncate">{th.peer.email}</span>
                    </span>
                    {th.unreadCount > 0 && (
                      <span className="shrink-0 rounded-full bg-[#111113] px-1.5 py-0.5 text-[9.5px] font-semibold leading-none tabular-nums text-white dark:bg-white dark:text-[#0a0a0a]">
                        {th.unreadCount}
                      </span>
                    )}
                  </button>
                ))}
              {(isPersonal || dmMembers.length === 0) && dmThreads.length === 0 && (
                <button
                  type="button"
                  onClick={() => {
                    navigate("/app/chat?tab=requests", { state: { keepRail: "home" } });
                    onNavigate?.();
                  }}
                  className="flex h-[28px] w-full items-center gap-2 rounded-[8px] px-2 text-[12px] text-[#8b8f98] transition hover:bg-[#efeeec] hover:text-[#111827] dark:hover:bg-[#17171a]"
                >
                  <HIcon icon={UserAdd01Icon} size={13} />
                  Find by @username
                </button>
              )}
            </div>
          </>
        )}

        {/* PROJECTS rail section */}
        {activeSection === "projects" && (
          <div className="space-y-4 pt-1">
            <div className="space-y-0.5">
              {/* All Projects collapsible header */}
              <div
                className={cn(
                  "flex h-[32px] items-center justify-between gap-1 rounded-[8px] px-2 text-[12.5px] transition-colors",
                  location.pathname === "/app/projects" && projStatusParam !== "ARCHIVED"
                    ? "bg-[#eae9e7] font-medium text-[#0f172a] dark:bg-[#1d1d21] dark:text-white"
                    : "text-[#52525b] hover:bg-[#efeeec] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:bg-[#17171a]"
                )}
              >
                <button
                  type="button"
                  onClick={() => {
                    navigate("/app/projects", { state: { keepRail: "projects" } });
                    onNavigate?.();
                  }}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                >
                  <HIcon icon={Folder01Icon} size={14} className="shrink-0" />
                  <span className="truncate">All Projects</span>
                </button>
                <div className="flex shrink-0 items-center gap-0.5">
                  <span className="px-1 text-[10.5px] tabular-nums text-[#9ca3af]">
                    {activeProjects.length}
                  </span>
                  {can("projects:manage") && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setProjOpen(true);
                      }}
                      title="New Space"
                      className="flex h-[18px] w-[18px] items-center justify-center rounded-[5px] text-[#71717a] transition hover:bg-[#e2e1df] hover:text-[#0f172a] dark:hover:bg-[#27272c] dark:hover:text-white"
                    >
                      <HIcon icon={PlusSignIcon} size={11} />
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={allProjectsTreeOpen ? "Collapse projects" : "Expand projects"}
                    onClick={(e) => {
                      e.stopPropagation();
                      setAllProjectsTreeOpen((v) => !v);
                    }}
                    className="flex h-[18px] w-[18px] items-center justify-center rounded-[5px] text-[#8b8f98] transition hover:bg-[#e2e1df] hover:text-[#0f172a] dark:hover:bg-[#27272c] dark:hover:text-white"
                  >
                    <HIcon
                      icon={allProjectsTreeOpen ? ArrowDown01Icon : ArrowRight01Icon}
                      size={12}
                    />
                  </button>
                </div>
              </div>

              {/* Tree list of active projects */}
              {allProjectsTreeOpen && (
                <div className="ml-[15px] space-y-0.5 border-l border-[#e2e3e7] pl-2.5 py-0.5 dark:border-[#2a2a30]">
                  {activeProjects.length === 0 ? (
                    <p className="px-2 py-1 text-[11.5px] text-[#8b8f98]">No spaces yet</p>
                  ) : (
                    activeProjects.map((p) => {
                      const active =
                        location.pathname.startsWith("/app/tasks") &&
                        activeProjectParam === p.id;
                      return (
                        <div
                          key={p.id}
                          className={cn(
                            "group flex h-[29px] w-full items-center gap-1 rounded-[8px] px-2 text-[12.5px] transition-colors",
                            active
                              ? "bg-[#eae9e7] font-medium text-[#0f172a] dark:bg-[#1d1d21] dark:text-white"
                              : "text-[#52525b] hover:bg-[#efeeec] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:bg-[#17171a] dark:hover:text-white"
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              navigate(`/app/tasks?project=${p.id}`, {
                                state: { keepRail: "projects" },
                              });
                              onNavigate?.();
                            }}
                            className="flex min-w-0 flex-1 items-center gap-2 text-left"
                          >
                            <span
                              className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3.5px] text-[8.5px] font-bold text-white"
                              style={{ backgroundColor: p.color }}
                            >
                              {p.key.slice(0, 1)}
                            </span>
                            <span className="truncate">{p.name}</span>
                            {p.isPrivate && (
                              <HIcon icon={LockIcon} size={10.5} className="shrink-0 text-[#8b8f98]" />
                            )}
                            {p.isPinned && (
                              <HIcon icon={PinIcon} size={10.5} className="shrink-0 text-[#8b8f98]" />
                            )}
                          </button>

                          <div className="relative flex shrink-0 items-center">
                            <span className="text-[10.5px] tabular-nums text-[#9ca3af] transition-opacity group-hover:opacity-0">
                              {p.taskCount}
                            </span>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <button
                                  type="button"
                                  aria-label={`${p.name} options`}
                                  onClick={(e) => e.stopPropagation()}
                                  className="absolute right-0 flex h-5 w-5 items-center justify-center rounded-md text-[#71717a] opacity-0 transition hover:bg-[#e2e1df] hover:text-[#0f172a] focus:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100 dark:hover:bg-[#27272c] dark:hover:text-white"
                                >
                                  <HIcon icon={MoreHorizontalCircle01Icon} size={13} />
                                </button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-44 border-[#e5e7eb] shadow-none">
                                {can("projects:manage") && (
                                  <DropdownMenuItem onClick={() => openEditProject(p)}>
                                    <HIcon icon={PencilEdit01Icon} size={13} /> Edit
                                  </DropdownMenuItem>
                                )}
                                {can("projects:manage") && (
                                  <DropdownMenuItem
                                    onClick={() =>
                                      updateProjectMutation.mutate({
                                        id: p.id,
                                        body: { isPinned: !p.isPinned },
                                        successMessage: p.isPinned
                                          ? "Space unpinned from Home"
                                          : "Space pinned to Home",
                                      })
                                    }
                                  >
                                    <HIcon icon={p.isPinned ? PinOffIcon : PinIcon} size={13} />
                                    {p.isPinned ? "Unpin from Home" : "Pin to Home"}
                                  </DropdownMenuItem>
                                )}
                                <DropdownMenuItem onClick={() => copyProjectLink(p)}>
                                  <HIcon icon={CopyLinkIcon} size={13} /> Copy link
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() => {
                                    navigate(`/app/tasks?project=${p.id}&view=plugins`, {
                                      state: { keepRail: "projects" },
                                    });
                                    onNavigate?.();
                                  }}
                                >
                                  <HIcon icon={Plug01Icon} size={13} /> Plugins
                                </DropdownMenuItem>
                                {can("projects:manage") && (
                                  <>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                      onClick={() =>
                                        updateProjectMutation.mutate({
                                          id: p.id,
                                          body: { status: "ARCHIVED", isPinned: false },
                                          successMessage: `Archived "${p.name}"`,
                                          navigateAway: true,
                                        })
                                      }
                                    >
                                      <HIcon icon={Archive02Icon} size={13} /> Archive
                                    </DropdownMenuItem>
                                    <DropdownMenuItem
                                      onClick={() => {
                                        if (confirm(`Delete project "${p.name}" and all its tasks?`)) {
                                          deleteProjectMutation.mutate(p.id);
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
                      );
                    })
                  )}
                </div>
              )}

              {/* Archived right after All Projects */}
              <NavLink
                to="/app/projects?status=ARCHIVED"
                state={{ keepRail: "projects" }}
                onClick={onNavigate}
                className={() =>
                  cn(
                    "flex h-[32px] items-center justify-between rounded-[8px] px-2 text-[12.5px] transition-colors",
                    location.pathname === "/app/projects" && projStatusParam === "ARCHIVED"
                      ? "bg-[#eae9e7] font-medium text-[#0f172a] dark:bg-[#1d1d21] dark:text-white"
                      : "text-[#52525b] hover:bg-[#efeeec] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:bg-[#17171a]"
                  )
                }
              >
                <span className="flex items-center gap-2">
                  <HIcon icon={Archive02Icon} size={14} />
                  <span>Archived</span>
                </span>
                <span className="text-[10.5px] tabular-nums text-[#9ca3af]">
                  {archivedProjects.length}
                </span>
              </NavLink>
            </div>

            {/* Project Channels grouped by project */}
            <div className="space-y-1">
              <p className="px-2 pb-0.5 text-[10.5px] font-medium text-[#8b8f98]">
                Channels
              </p>
              {activeProjects.length === 0 ? (
                <p className="px-2 py-1 text-[11.5px] text-[#8b8f98]">
                  No project channels yet
                </p>
              ) : (
                activeProjects.map((p) => {
                  const pChannels = publicChannels.filter((c) => c.projectId === p.id);
                  const isCollapsed = collapsedProjChIds.includes(p.id);
                  const toggleGroup = () =>
                    setCollapsedProjChIds((prev) =>
                      prev.includes(p.id)
                        ? prev.filter((id) => id !== p.id)
                        : [...prev, p.id]
                    );
                  const chIcon = (ch: ChannelDTO) => {
                    if (ch.isPrivate) return LockIcon;
                    if (ch.kind === "ANNOUNCEMENT") return Megaphone01Icon;
                    if (ch.kind === "FORUM") return MessageMultiple01Icon;
                    if (ch.kind === "VOICE") return VolumeHighIcon;
                    return HashtagIcon;
                  };
                  return (
                    <div key={p.id} className="space-y-0.5">
                      <div className="group flex h-[28px] items-center justify-between gap-1 rounded-[8px] px-2 hover:bg-[#efeeec] dark:hover:bg-[#17171a]">
                        <button
                          type="button"
                          onClick={toggleGroup}
                          className="flex min-w-0 flex-1 items-center gap-2 text-left text-[12px] font-medium text-[#374151] dark:text-[#d4d4d8]"
                        >
                          <span
                            className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3.5px] text-[8.5px] font-bold text-white"
                            style={{ backgroundColor: p.color }}
                          >
                            {p.key.slice(0, 1)}
                          </span>
                          <span className="truncate">{p.name}</span>
                        </button>
                        <div className="flex shrink-0 items-center gap-0.5">
                          {can("chat:send") && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                chSourceRailRef.current = "projects";
                                setChProjectId(p.id);
                                setChCategoryId("");
                                setChOpen(true);
                              }}
                              title={`Add channel in ${p.name}`}
                              className="flex h-4 w-4 items-center justify-center rounded text-[#8b8f98] opacity-0 transition hover:bg-[#e2e1df] hover:text-[#0f172a] focus:opacity-100 group-hover:opacity-100 dark:hover:bg-[#27272c] dark:hover:text-white"
                            >
                              <HIcon icon={PlusSignIcon} size={11} />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={toggleGroup}
                            aria-label={isCollapsed ? `Expand ${p.name} channels` : `Collapse ${p.name} channels`}
                            className="flex h-4 w-4 items-center justify-center rounded text-[#8b8f98]"
                          >
                            <HIcon
                              icon={isCollapsed ? ArrowRight01Icon : ArrowDown01Icon}
                              size={11}
                            />
                          </button>
                        </div>
                      </div>
                      {!isCollapsed && (
                        <div className="ml-[15px] space-y-0.5 border-l border-[#e2e3e7] pl-2.5 dark:border-[#2a2a30]">
                          {pChannels.length === 0 ? (
                            <p className="px-2 py-1 text-[11px] text-[#9ca3af]">No channels</p>
                          ) : (
                            pChannels.map((ch) => {
                              const isPinnedCh = pinnedChannelIds.includes(ch.id);
                              const chActive =
                                location.pathname === "/app/chat" &&
                                searchParams.get("channel") === ch.id;
                              return (
                                <div
                                  key={ch.id}
                                  className={cn(
                                    "group flex h-[27px] w-full items-center gap-1 rounded-[7px] px-2 text-[12px] transition",
                                    chActive
                                      ? "bg-[#eae9e7] font-medium text-[#0f172a] dark:bg-[#1d1d21] dark:text-white"
                                      : ch.notifyLevel === "MUTED"
                                      ? "text-[#9ca3af] hover:bg-[#efeeec] hover:text-[#52525b] dark:hover:bg-[#17171a]"
                                      : "text-[#52525b] hover:bg-[#efeeec] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:bg-[#17171a]"
                                  )}
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      navigate(`/app/chat?channel=${ch.id}`, {
                                        state: { keepRail: "projects" },
                                      });
                                      onNavigate?.();
                                    }}
                                    className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                                  >
                                    <HIcon
                                      icon={chIcon(ch)}
                                      size={12.5}
                                      className="shrink-0 text-[#9ca3af]"
                                    />
                                    <span className="truncate">{ch.name}</span>
                                  </button>
                                  <div className="relative flex shrink-0 items-center">
                                    {ch.notifyLevel === "MUTED" ? (
                                      <HIcon
                                        icon={NotificationOff01Icon}
                                        size={10.5}
                                        className="text-[#a1a1aa] group-hover:opacity-0"
                                      />
                                    ) : Boolean(ch.unreadCount && ch.unreadCount > 0) ? (
                                      <span className="rounded-full bg-[#111113] px-1.5 py-0.5 text-[9px] font-semibold leading-none tabular-nums text-white transition-opacity group-hover:opacity-0 dark:bg-white dark:text-[#0a0a0a]">
                                        {ch.unreadCount}
                                      </span>
                                    ) : null}
                                    <DropdownMenu>
                                      <DropdownMenuTrigger asChild>
                                        <button
                                          type="button"
                                          aria-label={`${ch.name} options`}
                                          onClick={(e) => e.stopPropagation()}
                                          className="absolute right-0 flex h-5 w-5 items-center justify-center rounded-md text-[#71717a] opacity-0 transition hover:bg-[#e2e1df] hover:text-[#0f172a] focus:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100 dark:hover:bg-[#27272c] dark:hover:text-white"
                                        >
                                          <HIcon icon={MoreHorizontalCircle01Icon} size={12.5} />
                                        </button>
                                      </DropdownMenuTrigger>
                                      <DropdownMenuContent
                                        align="end"
                                        className="w-44 border-[#e5e7eb] shadow-none"
                                      >
                                        <DropdownMenuItem onClick={() => togglePinChannel(ch)}>
                                          <HIcon
                                            icon={isPinnedCh ? PinOffIcon : PinIcon}
                                            size={13}
                                          />
                                          {isPinnedCh ? "Unpin from Home" : "Pin to Home"}
                                        </DropdownMenuItem>
                                        <DropdownMenuItem
                                          onClick={() => toggleChannelMuteMutation.mutate(ch)}
                                        >
                                          <HIcon icon={NotificationOff01Icon} size={13} />
                                          {ch.notifyLevel === "MUTED" ? "Unmute" : "Mute channel"}
                                        </DropdownMenuItem>
                                        <DropdownMenuItem onClick={() => copyChannelLink(ch)}>
                                          <HIcon icon={CopyLinkIcon} size={13} /> Copy link
                                        </DropdownMenuItem>
                                        {can("projects:manage") && (
                                          <>
                                            <DropdownMenuSeparator />
                                            <DropdownMenuItem
                                              onClick={() => {
                                                if (
                                                  confirm(
                                                    `Delete #${ch.name} and all messages?`
                                                  )
                                                ) {
                                                  deleteChannelSidebarMutation.mutate(ch);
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
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* CHANNELS rail section (Discord-style categories, no "Public" label) */}
        {activeSection === "chat" && (
          <div className="space-y-3">
            {(() => {
              const channelIcon = (ch: ChannelDTO) => {
                if (ch.isPrivate) return LockIcon;
                if (ch.kind === "ANNOUNCEMENT") return Megaphone01Icon;
                if (ch.kind === "FORUM") return MessageMultiple01Icon;
                if (ch.kind === "VOICE") return VolumeHighIcon;
                return HashtagIcon;
              };
              const renderChRow = (ch: ChannelDTO) => (
                <div
                  key={ch.id}
                  className={cn(
                    "group flex h-[28px] w-full items-center gap-1 rounded-[8px] px-2 text-[12.5px] transition",
                    searchParams.get("channel") === ch.id
                      ? "bg-[#eae9e7] font-medium text-[#0f172a] dark:bg-[#1d1d21] dark:text-white"
                      : ch.notifyLevel === "MUTED"
                      ? "text-[#9ca3af] hover:bg-[#efeeec] hover:text-[#52525b] dark:hover:bg-[#17171a]"
                      : "text-[#52525b] hover:bg-[#efeeec] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:bg-[#17171a]"
                  )}
                >
                  <button
                    type="button"
                    onClick={() => {
                      navigate(`/app/chat?channel=${ch.id}`);
                      onNavigate?.();
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <HIcon
                      icon={channelIcon(ch)}
                      size={13}
                      className="shrink-0 text-[#9ca3af]"
                    />
                    <span className="truncate">{ch.name}</span>
                  </button>
                  <div className="relative flex shrink-0 items-center">
                    {ch.notifyLevel === "MUTED" ? (
                      <HIcon icon={NotificationOff01Icon} size={11} className="text-[#a1a1aa] group-hover:opacity-0" />
                    ) : Boolean(ch.unreadCount && ch.unreadCount > 0) ? (
                      <span className="rounded-full bg-[#111113] px-1.5 py-0.5 text-[9.5px] font-semibold leading-none tabular-nums text-white transition-opacity group-hover:opacity-0 dark:bg-white dark:text-[#0a0a0a]">
                        {ch.unreadCount}
                      </span>
                    ) : null}
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          aria-label={`${ch.name} options`}
                          onClick={(e) => e.stopPropagation()}
                          className="absolute right-0 flex h-5 w-5 items-center justify-center rounded-md text-[#71717a] opacity-0 transition hover:bg-[#e2e1df] hover:text-[#0f172a] focus:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100 dark:hover:bg-[#27272c] dark:hover:text-white"
                        >
                          <HIcon icon={MoreHorizontalCircle01Icon} size={13} />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-44 border-[#e5e7eb] shadow-none">
                        <DropdownMenuItem onClick={() => togglePinChannel(ch)}>
                          <HIcon
                            icon={pinnedChannelIds.includes(ch.id) ? PinOffIcon : PinIcon}
                            size={13}
                          />
                          {pinnedChannelIds.includes(ch.id)
                            ? "Unpin from Home"
                            : "Pin to Home"}
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => toggleChannelMuteMutation.mutate(ch)}>
                          <HIcon icon={NotificationOff01Icon} size={13} />
                          {ch.notifyLevel === "MUTED" ? "Unmute" : "Mute channel"}
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => copyChannelLink(ch)}>
                          <HIcon icon={CopyLinkIcon} size={13} /> Copy link
                        </DropdownMenuItem>
                        {can("projects:manage") && (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              onClick={() => {
                                if (confirm(`Delete #${ch.name} and all messages?`)) {
                                  deleteChannelSidebarMutation.mutate(ch);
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
              );
              const activeProjectIds = new Set(activeProjects.map((p) => p.id));
              const nonProjectChannels = publicChannels.filter(
                (ch) => !ch.projectId || !activeProjectIds.has(ch.projectId)
              );
              const uncategorized = nonProjectChannels.filter(
                (ch) => !ch.categoryId || !channelCategories.some((c) => c.id === ch.categoryId)
              );
              return (
                <div className="space-y-0.5">
                  <div className="flex items-center justify-between px-2 pb-0.5">
                    <p className="text-[10.5px] font-medium text-[#8b8f98]">Channels</p>
                    <div className="flex items-center gap-0.5">
                      {!isPersonal && can("projects:manage") && (
                        <button
                          type="button"
                          onClick={() => setCatOpen(true)}
                          title="New category"
                          className="flex h-[18px] w-[18px] items-center justify-center rounded-[5px] text-[#71717a] transition hover:bg-[#efeeec] hover:text-[#0f172a] dark:hover:bg-[#1f1f26]"
                        >
                          <HIcon icon={FolderAddIcon} size={12} />
                        </button>
                      )}
                      {can("chat:send") && (
                        <button
                          type="button"
                          onClick={() => {
                            setChProjectId("");
                            setChOpen(true);
                          }}
                          title="Add channel"
                          className="flex h-[18px] w-[18px] items-center justify-center rounded-[5px] text-[#71717a] transition hover:bg-[#efeeec] hover:text-[#0f172a] dark:hover:bg-[#1f1f26]"
                        >
                          <HIcon icon={PlusSignIcon} size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                  {uncategorized.map(renderChRow)}
                  {channelCategories.map((cat) => {
                    const catChannels = nonProjectChannels.filter((c) => c.categoryId === cat.id);
                    const collapsed = collapsedCatIds.includes(cat.id);
                    return (
                      <div key={cat.id} className="pt-1 space-y-0.5">
                        <div className="group flex items-center justify-between px-1.5">
                          <button
                            type="button"
                            onClick={() => toggleCategoryCollapse(cat.id)}
                            className="flex min-w-0 flex-1 items-center gap-1 text-[10.5px] font-medium text-[#8b8f98] hover:text-[#374151] dark:hover:text-[#e4e4e7]"
                          >
                            <HIcon
                              icon={collapsed ? ArrowRight01Icon : ArrowDown01Icon}
                              size={11}
                              className="shrink-0"
                            />
                            <span className="truncate">{cat.name}</span>
                          </button>
                          {can("projects:manage") && (
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <button
                                  type="button"
                                  aria-label={`${cat.name} options`}
                                  className="flex h-4 w-4 items-center justify-center rounded text-[#a1a1aa] opacity-0 transition hover:bg-[#e7e6e4] hover:text-[#0f172a] focus:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100"
                                >
                                  <HIcon icon={MoreHorizontalCircle01Icon} size={11} />
                                </button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-36 border-[#e5e7eb] shadow-none">
                                <DropdownMenuItem
                                  onClick={() => {
                                    const nextName = window.prompt("Rename category", cat.name);
                                    if (nextName && nextName.trim() && nextName.trim() !== cat.name) {
                                      renameCategoryMutation.mutate({
                                        catId: cat.id,
                                        name: nextName.trim(),
                                      });
                                    }
                                  }}
                                >
                                  <HIcon icon={PencilEdit01Icon} size={12} /> Rename
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() => {
                                    if (confirm(`Remove category "${cat.name}"? Channels stay intact.`)) {
                                      deleteCategoryMutation.mutate(cat.id);
                                    }
                                  }}
                                  className="text-rose-600 focus:text-rose-600"
                                >
                                  <HIcon icon={Delete01Icon} size={12} /> Remove
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          )}
                        </div>
                        {!collapsed && catChannels.map(renderChRow)}
                      </div>
                    );
                  })}

                  {/* Project-grouped channels hierarchy */}
                  {activeProjects.length > 0 && (
                    <div className="space-y-1 pt-2">
                      {activeProjects.map((p) => {
                        const pChannels = publicChannels.filter((c) => c.projectId === p.id);
                        const isCollapsed = collapsedProjChIds.includes(p.id);
                        const toggleGroup = () =>
                          setCollapsedProjChIds((prev) =>
                            prev.includes(p.id)
                              ? prev.filter((id) => id !== p.id)
                              : [...prev, p.id]
                          );
                        return (
                          <div key={p.id} className="space-y-0.5">
                            <div className="group flex h-[28px] items-center justify-between gap-1 rounded-[8px] px-2 hover:bg-[#efeeec] dark:hover:bg-[#17171a]">
                              <button
                                type="button"
                                onClick={toggleGroup}
                                className="flex min-w-0 flex-1 items-center gap-2 text-left text-[12px] font-medium text-[#374151] dark:text-[#d4d4d8]"
                              >
                                <span
                                  className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3.5px] text-[8.5px] font-bold text-white"
                                  style={{ backgroundColor: p.color }}
                                >
                                  {p.key.slice(0, 1)}
                                </span>
                                <span className="truncate">{p.name}</span>
                              </button>
                              <div className="flex shrink-0 items-center gap-0.5">
                                {can("chat:send") && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      chSourceRailRef.current = "chat";
                                      setChProjectId(p.id);
                                      setChCategoryId("");
                                      setChOpen(true);
                                    }}
                                    title={`Add channel in ${p.name}`}
                                    className="flex h-4 w-4 items-center justify-center rounded text-[#8b8f98] opacity-0 transition hover:bg-[#e2e1df] hover:text-[#0f172a] focus:opacity-100 group-hover:opacity-100 dark:hover:bg-[#27272c] dark:hover:text-white"
                                  >
                                    <HIcon icon={PlusSignIcon} size={11} />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={toggleGroup}
                                  aria-label={
                                    isCollapsed
                                      ? `Expand ${p.name} channels`
                                      : `Collapse ${p.name} channels`
                                  }
                                  className="flex h-4 w-4 items-center justify-center rounded text-[#8b8f98]"
                                >
                                  <HIcon
                                    icon={isCollapsed ? ArrowRight01Icon : ArrowDown01Icon}
                                    size={11}
                                  />
                                </button>
                              </div>
                            </div>
                            {!isCollapsed && (
                              <div className="ml-[15px] space-y-0.5 border-l border-[#e2e3e7] pl-2.5 dark:border-[#2a2a30]">
                                {pChannels.length === 0 ? (
                                  <p className="px-2 py-1 text-[11px] text-[#9ca3af]">
                                    No channels
                                  </p>
                                ) : (
                                  pChannels.map(renderChRow)
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Direct Messages (unified: team members by email directly + external accepted DMs) */}
            <div className="space-y-0.5">
              <div className="flex items-center justify-between px-2 pb-0.5">
                <p className="text-[10.5px] font-medium text-[#8b8f98]">Direct Messages</p>
                <div className="flex items-center gap-1">
                  {pendingDmCount > 0 && (
                    <span className="rounded-full bg-[#0b6ef6] px-1.5 py-0.5 text-[9px] font-semibold leading-none tabular-nums text-white">
                      {pendingDmCount}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      navigate("/app/chat?tab=requests");
                      onNavigate?.();
                    }}
                    title="Find people or requests"
                    className="flex h-[18px] w-[18px] items-center justify-center rounded-[5px] text-[#71717a] transition hover:bg-[#efeeec] hover:text-[#0f172a] dark:hover:bg-[#1f1f26]"
                  >
                    <HIcon icon={PlusSignIcon} size={12} />
                  </button>
                </div>
              </div>
              {!isPersonal &&
                dmMembers.slice(0, 8).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => openDirectMessage(m)}
                    className="flex h-[28px] w-full items-center gap-2 rounded-[8px] px-2 text-left text-[12px] text-[#374151] transition hover:bg-[#efeeec] dark:text-[#d4d4d8] dark:hover:bg-[#17171a]"
                  >
                    <UserAvatar
                      user={m.user}
                      size="xs"
                      online={onlineUserIds.includes(m.userId)}
                    />
                    <span className="truncate">{m.user.email}</span>
                  </button>
                ))}
              {dmThreads
                .filter((th) => isPersonal || !dmMembers.some((m) => m.userId === th.peer.id))
                .map((th) => (
                  <button
                    key={th.pairKey}
                    type="button"
                    onClick={() => {
                      navigate(`/app/chat?dm=${th.peer.id}`);
                      onNavigate?.();
                    }}
                    className={cn(
                      "flex h-[28px] w-full items-center justify-between gap-2 rounded-[8px] px-2 text-left text-[12px] transition",
                      location.pathname === "/app/chat" && searchParams.get("dm") === th.peer.id
                        ? "bg-[#eae9e7] font-medium text-[#0f172a] dark:bg-[#1d1d21] dark:text-white"
                        : "text-[#374151] hover:bg-[#efeeec] dark:text-[#d4d4d8] dark:hover:bg-[#17171a]"
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <UserAvatar
                        user={th.peer}
                        size="xs"
                        online={onlineUserIds.includes(th.peer.id)}
                      />
                      <span className="truncate">{th.peer.email}</span>
                    </span>
                    {th.unreadCount > 0 && (
                      <span className="shrink-0 rounded-full bg-[#111113] px-1.5 py-0.5 text-[9.5px] font-semibold leading-none tabular-nums text-white dark:bg-white dark:text-[#0a0a0a]">
                        {th.unreadCount}
                      </span>
                    )}
                  </button>
                ))}
              {(isPersonal || dmMembers.length === 0) && dmThreads.length === 0 && (
                <button
                  type="button"
                  onClick={() => {
                    navigate("/app/chat?tab=requests");
                    onNavigate?.();
                  }}
                  className="flex h-[28px] w-full items-center gap-2 rounded-[8px] px-2 text-[12px] text-[#8b8f98] transition hover:bg-[#efeeec] hover:text-[#111827] dark:hover:bg-[#17171a]"
                >
                  <HIcon icon={UserAdd01Icon} size={13} />
                  Find by @username
                </button>
              )}
            </div>
          </div>
        )}

        {/* CALENDAR rail section */}
        {activeSection === "calendar" && (
          <div className="space-y-0.5 pt-1">
            <p className="px-2 pb-1 text-[10.5px] font-medium text-[#8b8f98]">Schedule</p>
            <NavLink
              to="/app/calendar"
              onClick={onNavigate}
              className={({ isActive }) =>
                cn(
                  "flex h-[32px] items-center gap-2.5 rounded-[8px] px-2 text-[12.5px] transition-colors",
                  isActive
                    ? "bg-[#eae9e7] font-medium text-[#0f172a] dark:bg-[#1d1d21] dark:text-white"
                    : "text-[#52525b] hover:bg-[#efeeec] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:bg-[#17171a]"
                )
              }
            >
              <HIcon icon={Calendar03Icon} size={15} />
              Calendar
            </NavLink>
            {!isPersonal && (
              <NavLink
                to="/app/meetings"
                onClick={onNavigate}
                className={({ isActive }) =>
                  cn(
                    "flex h-[32px] items-center gap-2.5 rounded-[8px] px-2 text-[12.5px] transition-colors",
                    isActive
                      ? "bg-[#eae9e7] font-medium text-[#0f172a] dark:bg-[#1d1d21] dark:text-white"
                      : "text-[#52525b] hover:bg-[#efeeec] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:bg-[#17171a]"
                  )
                }
              >
                <HIcon icon={Video01Icon} size={15} />
                Meetings
              </NavLink>
            )}
          </div>
        )}

        {/* TEAMS rail section (unified account switcher + team controls) */}
        {activeSection === "teams" && (
          <div className="space-y-5 pt-1">
            {!isPersonal && (
              <div className="space-y-0.5">
                <p className="px-2 pb-1 text-[10.5px] font-medium text-[#8b8f98]">Organization</p>
                <NavLink
                  to="/app/teams"
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    cn(
                      "flex h-[32px] items-center gap-2.5 rounded-[8px] px-2 text-[12.5px] transition-colors",
                      isActive
                        ? "bg-[#eae9e7] font-medium text-[#0f172a] dark:bg-[#1d1d21] dark:text-white"
                        : "text-[#52525b] hover:bg-[#efeeec] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:bg-[#17171a]"
                    )
                  }
                >
                  <HIcon icon={UserGroupIcon} size={15} />
                  Members &amp; Teams
                </NavLink>
                <NavLink
                  to="/app/updates"
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    cn(
                      "flex h-[32px] items-center gap-2.5 rounded-[8px] px-2 text-[12.5px] transition-colors",
                      isActive
                        ? "bg-[#eae9e7] font-medium text-[#0f172a] dark:bg-[#1d1d21] dark:text-white"
                        : "text-[#52525b] hover:bg-[#efeeec] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:bg-[#17171a]"
                    )
                  }
                >
                  <HIcon icon={WorkUpdateIcon} size={15} />
                  Daily Updates
                </NavLink>
              </div>
            )}

            <div className="space-y-0.5">
              <p className="px-2 pb-1 text-[10.5px] font-medium text-[#8b8f98]">
                Accounts &amp; Plans
              </p>
              {workspaces.map((w) => {
                const active = w.workspaceId === wid;
                return (
                  <button
                    key={w.workspaceId}
                    type="button"
                    onClick={() => {
                      setActiveWorkspaceId(w.workspaceId);
                      qc.invalidateQueries();
                      navigate("/app");
                      onNavigate?.();
                    }}
                    className={cn(
                      "flex h-[36px] w-full items-center justify-between gap-2 rounded-[8px] px-2 text-left transition",
                      active
                        ? "bg-[#eae9e7] font-medium text-[#0f172a] dark:bg-[#1d1d21] dark:text-white"
                        : "text-[#374151] hover:bg-[#efeeec] dark:text-[#d4d4d8] dark:hover:bg-[#17171a]"
                    )}
                  >
                    <div className="min-w-0 leading-tight">
                      <p className="truncate text-[12px]">{w.name}</p>
                      <p className="text-[10px] text-[#8b8f98]">
                        {w.type === "PERSONAL" ? "Personal Plan" : `Team Plan · ${w.memberCount}`}
                      </p>
                    </div>
                    {active && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#0b6ef6]" />}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setWsType("TEAM");
                  setWsDialogOpen(true);
                }}
                className="flex h-[30px] w-full items-center gap-2 rounded-[8px] px-2 text-left text-[12px] text-[#8b8f98] transition hover:bg-[#efeeec] hover:text-[#0f172a] dark:hover:bg-[#17171a]"
              >
                <HIcon icon={PlusSignIcon} size={13} />
                Create or join team
              </button>
            </div>

            {!isPersonal && dmMembers.length > 0 && (
              <div className="space-y-0.5">
                <p className="px-2 pb-1 text-[10.5px] font-medium text-[#8b8f98]">
                  People ({members.length})
                </p>
                {dmMembers.slice(0, 6).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => openDirectMessage(m)}
                    className="flex h-[32px] w-full items-center gap-2 rounded-[8px] px-2 text-left text-[12px] text-[#374151] transition hover:bg-[#efeeec] dark:text-[#d4d4d8] dark:hover:bg-[#17171a]"
                  >
                    <UserAvatar
                      user={m.user}
                      size="xs"
                      online={onlineUserIds.includes(m.userId)}
                    />
                    <span className="truncate">{m.user.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ANALYTICS rail section */}
        {activeSection === "analytics" && (
          <div className="space-y-0.5 pt-1">
            <p className="px-2 pb-1 text-[10.5px] font-medium text-[#8b8f98]">Reporting</p>
            {(
              [
                { label: "Overview", to: "/app/analytics", active: !analyticsTabParam },
                { label: "Workload", to: "/app/analytics?tab=workload", active: analyticsTabParam === "workload" },
                { label: "Project Health", to: "/app/analytics?tab=health", active: analyticsTabParam === "health" },
              ] as const
            ).map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={onNavigate}
                className={() =>
                  cn(
                    "flex h-[32px] items-center gap-2.5 rounded-[8px] px-2 text-[12.5px] transition-colors",
                    item.active
                      ? "bg-[#eae9e7] font-medium text-[#0f172a] dark:bg-[#1d1d21] dark:text-white"
                      : "text-[#52525b] hover:bg-[#efeeec] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:bg-[#17171a]"
                  )
                }
              >
                <HIcon icon={Analytics01Icon} size={14} />
                {item.label}
              </NavLink>
            ))}
          </div>
        )}

        {/* SETTINGS rail section */}
        {activeSection === "settings" && (
          <div className="space-y-0.5 pt-1">
            <p className="px-2 pb-1 text-[10.5px] font-medium text-[#8b8f98]">Preferences</p>
            <NavLink
              to="/app/settings?tab=profile"
              onClick={onNavigate}
              className={() =>
                cn(
                  "flex h-[32px] items-center gap-2.5 rounded-[8px] px-2 text-[12.5px] transition-colors",
                  location.pathname === "/app/settings" && settingsTabParam !== "workspace"
                    ? "bg-[#eae9e7] font-medium text-[#0f172a] dark:bg-[#1d1d21] dark:text-white"
                    : "text-[#52525b] hover:bg-[#efeeec] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:bg-[#17171a]"
                )
              }
            >
              <HIcon icon={UserCircleIcon} size={15} />
              Profile &amp; Security
            </NavLink>
            <NavLink
              to="/app/settings?tab=workspace"
              onClick={onNavigate}
              className={() =>
                cn(
                  "flex h-[32px] items-center gap-2.5 rounded-[8px] px-2 text-[12.5px] transition-colors",
                  location.pathname === "/app/settings" && settingsTabParam === "workspace"
                    ? "bg-[#eae9e7] font-medium text-[#0f172a] dark:bg-[#1d1d21] dark:text-white"
                    : "text-[#52525b] hover:bg-[#efeeec] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:bg-[#17171a]"
                )
              }
            >
              <HIcon icon={Settings01Icon} size={15} />
              Workspace
            </NavLink>
            <NavLink
              to="/app/integrations"
              onClick={onNavigate}
              className={({ isActive }) =>
                cn(
                  "flex h-[32px] items-center gap-2.5 rounded-[8px] px-2 text-[12.5px] transition-colors",
                  isActive
                    ? "bg-[#eae9e7] font-medium text-[#0f172a] dark:bg-[#1d1d21] dark:text-white"
                    : "text-[#52525b] hover:bg-[#efeeec] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:bg-[#17171a]"
                )
              }
            >
              <HIcon icon={PuzzleIcon} size={15} />
              Integrations
            </NavLink>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex h-screen overflow-hidden bg-[#f9f9f8] font-sans text-[#0f172a] dark:bg-[#0d0d0f] dark:text-[#f4f4f5]">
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

      {/* Main Content Area — flush with sidebar on desktop, single rounded card with internal header border-b */}
      <div className="flex min-w-0 flex-1 overflow-hidden p-[5px] lg:pl-0">
        <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden rounded-[16px] border border-[#e6e7eb] bg-white dark:border-[#232327] dark:bg-[#111114]">
          {/* Invisible hover strip to reveal header during live meetings */}
          {meetingActive && (
            <div
              onMouseEnter={() => setHeaderPeek(true)}
              className="absolute left-0 right-0 top-0 z-30 h-3"
            />
          )}
          {/* Crisp Header — collapses during live meetings and drops down smoothly on top-edge hover */}
          <header
            onMouseLeave={() => {
              if (meetingActive) setHeaderPeek(false);
            }}
            className={cn(
              "flex h-[54px] shrink-0 items-center justify-between gap-3 border-b border-[#e6e7eb] bg-white px-4 transition-all duration-200 lg:px-5 dark:border-[#232327] dark:bg-[#111114]",
              meetingActive &&
                (headerPeek
                  ? "absolute left-0 right-0 top-0 z-40 translate-y-0 opacity-100"
                  : "pointer-events-none absolute left-0 right-0 top-0 z-40 -translate-y-full opacity-0")
            )}
          >
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border border-[#e5e7eb] text-[#52525b] lg:hidden dark:border-[#27272c]"
            >
              <HIcon icon={Menu01Icon} size={15} />
            </button>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => navigate(-1)}
                aria-label="Go back"
                className="flex h-7 w-7 items-center justify-center rounded-[7px] text-[#71717a] transition hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:bg-[#1c1c22] dark:hover:text-white"
              >
                <HIcon icon={ArrowLeft01Icon} size={14} />
              </button>
              <button
                type="button"
                onClick={() => navigate(1)}
                aria-label="Go forward"
                className="flex h-7 w-7 items-center justify-center rounded-[7px] text-[#71717a] transition hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:bg-[#1c1c22] dark:hover:text-white"
              >
                <HIcon icon={ArrowRight01Icon} size={14} />
              </button>
            </div>
            <span className="shrink-0 text-[13.5px] font-medium text-[#52525b] dark:text-[#a1a1aa]">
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
              onClick={() => setNotificationsOpen(true)}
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

          <main
            className={cn(
              "flex-1",
              location.pathname === "/app/chat" || meetingActive
                ? "overflow-hidden"
                : "overflow-y-auto px-5 py-5 lg:px-6"
            )}
          >
            <Outlet
              context={
                {
                  openTask: (taskId: string) => setSelectedTaskId(taskId),
                  openQuickTask: (defaults = {}) => {
                    setQuickTaskDefaults(defaults);
                    setQuickTaskOpen(true);
                  },
                  openCreateProject: () => setProjOpen(true),
                  setSidebarOpen: (open: boolean) => {
                    setSuppressHover(!open);
                    setPanelOpen(open);
                  },
                  sidebarOpen: panelOpen,
                  setMeetingActive: (active: boolean) => {
                    setMeetingActive(active);
                    if (!active) setHeaderPeek(false);
                  },
                  searchQuery,
                } satisfies OutletContextValue
              }
            />
          </main>
        </div>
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
            <DialogTitle>New Space</DialogTitle>
            <DialogDescription>
              Creates a space board, list, calendar, timeline, and linked chat channel.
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
                <Label>Space Name</Label>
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
              <div className="flex items-center justify-between">
                <Label>Description</Label>
                <span className="text-[11px] tabular-nums text-[#8b8f98]">
                  {pDesc.length}/140
                </span>
              </div>
              <Textarea
                value={pDesc}
                onChange={(e) => setPDesc(e.target.value.slice(0, 140))}
                maxLength={140}
                rows={2}
                placeholder="Manage tasks, owners, timelines, and deliverables."
                className="mt-1.5 resize-none"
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
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Start date</Label>
                <DatePicker
                  value={pStartDate}
                  onChange={setPStartDate}
                  disablePast={false}
                  className="mt-1.5 h-9 rounded-[10px]"
                />
              </div>
              <div>
                <Label>Due date</Label>
                <DatePicker
                  value={pDueDate}
                  onChange={setPDueDate}
                  className="mt-1.5 h-9 rounded-[10px]"
                />
              </div>
            </div>
            {!isPersonal && (
              <div className="flex items-center justify-between rounded-[10px] border border-[#eceef1] bg-[#f9f9f8] px-3 py-2 dark:border-[#232327] dark:bg-[#16161b]">
                <div className="flex items-center gap-2">
                  <HIcon icon={LockIcon} size={14} className="text-[#71717a]" />
                  <div>
                    <p className="text-[12.5px] font-medium text-[#0f172a] dark:text-white">
                      Private space
                    </p>
                    <p className="text-[11px] text-[#8b8f98]">
                      Marks this space as restricted
                    </p>
                  </div>
                </div>
                <Switch checked={pIsPrivate} onCheckedChange={setPIsPrivate} />
              </div>
            )}
            <div>
              <Label>Icon theme color</Label>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {PROJECT_COLOR_PALETTE.map((c) => {
                  const taken = usedProjectColors.has(c.toLowerCase());
                  return (
                    <button
                      key={c}
                      type="button"
                      disabled={taken}
                      title={taken ? "Already used by another space" : c}
                      onClick={() => setPColor(c)}
                      className={cn(
                        "relative h-6 w-6 rounded-full transition",
                        taken && "cursor-not-allowed opacity-20",
                        pColor.toLowerCase() === c.toLowerCase() &&
                          !taken &&
                          "ring-2 ring-[#a1a1aa] ring-offset-2"
                      )}
                      style={{ backgroundColor: c }}
                    />
                  );
                })}
              </div>
              {PROJECT_COLOR_PALETTE.every((c) => usedProjectColors.has(c.toLowerCase())) && (
                <p className="mt-1.5 text-[11px] text-[#8b8f98]">
                  All 12 preset colors are in use.
                </p>
              )}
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
                {createProjectMutation.isPending ? "Creating..." : "Create Space"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Space Modal */}
      <Dialog
        open={Boolean(editProj)}
        onOpenChange={(open) => {
          if (!open) setEditProj(null);
        }}
      >
        <DialogContent className="border-[#e5e7eb] shadow-none">
          <DialogHeader>
            <DialogTitle>Edit Space</DialogTitle>
            <DialogDescription>
              Update space details, dates, color badge, or privacy.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!editProj || !epName.trim() || !epKey.trim()) return;
              updateProjectMutation.mutate({
                id: editProj.id,
                body: {
                  name: epName.trim(),
                  key: epKey.trim().toUpperCase(),
                  description: epDesc.trim(),
                  color: epColor,
                  teamId: epTeam || null,
                  isPrivate: isPersonal ? false : epIsPrivate,
                  startDate: epStartDate || null,
                  dueDate: epDueDate || null,
                },
                successMessage: "Space updated",
              });
            }}
            className="space-y-3.5"
          >
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <Label>Space Name</Label>
                <Input
                  value={epName}
                  onChange={(e) => setEpName(e.target.value)}
                  className="mt-1.5"
                  required
                />
              </div>
              <div>
                <Label>Key</Label>
                <Input
                  value={epKey}
                  onChange={(e) => setEpKey(e.target.value.toUpperCase().slice(0, 6))}
                  className="mt-1.5"
                  required
                />
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between">
                <Label>Description</Label>
                <span className="text-[11px] tabular-nums text-[#8b8f98]">
                  {epDesc.length}/140
                </span>
              </div>
              <Textarea
                value={epDesc}
                onChange={(e) => setEpDesc(e.target.value.slice(0, 140))}
                maxLength={140}
                rows={2}
                placeholder="Short summary of goals and scope."
                className="mt-1.5 resize-none"
              />
            </div>
            {teams.length > 0 && (
              <div>
                <Label>Team (optional)</Label>
                <Select value={epTeam} onValueChange={setEpTeam}>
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
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Start date</Label>
                <DatePicker
                  value={epStartDate}
                  onChange={setEpStartDate}
                  disablePast={false}
                  className="mt-1.5 h-9 rounded-[10px]"
                />
              </div>
              <div>
                <Label>Due date</Label>
                <DatePicker
                  value={epDueDate}
                  onChange={setEpDueDate}
                  className="mt-1.5 h-9 rounded-[10px]"
                />
              </div>
            </div>
            {!isPersonal && (
              <div className="flex items-center justify-between rounded-[10px] border border-[#eceef1] bg-[#f9f9f8] px-3 py-2 dark:border-[#232327] dark:bg-[#16161b]">
                <div className="flex items-center gap-2">
                  <HIcon icon={LockIcon} size={14} className="text-[#71717a]" />
                  <div>
                    <p className="text-[12.5px] font-medium text-[#0f172a] dark:text-white">
                      Private space
                    </p>
                    <p className="text-[11px] text-[#8b8f98]">
                      Marks this space as restricted
                    </p>
                  </div>
                </div>
                <Switch checked={epIsPrivate} onCheckedChange={setEpIsPrivate} />
              </div>
            )}
            <div>
              <Label>Icon theme color</Label>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {PROJECT_COLOR_PALETTE.map((c) => {
                  const taken = usedOtherProjectColors.has(c.toLowerCase());
                  return (
                    <button
                      key={c}
                      type="button"
                      disabled={taken}
                      title={taken ? "Already used by another space" : c}
                      onClick={() => setEpColor(c)}
                      className={cn(
                        "h-6 w-6 rounded-full transition",
                        taken && "cursor-not-allowed opacity-20",
                        epColor.toLowerCase() === c.toLowerCase() &&
                          "ring-2 ring-[#a1a1aa] ring-offset-2"
                      )}
                      style={{ backgroundColor: c }}
                    />
                  );
                })}
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditProj(null)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={updateProjectMutation.isPending}
                className="bg-[#0b6ef6] text-white hover:bg-[#095bd1]"
              >
                {updateProjectMutation.isPending ? "Saving..." : "Save Changes"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Create Channel Modal */}
      <Dialog
        open={chOpen}
        onOpenChange={(open) => {
          setChOpen(open);
          if (!open) setChProjectId("");
        }}
      >
        <DialogContent className="border-[#e5e7eb] shadow-none">
          <DialogHeader>
            <DialogTitle>
              {chProjectId
                ? `Add Channel to ${activeProjects.find((p) => p.id === chProjectId)?.name || "Space"}`
                : "Add Channel"}
            </DialogTitle>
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
            {!isPersonal && (
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <Label>Channel type</Label>
                  <Select value={chKind} onValueChange={(v) => setChKind(v as ChannelKind)}>
                    <SelectTrigger className="mt-1.5 h-9 text-[12.5px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="TEXT">Text</SelectItem>
                      {can("projects:manage") && (
                        <SelectItem value="ANNOUNCEMENT">Announcements</SelectItem>
                      )}
                      <SelectItem value="FORUM">Forum topics</SelectItem>
                      <SelectItem value="VOICE">Voice room</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Category</Label>
                  <Select value={chCategoryId || "none"} onValueChange={setChCategoryId}>
                    <SelectTrigger className="mt-1.5 h-9 text-[12.5px]">
                      <SelectValue placeholder="None" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      {channelCategories.map((cat) => (
                        <SelectItem key={cat.id} value={cat.id}>
                          {cat.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}
            {!isPersonal && (
              <>
                <div className="flex items-center justify-between rounded-[10px] border border-[#eceef1] bg-[#f9f9f8] px-3 py-2 dark:border-[#232327] dark:bg-[#16161b]">
                  <div className="flex items-center gap-2">
                    <HIcon icon={LockIcon} size={14} className="text-[#71717a]" />
                    <div>
                      <p className="text-[12.5px] font-medium text-[#0f172a] dark:text-white">
                        Private channel
                      </p>
                      <p className="text-[11px] text-[#8b8f98]">
                        Only invited members can view and message
                      </p>
                    </div>
                  </div>
                  <Switch checked={chIsPrivate} onCheckedChange={setChIsPrivate} />
                </div>
                {chIsPrivate && dmMembers.length > 0 && (
                  <div className="max-h-36 space-y-1 overflow-y-auto rounded-[10px] border border-[#eceef1] p-2 dark:border-[#232327]">
                    <p className="px-1 text-[10.5px] font-medium text-[#8b8f98]">
                      Invite members
                    </p>
                    {dmMembers.map((m) => {
                      const checked = chMemberIds.includes(m.userId);
                      return (
                        <label
                          key={m.userId}
                          className="flex cursor-pointer items-center gap-2 rounded-[7px] px-1.5 py-1 text-[12px] hover:bg-[#f2f3f5] dark:hover:bg-[#1c1c22]"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setChMemberIds((prev) =>
                                e.target.checked
                                  ? [...prev, m.userId]
                                  : prev.filter((id) => id !== m.userId)
                              )
                            }
                            className="h-3.5 w-3.5 accent-[#111113]"
                          />
                          <UserAvatar user={m.user} size="xs" className="h-5 w-5" />
                          <span className="truncate">{m.user.name}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </>
            )}
            <DialogFooter>
              <Button type="submit" disabled={createChannelMutation.isPending}>
                Create Channel
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Create Channel Category Modal */}
      <Dialog open={catOpen} onOpenChange={setCatOpen}>
        <DialogContent className="max-w-sm border-[#e5e7eb] shadow-none">
          <DialogHeader>
            <DialogTitle>New Category</DialogTitle>
            <DialogDescription>
              Group channels into collapsible sections in the sidebar.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (catName.trim()) createCategoryMutation.mutate();
            }}
            className="space-y-3"
          >
            <div>
              <Label>Category name</Label>
              <Input
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="Engineering, General, Voice..."
                className="mt-1.5"
                required
                maxLength={40}
              />
            </div>
            <DialogFooter>
              <Button type="submit" disabled={createCategoryMutation.isPending}>
                Create Category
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

      {/* Create / Join Workspace Modal (1 Personal + max 2 Team Plans) */}
      <Dialog open={wsDialogOpen} onOpenChange={setWsDialogOpen}>
        <DialogContent className="border-[#e5e7eb] shadow-none">
          {(() => {
            const ownedPersonal = workspaces.filter(
              (w) => w.type === "PERSONAL" && w.role === "OWNER"
            ).length;
            const ownedTeam = workspaces.filter(
              (w) => w.type === "TEAM" && w.role === "OWNER"
            ).length;
            const atTeamLimit = ownedTeam >= 2;
            const canCreatePersonal = ownedPersonal < 1;
            const effectiveType = !canCreatePersonal ? "TEAM" : wsType;
            return (
              <>
                <DialogHeader>
                  <DialogTitle>Team Plan</DialogTitle>
                  <DialogDescription>
                    Personal Plan: {ownedPersonal}/1 · Team Plan: {ownedTeam}/2 owned workspaces.
                  </DialogDescription>
                </DialogHeader>
                {atTeamLimit && !canCreatePersonal ? (
                  <p className="rounded-[10px] border border-[#e5e7eb] bg-[#f9f9f8] px-3 py-2.5 text-[12.5px] text-[#52525b] dark:border-[#27272c] dark:bg-[#17171b] dark:text-[#a1a1aa]">
                    You&apos;ve reached the limit of 2 Team Plan workspaces. You can still join another team with an invite code below.
                  </p>
                ) : (
                  <form onSubmit={handleCreateWorkspace} className="space-y-3">
                    <div>
                      <Label>Team workspace name</Label>
                      <Input
                        value={wsName}
                        onChange={(e) => setWsName(e.target.value)}
                        placeholder="e.g. Design Team"
                        className="mt-1.5"
                      />
                    </div>
                    {canCreatePersonal && (
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant={effectiveType === "TEAM" ? "default" : "outline"}
                          onClick={() => setWsType("TEAM")}
                        >
                          Team Plan ({ownedTeam}/2)
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={effectiveType === "PERSONAL" ? "default" : "outline"}
                          onClick={() => setWsType("PERSONAL")}
                        >
                          Personal Plan ({ownedPersonal}/1)
                        </Button>
                      </div>
                    )}
                    <DialogFooter>
                      <Button type="submit" disabled={!wsName.trim()}>
                        Create Team Plan
                      </Button>
                    </DialogFooter>
                  </form>
                )}
              </>
            );
          })()}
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

      {/* Rename Workspace Modal */}
      <Dialog
        open={Boolean(renameWs)}
        onOpenChange={(open) => {
          if (!open) setRenameWs(null);
        }}
      >
        <DialogContent className="max-w-sm rounded-[16px] border-[#e5e7eb] shadow-none dark:border-[#27272c] dark:bg-[#111114]">
          <DialogHeader>
            <DialogTitle className="text-[16px]">Rename workspace</DialogTitle>
            <DialogDescription className="text-[12.5px]">
              Update the display name for {renameWs?.name}.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleRenameWs} className="space-y-3">
            <div>
              <Label>Workspace name</Label>
              <Input
                value={renameWsName}
                onChange={(e) => setRenameWsName(e.target.value)}
                maxLength={80}
                autoFocus
                className="mt-1.5 h-9 rounded-[9px]"
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setRenameWs(null)}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={renameWsName.trim().length < 2}>
                Save name
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Leave Workspace Modal */}
      <Dialog
        open={Boolean(leaveWs)}
        onOpenChange={(open) => {
          if (!open) setLeaveWs(null);
        }}
      >
        <DialogContent className="max-w-sm rounded-[16px] border-[#e5e7eb] shadow-none dark:border-[#27272c] dark:bg-[#111114]">
          <DialogHeader>
            <DialogTitle className="text-[16px]">Leave {leaveWs?.name}</DialogTitle>
            <DialogDescription className="text-[12.5px]">
              You will lose access to all spaces and channels here, and your open tasks will be unassigned.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setLeaveWs(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={handleLeaveWs}
            >
              Leave workspace
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Workspace Modal */}
      <Dialog
        open={Boolean(deleteWs)}
        onOpenChange={(open) => {
          if (!open) setDeleteWs(null);
        }}
      >
        <DialogContent className="max-w-sm rounded-[16px] border-[#e5e7eb] shadow-none dark:border-[#27272c] dark:bg-[#111114]">
          <DialogHeader>
            <DialogTitle className="text-[16px]">Delete workspace</DialogTitle>
            <DialogDescription className="text-[12.5px]">
              Type{" "}
              <span className="font-semibold text-[#0f172a] dark:text-white">
                {deleteWs?.name}
              </span>{" "}
              to permanently delete it and all its data.
            </DialogDescription>
          </DialogHeader>
          <Input
            value={deleteWsConfirm}
            onChange={(e) => setDeleteWsConfirm(e.target.value)}
            placeholder={deleteWs?.name}
            className="h-9 rounded-[9px]"
          />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDeleteWs(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={deleteWsConfirm !== deleteWs?.name}
              onClick={handleDeleteWs}
            >
              Delete permanently
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <QuickTaskModal
        open={quickTaskOpen}
        onOpenChange={setQuickTaskOpen}
        defaultProjectId={quickTaskDefaults.projectId}
        defaultDueDate={quickTaskDefaults.dueDate}
      />
      <TaskDetailDrawer taskId={selectedTaskId} onClose={() => setSelectedTaskId(null)} />
      <NotificationsDrawer
        open={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        onOpenTask={(taskId) => setSelectedTaskId(taskId)}
      />
    </div>
  );
}
