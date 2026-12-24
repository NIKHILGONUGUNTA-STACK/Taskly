import { useEffect, useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  HiOutlineBars3,
  HiOutlineBellAlert,
  HiOutlineCalendarDays,
  HiOutlineChartBar,
  HiOutlineChatBubbleLeftRight,
  HiOutlineCheckCircle,
  HiOutlineChevronUpDown,
  HiOutlineCog6Tooth,
  HiOutlineFolder,
  HiOutlineHome,
  HiOutlineInbox,
  HiOutlineMagnifyingGlass,
  HiOutlineMoon,
  HiOutlinePlus,
  HiOutlinePuzzlePiece,
  HiOutlineArrowRightOnRectangle,
  HiOutlineSun,
  HiOutlineUserGroup,
  HiOutlineVideoCamera,
  HiOutlineClipboardDocumentList,
  HiOutlineXMark,
} from "react-icons/hi2";
import { toast } from "sonner";
import type { SearchResultDTO, WorkspaceMembership } from "@taskly/shared";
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
import { RoleBadge, TasklyLogo, UserAvatar } from "@/components/shared";
import { QuickTaskModal } from "@/components/tasks/QuickTaskModal";
import { TaskDetailDrawer } from "@/components/tasks/TaskDetailDrawer";
import { Badge } from "@/components/ui/badge";

const NAV_MAIN = [
  { to: "/app", icon: HiOutlineHome, label: "Dashboard", end: true },
  { to: "/app/inbox", icon: HiOutlineInbox, label: "Inbox", badge: "inbox" as const },
  { to: "/app/projects", icon: HiOutlineFolder, label: "Projects" },
  { to: "/app/tasks", icon: HiOutlineCheckCircle, label: "My Tasks" },
  { to: "/app/calendar", icon: HiOutlineCalendarDays, label: "Calendar" },
  { to: "/app/updates", icon: HiOutlineClipboardDocumentList, label: "Daily Updates" },
];

const NAV_COLLAB = [
  { to: "/app/chat", icon: HiOutlineChatBubbleLeftRight, label: "Chat" },
  { to: "/app/meetings", icon: HiOutlineVideoCamera, label: "Meetings" },
  { to: "/app/teams", icon: HiOutlineUserGroup, label: "Teams & Roles" },
  { to: "/app/analytics", icon: HiOutlineChartBar, label: "Analytics" },
  { to: "/app/integrations", icon: HiOutlinePuzzlePiece, label: "Integrations" },
];

export interface OutletContextValue {
  openTask: (taskId: string) => void;
  openQuickTask: (defaults?: { projectId?: string; dueDate?: string }) => void;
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
  const qc = useQueryClient();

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

  const wid = activeWorkspace?.workspaceId;

  const { data: inboxItems } = useQuery({
    queryKey: ["inbox", wid, "UNREAD"],
    queryFn: () => api.get<{ id: string }[]>(`/workspaces/${wid}/inbox?filter=UNREAD`),
    enabled: Boolean(wid),
  });
  const unreadCount = inboxItems?.length ?? 0;

  const { data: searchResults } = useQuery({
    queryKey: ["search", wid, searchQuery],
    queryFn: () =>
      api.get<SearchResultDTO>(
        `/workspaces/${wid}/search?q=${encodeURIComponent(searchQuery)}`
      ),
    enabled: Boolean(wid && searchOpen && searchQuery.trim().length > 0),
  });

  // Ctrl+K command palette shortcut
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

  // Real-time Socket.IO cache invalidation & toast notifications
  useEffect(() => {
    const sock = getSocket();
    if (!sock || !wid) return;

    const onInbox = (item: { title?: string }) => {
      toast.info(item.title || "New inbox notification");
      qc.invalidateQueries({ queryKey: ["inbox", wid] });
      qc.invalidateQueries({ queryKey: ["dashboard", wid] });
    };
    const onTaskChange = () => {
      qc.invalidateQueries({ queryKey: ["tasks", wid] });
      qc.invalidateQueries({ queryKey: ["projects", wid] });
      qc.invalidateQueries({ queryKey: ["dashboard", wid] });
      qc.invalidateQueries({ queryKey: ["calendar", wid] });
    };
    const onUpdate = () => {
      qc.invalidateQueries({ queryKey: ["updates", wid] });
      qc.invalidateQueries({ queryKey: ["dashboard", wid] });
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

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col bg-card px-3.5 py-4">
      <div className="flex items-center justify-between px-1.5 pb-4">
        <TasklyLogo />
        <button
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted lg:hidden"
        >
          <HiOutlineXMark className="h-5 w-5" />
        </button>
      </div>

      {/* Workspace Switcher */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className="mb-4 flex w-full items-center justify-between rounded-xl border border-border/80 bg-canvas/70 px-3 py-2.5 text-left transition hover:border-primary/40">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-foreground">
                {activeWorkspace?.name || "Select Workspace"}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {activeWorkspace?.type === "PERSONAL" ? "Personal Space" : `${activeWorkspace?.memberCount ?? 0} members`}
                {role ? ` · ${role.replace("_", " ")}` : ""}
              </p>
            </div>
            <HiOutlineChevronUpDown className="h-4 w-4 shrink-0 text-muted-foreground" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-60" align="start">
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
                <p className="truncate text-sm font-medium">{w.name}</p>
                <p className="text-[11px] text-muted-foreground">{w.type}</p>
              </div>
              {w.workspaceId === wid && (
                <Badge variant="default" className="text-[10px]">
                  Active
                </Badge>
              )}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => setWsDialogOpen(true)}>
            <HiOutlinePlus className="h-4 w-4 text-primary" />
            Create or join workspace
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <nav className="flex-1 space-y-5 overflow-y-auto pr-0.5">
        <div className="space-y-1">
          {NAV_MAIN.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                cn(
                  "flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition-all",
                  isActive
                    ? "bg-primary/10 text-primary shadow-sm"
                    : "text-muted-foreground hover:bg-muted/80 hover:text-foreground"
                )
              }
            >
              <span className="flex items-center gap-3">
                <item.icon className="h-[18px] w-[18px]" />
                {item.label}
              </span>
              {item.badge === "inbox" && unreadCount > 0 && (
                <Badge variant="solid" className="h-5 min-w-5 justify-center px-1.5 text-[10px]">
                  {unreadCount}
                </Badge>
              )}
            </NavLink>
          ))}
        </div>

        <div>
          <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/80">
            Collaborate
          </p>
          <div className="space-y-1">
            {NAV_COLLAB.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all",
                    isActive
                      ? "bg-primary/10 text-primary shadow-sm"
                      : "text-muted-foreground hover:bg-muted/80 hover:text-foreground"
                  )
                }
              >
                <item.icon className="h-[18px] w-[18px]" />
                {item.label}
              </NavLink>
            ))}
          </div>
        </div>
      </nav>

      {/* Subtle role & JWT security card at bottom matching mockup feel */}
      <div className="mt-4 space-y-2 border-t border-border/70 pt-3">
        <div className="rounded-2xl bg-brand-900 p-3.5 text-white dark:bg-primary/20">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">Workspace Role</span>
            {role && <RoleBadge role={role} />}
          </div>
          <p className="mt-1.5 text-[11px] text-blue-100/80">
            {role === "TEAM_LEAD" || role === "OWNER" || role === "ADMIN"
              ? "You can assign tasks, review submissions, and manage projects."
              : role === "VIEWER"
              ? "Read-only stakeholder access across workspace views."
              : "Update tasks, post daily standups, and collaborate live."}
          </p>
        </div>

        <NavLink
          to="/app/settings"
          onClick={() => setMobileOpen(false)}
          className={({ isActive }) =>
            cn(
              "flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition",
              isActive
                ? "bg-primary/10 text-primary"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )
          }
        >
          <HiOutlineCog6Tooth className="h-[18px] w-[18px]" />
          Settings
        </NavLink>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-canvas">
      {/* Desktop Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r border-border/80 lg:block">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/40 backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 h-full w-64 shadow-2xl">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Topbar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-border/70 bg-card/90 px-4 backdrop-blur-md lg:px-7">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-xl p-2 text-muted-foreground hover:bg-muted lg:hidden"
              aria-label="Open menu"
            >
              <HiOutlineBars3 className="h-5 w-5" />
            </button>
            <button
              onClick={() => setSearchOpen(true)}
              className="flex h-10 w-full max-w-md items-center justify-between rounded-full border border-input bg-canvas/80 px-4 text-sm text-muted-foreground transition hover:border-primary/40"
            >
              <span className="flex items-center gap-2.5 truncate">
                <HiOutlineMagnifyingGlass className="h-4 w-4 shrink-0" />
                Type here to search tasks, projects, chat...
              </span>
              <kbd className="hidden rounded-md border bg-card px-1.5 py-0.5 text-[10px] font-semibold sm:inline-block">
                Ctrl K
              </kbd>
            </button>
          </div>

          <div className="flex items-center gap-2.5">
            {can("tasks:create") && (
              <Button
                size="sm"
                className="h-9 rounded-full px-4 shadow-sm"
                onClick={() => {
                  setQuickTaskDefaults({});
                  setQuickTaskOpen(true);
                }}
              >
                <HiOutlinePlus className="h-4 w-4" />
                <span className="hidden sm:inline">Add New Task</span>
              </Button>
            )}

            <Button
              variant="ghost"
              size="icon"
              onClick={toggleDarkMode}
              title="Toggle theme"
            >
              {darkMode ? <HiOutlineSun className="h-[18px] w-[18px]" /> : <HiOutlineMoon className="h-[18px] w-[18px]" />}
            </Button>

            <Button
              variant="ghost"
              size="icon"
              className="relative"
              onClick={() => navigate("/app/inbox")}
              title="Inbox notifications"
            >
              <HiOutlineBellAlert className="h-[18px] w-[18px]" />
              {unreadCount > 0 && (
                <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-card" />
              )}
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="flex items-center gap-2 rounded-full p-0.5 transition hover:ring-2 hover:ring-primary/25">
                  <UserAvatar user={user} size="sm" online />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>
                  <p className="text-sm font-semibold text-foreground">{user?.name}</p>
                  <p className="truncate text-xs font-normal text-muted-foreground">{user?.email}</p>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => navigate("/app/settings")}>
                  <HiOutlineCog6Tooth className="h-4 w-4" />
                  Profile & Security
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={async () => {
                    await logout();
                    navigate("/login");
                  }}
                  className="text-rose-600 focus:text-rose-600"
                >
                  <HiOutlineArrowRightOnRectangle className="h-4 w-4" />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {/* Page Content */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 lg:p-7">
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
        <DialogContent className="max-w-xl p-0 gap-0 overflow-hidden">
          <div className="flex items-center border-b px-4">
            <HiOutlineMagnifyingGlass className="h-4 w-4 text-muted-foreground" />
            <input
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tasks, projects, teammates, meetings, chat..."
              className="h-12 w-full bg-transparent px-3 text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
          <div className="max-h-96 overflow-y-auto p-3 space-y-3">
            {!searchQuery.trim() && (
              <p className="py-8 text-center text-xs text-muted-foreground">
                Start typing to search across everything in {activeWorkspace?.name}.
              </p>
            )}
            {searchResults && (
              <>
                {searchResults.tasks.length > 0 && (
                  <div>
                    <p className="px-2 pb-1 text-[11px] font-semibold uppercase text-muted-foreground">Tasks</p>
                    {searchResults.tasks.map((t) => (
                      <button
                        key={t.id}
                        onClick={() => {
                          setSearchOpen(false);
                          setSelectedTaskId(t.id);
                        }}
                        className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm hover:bg-muted"
                      >
                        <span className="truncate">
                          <span className="mr-2 font-mono text-xs text-primary">{t.code}</span>
                          {t.title}
                        </span>
                        <span className="ml-2 shrink-0 text-xs text-muted-foreground">{t.projectName}</span>
                      </button>
                    ))}
                  </div>
                )}
                {searchResults.projects.length > 0 && (
                  <div>
                    <p className="px-2 pb-1 text-[11px] font-semibold uppercase text-muted-foreground">Projects</p>
                    {searchResults.projects.map((p) => (
                      <button
                        key={p.id}
                        onClick={() => {
                          setSearchOpen(false);
                          navigate(`/app/projects?project=${p.id}`);
                        }}
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm hover:bg-muted"
                      >
                        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: p.color }} />
                        <span className="font-medium">{p.name}</span>
                        <span className="text-xs text-muted-foreground">({p.key})</span>
                      </button>
                    ))}
                  </div>
                )}
                {searchResults.meetings.length > 0 && (
                  <div>
                    <p className="px-2 pb-1 text-[11px] font-semibold uppercase text-muted-foreground">Meetings</p>
                    {searchResults.meetings.map((m) => (
                      <button
                        key={m.id}
                        onClick={() => {
                          setSearchOpen(false);
                          navigate("/app/meetings");
                        }}
                        className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm hover:bg-muted"
                      >
                        <span>{m.title}</span>
                        <Badge variant="indigo">{m.status}</Badge>
                      </button>
                    ))}
                  </div>
                )}
                {searchResults.messages.length > 0 && (
                  <div>
                    <p className="px-2 pb-1 text-[11px] font-semibold uppercase text-muted-foreground">Chat</p>
                    {searchResults.messages.map((m) => (
                      <button
                        key={m.id}
                        onClick={() => {
                          setSearchOpen(false);
                          navigate(`/app/chat?channel=${m.channelId}`);
                        }}
                        className="flex w-full flex-col rounded-xl px-3 py-2 text-left text-sm hover:bg-muted"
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
                      No results for "{searchQuery}".
                    </p>
                  )}
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Create / Join Workspace Dialog */}
      <Dialog open={wsDialogOpen} onOpenChange={setWsDialogOpen}>
        <DialogContent>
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

      {/* Quick Task Composer & Task Detail Drawer */}
      <QuickTaskModal
        open={quickTaskOpen}
        onOpenChange={setQuickTaskOpen}
        defaultProjectId={quickTaskDefaults.projectId}
        defaultDueDate={quickTaskDefaults.dueDate}
      />
      <TaskDetailDrawer
        taskId={selectedTaskId}
        onClose={() => setSelectedTaskId(null)}
      />
    </div>
  );
}
