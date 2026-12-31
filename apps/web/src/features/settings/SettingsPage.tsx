import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  AlertCircleIcon,
  ArrowRight01Icon,
  Building02Icon,
  CheckmarkCircle02Icon,
  Copy01Icon,
  Delete01Icon,
  GithubIcon,
  GlobeIcon,
  LaptopIcon,
  LockIcon,
  Logout01Icon,
  Mail01Icon,
  Shield01Icon,
  SmartPhone01Icon,
  UserCircleIcon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import type { SessionDTO, WorkspaceRole } from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useE2EE } from "@/hooks/useE2EE";
import { E2EESetupDialog, type E2EEDialogMode } from "@/components/chat/E2EESetupDialog";
import { cn } from "@/lib/utils";
import { UserAvatar } from "@/components/shared";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input, Label, Textarea } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/primitives";

const AVATAR_COLORS = [
  "#111113",
  "#0b6ef6",
  "#0ea5e9",
  "#10b981",
  "#f59e0b",
  "#ef4444",
  "#8b5cf6",
  "#ec4899",
];

const COMMON_TIMEZONES = [
  "UTC",
  "Asia/Kolkata",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Berlin",
  "Europe/Paris",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
];

const ROLE_DISPLAY: Record<WorkspaceRole, string> = {
  OWNER: "Owner",
  ADMIN: "Admin",
  TEAM_LEAD: "Team lead",
  MEMBER: "Member",
  VIEWER: "Viewer",
};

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

function describeUserAgent(ua?: string | null): { label: string; isMobile: boolean } {
  if (!ua) return { label: "Unknown device", isMobile: false };
  const isMobile = /Mobile|Android|iPhone|iPad/i.test(ua);
  const browser = ua.includes("Edg/")
    ? "Edge"
    : ua.includes("Chrome/")
    ? "Chrome"
    : ua.includes("Firefox/")
    ? "Firefox"
    : ua.includes("Safari/") && !ua.includes("Chrome/")
    ? "Safari"
    : "Browser";
  const os = ua.includes("Windows")
    ? "Windows"
    : ua.includes("Mac OS X")
    ? "macOS"
    : ua.includes("Android")
    ? "Android"
    : ua.includes("iPhone") || ua.includes("iPad")
    ? "iOS"
    : ua.includes("Linux")
    ? "Linux"
    : "Unknown OS";
  return { label: `${browser} on ${os}`, isMobile };
}

function fmtDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return format(d, "MMM d, yyyy · HH:mm");
}

export function SettingsPage() {
  const {
    user,
    workspaces,
    activeWorkspace,
    setActiveWorkspaceId,
    refreshSession,
    logout,
    can,
  } = useAuth();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const tabParam = params.get("tab") === "workspace" ? "workspace" : "profile";
  const canUpdateWorkspace = can("workspace:update");
  const canManageEmail = can("integrations:manage");
  const wid = activeWorkspace?.workspaceId;

  // Profile state
  const [name, setName] = useState(user?.name ?? "");
  const [username, setUsername] = useState(user?.username ?? "");
  const [jobTitle, setJobTitle] = useState(user?.jobTitle ?? "");
  const [githubUsername, setGithubUsername] = useState(user?.githubUsername ?? "");
  const [invitePrivacy, setInvitePrivacy] = useState<"OPEN" | "LINK_ONLY" | "PAUSED">(
    user?.invitePrivacy ?? "OPEN"
  );
  const [bio, setBio] = useState(user?.bio ?? "");
  const [timezone, setTimezone] = useState(
    user?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC"
  );
  const [avatarColor, setAvatarColor] = useState(user?.avatarColor ?? "#111113");

  // Password state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // E2EE key management state
  const e2ee = useE2EE();
  const [e2eeDialog, setE2EEDialog] = useState<E2EEDialogMode>(null);

  // Workspace state
  const [wsName, setWsName] = useState(activeWorkspace?.name ?? "");
  const [wsDesc, setWsDesc] = useState(activeWorkspace?.description ?? "");
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmName, setDeleteConfirmName] = useState("");

  useEffect(() => {
    if (!user) return;
    setName(user.name);
    setUsername(user.username ?? "");
    setJobTitle(user.jobTitle ?? "");
    setGithubUsername(user.githubUsername ?? "");
    setInvitePrivacy(user.invitePrivacy ?? "OPEN");
    setBio(user.bio ?? "");
    setTimezone(user.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC");
    setAvatarColor(user.avatarColor || "#111113");
  }, [user]);

  useEffect(() => {
    if (!activeWorkspace) return;
    setWsName(activeWorkspace.name);
    setWsDesc(activeWorkspace.description ?? "");
  }, [activeWorkspace]);

  const timezoneOptions = useMemo(() => {
    const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return Array.from(new Set([...COMMON_TIMEZONES, browserTz, timezone].filter(Boolean))).sort();
  }, [timezone]);

  const { data: sessions = [], isLoading: sessionsLoading } = useQuery({
    queryKey: ["sessions"],
    queryFn: () => api.get<SessionDTO[]>("/auth/sessions"),
    enabled: tabParam === "profile",
  });

  const { data: emailStatus } = useQuery({
    queryKey: ["email-status", wid],
    queryFn: () =>
      api.get<{
        configured: boolean;
        mode: "smtp" | "console";
        host: string | null;
        port: number | null;
        secure: boolean;
        from: string;
        hasAuth: boolean;
      }>(`/workspaces/${wid}/email/status`),
    enabled: Boolean(wid && tabParam === "workspace" && canManageEmail),
  });

  const verifyEmailMutation = useMutation({
    mutationFn: () =>
      api.post<{ ok: boolean; mode: "smtp" | "console"; error?: string }>(
        `/workspaces/${wid}/email/verify`,
        {}
      ),
    onSuccess: (res) => {
      if (res.ok) toast.success("SMTP connection verified");
      else toast.error(res.error || "SMTP not configured");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const testEmailMutation = useMutation({
    mutationFn: () =>
      api.post<{ ok: boolean; to: string; mode: "console" | "provider" }>(
        `/workspaces/${wid}/email/test`,
        {}
      ),
    onSuccess: (res) => {
      if (res.mode === "console") {
        toast.info(`Console mode: test email logged for ${res.to}`);
      } else {
        toast.success(`Test email sent to ${res.to}`);
      }
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const saveProfileMutation = useMutation({
    mutationFn: () =>
      api.patch("/auth/me", {
        name: name.trim(),
        username: username.trim().toLowerCase().replace(/^@/, "") || null,
        jobTitle: jobTitle.trim() || null,
        githubUsername: githubUsername.trim().replace(/^@/, "") || null,
        invitePrivacy,
        bio: bio.trim() || null,
        timezone,
        avatarColor,
      }),
    onSuccess: async () => {
      toast.success("Profile updated");
      await refreshSession();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const resendVerificationMutation = useMutation({
    mutationFn: () => api.post<{ ok: boolean; message?: string }>("/auth/resend-verification"),
    onSuccess: (res) => {
      toast.success(res.message || "Verification link sent");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const changePasswordMutation = useMutation({
    mutationFn: () =>
      api.post("/auth/change-password", {
        currentPassword,
        newPassword,
      }),
    onSuccess: async () => {
      toast.success("Password updated. Please sign in again.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      await logout();
      navigate("/login");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const revokeSessionMutation = useMutation({
    mutationFn: (familyId: string) => api.delete(`/auth/sessions/${familyId}`),
    onSuccess: () => {
      toast.success("Session revoked");
      qc.invalidateQueries({ queryKey: ["sessions"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const revokeOthersMutation = useMutation({
    mutationFn: () => api.post("/auth/sessions/revoke-others"),
    onSuccess: () => {
      toast.success("Signed out other devices");
      qc.invalidateQueries({ queryKey: ["sessions"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const saveWorkspaceMutation = useMutation({
    mutationFn: () =>
      api.patch(`/workspaces/${activeWorkspace!.workspaceId}`, {
        name: wsName.trim(),
        description: wsDesc.trim() || null,
      }),
    onSuccess: async () => {
      toast.success("Workspace updated");
      await refreshSession();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const leaveWorkspaceMutation = useMutation({
    mutationFn: () =>
      api.post<{ ok: boolean; unassignedTaskCount?: number }>(
        `/workspaces/${activeWorkspace!.workspaceId}/leave`
      ),
    onSuccess: async (res) => {
      const nextWs = workspaces.find(
        (w) => w.workspaceId !== activeWorkspace?.workspaceId
      );
      setLeaveOpen(false);
      if (nextWs) setActiveWorkspaceId(nextWs.workspaceId);
      await refreshSession();
      const n = res?.unassignedTaskCount ?? 0;
      toast.success(
        n > 0
          ? `Left workspace · ${n} open ${n === 1 ? "task" : "tasks"} unassigned`
          : "Left workspace"
      );
      navigate("/app");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteWorkspaceMutation = useMutation({
    mutationFn: () => api.delete(`/workspaces/${activeWorkspace!.workspaceId}`),
    onSuccess: async () => {
      const nextWs = workspaces.find(
        (w) => w.workspaceId !== activeWorkspace?.workspaceId
      );
      setDeleteOpen(false);
      setDeleteConfirmName("");
      if (nextWs) setActiveWorkspaceId(nextWs.workspaceId);
      await refreshSession();
      toast.success("Workspace deleted");
      navigate("/app");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const isGoogleAccount = user?.authProvider === "GOOGLE";
  const otherSessionsCount = sessions.filter((s) => !s.isCurrent).length;

  const copySlug = async () => {
    if (!activeWorkspace?.slug) return;
    try {
      await navigator.clipboard.writeText(activeWorkspace.slug);
      toast.success("Workspace slug copied");
    } catch {
      toast.error("Could not copy slug");
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div>
        <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#0f172a] dark:text-white">
          Settings
        </h1>
        <p className="mt-1 text-[13px] text-[#71717a] dark:text-[#a1a1aa]">
          Manage your profile, account security, active sessions, and workspace preferences.
        </p>
      </div>

      {/* Tabs (synced with ?tab=) */}
      <div className="flex items-center gap-1 border-b border-[#e6e7eb] dark:border-[#232327]">
        {(
          [
            { id: "profile", label: "Profile & security", icon: UserCircleIcon },
            { id: "workspace", label: "Workspace", icon: Building02Icon },
          ] as const
        ).map((t) => {
          const active = tabParam === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setParams(t.id === "profile" ? { tab: "profile" } : { tab: "workspace" })}
              className={cn(
                "relative flex items-center gap-1.5 px-3 py-2.5 text-[12.5px] font-medium transition-colors",
                active
                  ? "text-[#0f172a] dark:text-white"
                  : "text-[#71717a] hover:text-[#0f172a] dark:text-[#8e8e96] dark:hover:text-white"
              )}
            >
              <HIcon icon={t.icon} size={14} />
              {t.label}
              {active && (
                <span className="absolute bottom-[-1px] left-0 right-0 h-[2px] rounded-full bg-[#0f172a] dark:bg-white" />
              )}
            </button>
          );
        })}
      </div>

      {tabParam === "profile" ? (
        <div className="space-y-4">
          {/* Profile Card */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim().length < 2) {
                toast.error("Name must be at least 2 characters");
                return;
              }
              saveProfileMutation.mutate();
            }}
            className="rounded-[14px] border border-[#e5e7eb] bg-white p-5 dark:border-[#232327] dark:bg-[#141418]"
          >
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#eceef1] pb-4 dark:border-[#232327]">
              <div className="flex items-center gap-3.5">
                <UserAvatar
                  user={{
                    name: name || user?.name || "User",
                    avatarUrl: user?.avatarUrl,
                    avatarColor,
                  }}
                  size="lg"
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-[15px] font-semibold text-[#0f172a] dark:text-white">
                      {user?.name}
                    </h2>
                    <span className="rounded-full border border-[#e5e7eb] bg-[#f9f9f8] px-2 py-0.5 text-[10.5px] font-medium text-[#52525b] dark:border-[#27272c] dark:bg-[#1b1b20] dark:text-[#a1a1aa]">
                      {isGoogleAccount ? "Google account" : "Email account"}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[12px] text-[#71717a] dark:text-[#8e8e96]">
                    <HIcon icon={Mail01Icon} size={12} />
                    <span>{user?.email}</span>
                    {user?.emailVerifiedAt ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10.5px] font-medium text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300">
                        <HIcon icon={CheckmarkCircle02Icon} size={11} />
                        Verified
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10.5px] font-medium text-amber-700 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300">
                        <HIcon icon={AlertCircleIcon} size={11} />
                        Unverified
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {!user?.emailVerifiedAt && (
                <button
                  type="button"
                  disabled={resendVerificationMutation.isPending}
                  onClick={() => resendVerificationMutation.mutate()}
                  className="h-8 rounded-[8px] border border-[#e5e7eb] bg-white px-3 text-[12px] font-medium text-[#374151] transition hover:bg-[#f2f3f5] disabled:opacity-50 dark:border-[#27272c] dark:bg-[#1a1a1f] dark:text-[#d4d4d8]"
                >
                  {resendVerificationMutation.isPending ? "Sending..." : "Resend verification"}
                </button>
              )}
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="settings-name">Full name</Label>
                <Input
                  id="settings-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={80}
                  className="h-9 rounded-[9px] text-[13px]"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="settings-username">Username (for @mentions &amp; invites)</Label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-[12.5px] text-[#8b8f98]">
                    @
                  </span>
                  <Input
                    id="settings-username"
                    value={username}
                    onChange={(e) =>
                      setUsername(
                        e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 24)
                      )
                    }
                    placeholder="your_handle"
                    maxLength={24}
                    className="h-9 rounded-[9px] pl-7 font-mono text-[12.5px]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>Who can invite me</Label>
                <Select
                  value={invitePrivacy}
                  onValueChange={(v) =>
                    setInvitePrivacy(v as "OPEN" | "LINK_ONLY" | "PAUSED")
                  }
                >
                  <SelectTrigger className="h-9 rounded-[9px] text-[12.5px] shadow-none">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="OPEN" className="text-[12.5px]">
                      Anyone by @username or email
                    </SelectItem>
                    <SelectItem value="LINK_ONLY" className="text-[12.5px]">
                      Invite link only
                    </SelectItem>
                    <SelectItem value="PAUSED" className="text-[12.5px]">
                      Pause all invites
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="settings-title">Job title</Label>
                <Input
                  id="settings-title"
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  placeholder="e.g. Product Engineer"
                  maxLength={80}
                  className="h-9 rounded-[9px] text-[13px]"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="settings-github" className="inline-flex items-center gap-1">
                  <HIcon icon={GithubIcon} size={12} className="text-[#71717a]" />
                  GitHub username
                </Label>
                <Input
                  id="settings-github"
                  value={githubUsername}
                  onChange={(e) => setGithubUsername(e.target.value)}
                  placeholder="e.g. nikhilgonugunta"
                  maxLength={39}
                  className="h-9 rounded-[9px] font-mono text-[12.5px]"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="inline-flex items-center gap-1">
                  <HIcon icon={GlobeIcon} size={12} className="text-[#71717a]" />
                  Timezone
                </Label>
                <Select value={timezone} onValueChange={setTimezone}>
                  <SelectTrigger className="h-9 rounded-[9px] text-[12.5px] shadow-none">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {timezoneOptions.map((tz) => (
                      <SelectItem key={tz} value={tz} className="text-[12.5px]">
                        {tz}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {!user?.avatarUrl && (
                <div className="space-y-1.5">
                  <Label>Avatar color</Label>
                  <div className="flex h-9 flex-wrap items-center gap-2">
                    {AVATAR_COLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setAvatarColor(hex)}
                        aria-label={`Select avatar color ${hex}`}
                        className={cn(
                          "h-6 w-6 rounded-full border-2 transition",
                          avatarColor === hex
                            ? "scale-110 border-[#0f172a] dark:border-white"
                            : "border-transparent hover:scale-105"
                        )}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-1.5 md:col-span-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="settings-bio">Bio</Label>
                  <span className="text-[11px] tabular-nums text-[#9ca3af]">
                    {bio.length}/400
                  </span>
                </div>
                <Textarea
                  id="settings-bio"
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="A short note about what you work on"
                  maxLength={400}
                  className="min-h-[76px] resize-none rounded-[9px] text-[13px]"
                />
              </div>
            </div>

            <div className="mt-4 flex justify-end border-t border-[#eceef1] pt-3.5 dark:border-[#232327]">
              <button
                type="submit"
                disabled={name.trim().length < 2 || saveProfileMutation.isPending}
                className="h-8 rounded-full bg-[#0b6ef6] px-4 text-[12.5px] font-medium text-white transition hover:bg-[#095bd1] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saveProfileMutation.isPending ? "Saving..." : "Save profile"}
              </button>
            </div>
          </form>

          {/* End-to-End Encryption Card */}
          <div className="rounded-[14px] border border-[#e5e7eb] bg-white p-5 dark:border-[#232327] dark:bg-[#141418]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <HIcon icon={Shield01Icon} size={15} className="text-[#52525b] dark:text-[#a1a1aa]" />
                <h2 className="text-[14px] font-semibold text-[#0f172a] dark:text-white">
                  End-to-end encryption
                </h2>
              </div>
              <span
                className={cn(
                  "rounded-full px-2.5 py-0.5 text-[11px] font-medium",
                  e2ee.status === "ready"
                    ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                    : e2ee.status === "locked"
                    ? "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
                    : "bg-[#f2f3f5] text-[#52525b] dark:bg-[#232329] dark:text-[#a1a1aa]"
                )}
              >
                {e2ee.status === "ready"
                  ? "Active on this device"
                  : e2ee.status === "locked"
                  ? "Locked on this device"
                  : e2ee.status === "loading"
                  ? "Checking..."
                  : "Not enabled"}
              </span>
            </div>
            <p className="mt-1.5 text-[12.5px] text-[#71717a] dark:text-[#a1a1aa]">
              Protects 1:1 direct messages with browser-side ECDH P-256 &amp; AES-256-GCM encryption. Private keys never leave your device in plaintext.
            </p>

            {e2ee.serverKey && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#eceef1] bg-[#fafafa] px-3 py-2 dark:border-[#232327] dark:bg-[#111114]">
                <div className="min-w-0">
                  <p className="text-[11px] text-[#8b8f98]">Safety number (key v{e2ee.serverKey.keyVersion})</p>
                  <p className="truncate font-mono text-[12px] font-medium text-[#0f172a] dark:text-white">
                    {e2ee.serverKey.fingerprint}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(e2ee.serverKey!.fingerprint).catch(() => {});
                    toast.success("Safety number copied");
                  }}
                  className="inline-flex h-7 items-center gap-1 rounded-[7px] border border-[#e5e7eb] bg-white px-2.5 text-[11.5px] font-medium text-[#374151] hover:bg-[#f2f3f5] dark:border-[#27272c] dark:bg-[#17171b] dark:text-[#d4d4d8]"
                >
                  <HIcon icon={Copy01Icon} size={12} /> Copy
                </button>
              </div>
            )}

            <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-[#eceef1] pt-3.5 dark:border-[#232327]">
              {e2ee.status === "missing" && (
                <button
                  type="button"
                  onClick={() => setE2EEDialog("enable")}
                  className="h-8 rounded-full bg-[#0b6ef6] px-4 text-[12.5px] font-medium text-white hover:bg-[#095bd1]"
                >
                  Enable encryption
                </button>
              )}
              {e2ee.status === "locked" && (
                <>
                  {e2ee.hasBackup && (
                    <button
                      type="button"
                      onClick={() => setE2EEDialog("unlock")}
                      className="h-8 rounded-full bg-[#0b6ef6] px-4 text-[12.5px] font-medium text-white hover:bg-[#095bd1]"
                    >
                      Unlock with passphrase
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setE2EEDialog("reset")}
                    className="h-8 rounded-full border border-rose-200 px-3.5 text-[12.5px] font-medium text-rose-600 hover:bg-rose-50 dark:border-rose-900/60"
                  >
                    Reset key
                  </button>
                </>
              )}
              {e2ee.status === "ready" && (
                <>
                  <button
                    type="button"
                    onClick={() => setE2EEDialog("backup")}
                    className="h-8 rounded-full bg-[#0b6ef6] px-4 text-[12.5px] font-medium text-white hover:bg-[#095bd1]"
                  >
                    {e2ee.hasBackup ? "Update recovery backup" : "Set up recovery passphrase"}
                  </button>
                  {e2ee.hasBackup && (
                    <button
                      type="button"
                      onClick={async () => {
                        if (!confirm("Remove encrypted cloud backup? You will need this browser to read old messages.")) return;
                        try {
                          await e2ee.deleteBackup();
                          toast.success("Recovery backup removed");
                        } catch (err) {
                          toast.error(err instanceof Error ? err.message : "Could not remove backup");
                        }
                      }}
                      className="h-8 rounded-full border border-[#e5e7eb] px-3.5 text-[12.5px] font-medium text-[#52525b] hover:bg-[#f2f3f5] dark:border-[#27272c] dark:text-[#d4d4d8]"
                    >
                      Remove backup
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setE2EEDialog("reset")}
                    className="h-8 rounded-full border border-[#e5e7eb] px-3.5 text-[12.5px] font-medium text-rose-600 hover:bg-rose-50 dark:border-[#27272c]"
                  >
                    Rotate key
                  </button>
                </>
              )}
              {e2ee.status === "ready" && (
                <span className="ml-auto text-[11.5px] text-[#8b8f98]">
                  {e2ee.hasBackup ? "Cloud backup protected" : "No recovery backup yet"}
                </span>
              )}
            </div>
          </div>

          {/* Password Card */}
          <div className="rounded-[14px] border border-[#e5e7eb] bg-white p-5 dark:border-[#232327] dark:bg-[#141418]">
            <div className="flex items-center gap-2">
              <HIcon icon={LockIcon} size={15} className="text-[#52525b] dark:text-[#a1a1aa]" />
              <h2 className="text-[14px] font-semibold text-[#0f172a] dark:text-white">
                Password
              </h2>
            </div>

            {isGoogleAccount ? (
              <p className="mt-2 text-[12.5px] text-[#71717a] dark:text-[#a1a1aa]">
                Your account signs in with Google. Password and recovery are managed directly through your Google account.
              </p>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (newPassword.length < 8) {
                    toast.error("New password must be at least 8 characters");
                    return;
                  }
                  if (newPassword !== confirmPassword) {
                    toast.error("Passwords do not match");
                    return;
                  }
                  changePasswordMutation.mutate();
                }}
                className="mt-3 space-y-3"
              >
                <p className="text-[12px] text-[#71717a] dark:text-[#a1a1aa]">
                  Changing your password signs you out of all active devices.
                </p>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="pw-current">Current password</Label>
                    <Input
                      id="pw-current"
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      autoComplete="current-password"
                      className="h-9 rounded-[9px] text-[13px]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="pw-new">New password</Label>
                    <Input
                      id="pw-new"
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      autoComplete="new-password"
                      className="h-9 rounded-[9px] text-[13px]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="pw-confirm">Confirm new password</Label>
                    <Input
                      id="pw-confirm"
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      autoComplete="new-password"
                      className="h-9 rounded-[9px] text-[13px]"
                    />
                  </div>
                </div>
                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={
                      !currentPassword ||
                      newPassword.length < 8 ||
                      changePasswordMutation.isPending
                    }
                    className="h-8 rounded-[8px] border border-[#e5e7eb] bg-[#111113] px-3.5 text-[12px] font-medium text-white transition hover:bg-[#27272a] disabled:cursor-not-allowed disabled:opacity-50 dark:border-white dark:bg-white dark:text-[#0a0a0a]"
                  >
                    {changePasswordMutation.isPending ? "Updating..." : "Update password"}
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Active Sessions Card */}
          <div className="rounded-[14px] border border-[#e5e7eb] bg-white dark:border-[#232327] dark:bg-[#141418]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eceef1] px-5 py-3.5 dark:border-[#232327]">
              <div className="flex items-center gap-2">
                <HIcon
                  icon={Shield01Icon}
                  size={15}
                  className="text-[#52525b] dark:text-[#a1a1aa]"
                />
                <div>
                  <h2 className="text-[14px] font-semibold text-[#0f172a] dark:text-white">
                    Active sessions
                  </h2>
                  <p className="text-[12px] text-[#71717a] dark:text-[#a1a1aa]">
                    Devices currently signed in with your Taskly refresh token.
                  </p>
                </div>
              </div>

              {otherSessionsCount > 0 && (
                <button
                  type="button"
                  disabled={revokeOthersMutation.isPending}
                  onClick={() => revokeOthersMutation.mutate()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[#e5e7eb] bg-white px-3 text-[12px] font-medium text-[#374151] transition hover:bg-[#f2f3f5] hover:text-rose-600 disabled:opacity-50 dark:border-[#27272c] dark:bg-[#1a1a1f] dark:text-[#d4d4d8]"
                >
                  <HIcon icon={Logout01Icon} size={13} />
                  Sign out other devices
                </button>
              )}
            </div>

            {sessionsLoading ? (
              <p className="px-5 py-8 text-center text-[12.5px] text-[#71717a]">
                Loading sessions...
              </p>
            ) : sessions.length === 0 ? (
              <p className="px-5 py-8 text-center text-[12.5px] text-[#71717a]">
                No active sessions found.
              </p>
            ) : (
              <div className="divide-y divide-[#eceef1] dark:divide-[#232327]">
                {sessions.map((s) => {
                  const device = describeUserAgent(s.userAgent);
                  return (
                    <div
                      key={s.familyId}
                      className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                    >
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[#e5e7eb] bg-[#f9f9f8] text-[#52525b] dark:border-[#27272c] dark:bg-[#1b1b20] dark:text-[#a1a1aa]">
                          <HIcon
                            icon={device.isMobile ? SmartPhone01Icon : LaptopIcon}
                            size={16}
                          />
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[13px] font-medium text-[#0f172a] dark:text-white">
                              {device.label}
                            </span>
                            {s.isCurrent && (
                              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10.5px] font-medium text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300">
                                Current device
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-[11.5px] text-[#71717a] dark:text-[#8e8e96]">
                            {s.ipAddress || "IP unavailable"} · Signed in{" "}
                            {fmtDateTime(s.createdAt)} · Expires{" "}
                            {fmtDateTime(s.expiresAt)}
                          </p>
                        </div>
                      </div>

                      {!s.isCurrent && (
                        <button
                          type="button"
                          disabled={revokeSessionMutation.isPending}
                          onClick={() => revokeSessionMutation.mutate(s.familyId)}
                          className="h-7 rounded-[7px] border border-[#e5e7eb] bg-white px-2.5 text-[12px] font-medium text-[#374151] transition hover:bg-[#f2f3f5] hover:text-rose-600 disabled:opacity-50 dark:border-[#27272c] dark:bg-[#1a1a1f] dark:text-[#d4d4d8]"
                        >
                          Revoke
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* General Workspace Card */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!canUpdateWorkspace || wsName.trim().length < 2) return;
              saveWorkspaceMutation.mutate();
            }}
            className="rounded-[14px] border border-[#e5e7eb] bg-white p-5 dark:border-[#232327] dark:bg-[#141418]"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#eceef1] pb-4 dark:border-[#232327]">
              <div>
                <h2 className="text-[14.5px] font-semibold text-[#0f172a] dark:text-white">
                  General
                </h2>
                <p className="mt-0.5 text-[12px] text-[#71717a] dark:text-[#a1a1aa]">
                  Workspace details for {activeWorkspace?.name}.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full border border-[#e5e7eb] bg-[#f9f9f8] px-2.5 py-0.5 text-[11px] font-medium text-[#52525b] dark:border-[#27272c] dark:bg-[#1b1b20] dark:text-[#a1a1aa]">
                  {activeWorkspace?.type === "TEAM" ? "Team plan" : "Personal plan"}
                </span>
                {activeWorkspace && (
                  <span className="rounded-full border border-[#e5e7eb] bg-[#f9f9f8] px-2.5 py-0.5 text-[11px] font-medium text-[#52525b] dark:border-[#27272c] dark:bg-[#1b1b20] dark:text-[#a1a1aa]">
                    {ROLE_DISPLAY[activeWorkspace.role]}
                  </span>
                )}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ws-settings-name">Workspace name</Label>
                <Input
                  id="ws-settings-name"
                  value={wsName}
                  onChange={(e) => setWsName(e.target.value)}
                  disabled={!canUpdateWorkspace}
                  maxLength={80}
                  className="h-9 rounded-[9px] text-[13px]"
                />
              </div>

              <div className="space-y-1.5">
                <Label>Workspace slug</Label>
                <div className="flex h-9 items-center justify-between rounded-[9px] border border-[#e2e5ea] bg-[#fafafa] px-3 dark:border-[#27272c] dark:bg-[#18181d]">
                  <span className="truncate font-mono text-[12px] text-[#52525b] dark:text-[#a1a1aa]">
                    {activeWorkspace?.slug || "—"}
                  </span>
                  <button
                    type="button"
                    onClick={copySlug}
                    title="Copy slug"
                    className="text-[#71717a] transition hover:text-[#0f172a] dark:hover:text-white"
                  >
                    <HIcon icon={Copy01Icon} size={13} />
                  </button>
                </div>
              </div>

              <div className="space-y-1.5 md:col-span-2">
                <Label htmlFor="ws-settings-desc">Description</Label>
                <Textarea
                  id="ws-settings-desc"
                  value={wsDesc}
                  onChange={(e) => setWsDesc(e.target.value)}
                  disabled={!canUpdateWorkspace}
                  placeholder="Describe what belongs in this workspace"
                  maxLength={300}
                  className="min-h-[76px] resize-none rounded-[9px] text-[13px]"
                />
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#eceef1] pt-3.5 dark:border-[#232327]">
              <p className="text-[12px] text-[#71717a] dark:text-[#8e8e96]">
                {activeWorkspace?.memberCount ?? 0}{" "}
                {activeWorkspace?.memberCount === 1 ? "member" : "members"} ·{" "}
                {activeWorkspace?.projectCount ?? 0}{" "}
                {activeWorkspace?.projectCount === 1 ? "space" : "spaces"}
                {!canUpdateWorkspace && " · Only owners and admins can edit workspace details"}
              </p>

              {canUpdateWorkspace && (
                <button
                  type="submit"
                  disabled={wsName.trim().length < 2 || saveWorkspaceMutation.isPending}
                  className="h-8 rounded-full bg-[#0b6ef6] px-4 text-[12.5px] font-medium text-white transition hover:bg-[#095bd1] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {saveWorkspaceMutation.isPending ? "Saving..." : "Save changes"}
                </button>
              )}
            </div>
          </form>

          {/* Accounts quick switcher */}
          <div className="rounded-[14px] border border-[#e5e7eb] bg-white dark:border-[#232327] dark:bg-[#141418]">
            <div className="flex items-center justify-between border-b border-[#eceef1] px-5 py-3.5 dark:border-[#232327]">
              <div>
                <h2 className="text-[14px] font-semibold text-[#0f172a] dark:text-white">
                  Your workspaces
                </h2>
                <p className="text-[12px] text-[#71717a] dark:text-[#a1a1aa]">
                  Jump across your personal and team accounts.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate("/app/teams")}
                className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-[#e5e7eb] bg-white px-3 text-[12px] font-medium text-[#374151] transition hover:bg-[#f2f3f5] dark:border-[#27272c] dark:bg-[#1a1a1f] dark:text-[#d4d4d8]"
              >
                Create or join
                <HIcon icon={ArrowRight01Icon} size={13} />
              </button>
            </div>
            <div className="divide-y divide-[#eceef1] dark:divide-[#232327]">
              {workspaces.map((ws) => {
                const isActive = ws.workspaceId === activeWorkspace?.workspaceId;
                return (
                  <div
                    key={ws.workspaceId}
                    className="flex items-center justify-between gap-3 px-5 py-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-[13px] font-medium text-[#0f172a] dark:text-white">
                          {ws.name}
                        </span>
                        <span className="rounded-full border border-[#e5e7eb] bg-[#f9f9f8] px-2 py-0.5 text-[10.5px] font-medium text-[#52525b] dark:border-[#27272c] dark:bg-[#1b1b20] dark:text-[#a1a1aa]">
                          {ws.type === "TEAM" ? "Team plan" : "Personal plan"}
                        </span>
                        {isActive && (
                          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10.5px] font-medium text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300">
                            Active
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11.5px] text-[#71717a] dark:text-[#8e8e96]">
                        {ROLE_DISPLAY[ws.role]} · {ws.memberCount}{" "}
                        {ws.memberCount === 1 ? "member" : "members"} · {ws.projectCount}{" "}
                        {ws.projectCount === 1 ? "space" : "spaces"}
                      </p>
                    </div>
                    {!isActive && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveWorkspaceId(ws.workspaceId);
                          toast.success(`Switched to ${ws.name}`);
                        }}
                        className="h-7 rounded-[7px] border border-[#e5e7eb] bg-white px-2.5 text-[12px] font-medium text-[#374151] transition hover:bg-[#f2f3f5] dark:border-[#27272c] dark:bg-[#1a1a1f] dark:text-[#d4d4d8]"
                      >
                        Switch
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Email delivery (SMTP) — Owners & Admins */}
          {canManageEmail && (
            <div className="rounded-[14px] border border-[#e5e7eb] bg-white p-5 dark:border-[#232327] dark:bg-[#141418]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <HIcon
                    icon={Mail01Icon}
                    size={15}
                    className="text-[#52525b] dark:text-[#a1a1aa]"
                  />
                  <h2 className="text-[14px] font-semibold text-[#0f172a] dark:text-white">
                    Email delivery (SMTP)
                  </h2>
                </div>
                <span
                  className={cn(
                    "rounded-full px-2.5 py-0.5 text-[11px] font-medium",
                    emailStatus?.configured
                      ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                      : "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
                  )}
                >
                  {emailStatus?.configured ? "SMTP active" : "Console mode"}
                </span>
              </div>

              {emailStatus?.configured ? (
                <p className="mt-1.5 text-[12px] text-[#71717a] dark:text-[#a1a1aa]">
                  Sending via{" "}
                  <span className="font-mono text-[#0f172a] dark:text-zinc-200">
                    {emailStatus.host}:{emailStatus.port}
                  </span>{" "}
                  ({emailStatus.secure ? "TLS" : "STARTTLS"}) as{" "}
                  <span className="font-mono text-[#0f172a] dark:text-zinc-200">
                    {emailStatus.from}
                  </span>
                  .
                </p>
              ) : (
                <p className="mt-1.5 text-[12px] leading-relaxed text-[#71717a] dark:text-[#a1a1aa]">
                  Emails (invites, meeting reminders, verification, password resets) are logged to
                  the API console until you set{" "}
                  <code className="rounded bg-[#f2f3f5] px-1 py-0.5 font-mono text-[11px] text-[#0f172a] dark:bg-[#232329] dark:text-zinc-200">
                    SMTP_HOST
                  </code>
                  ,{" "}
                  <code className="rounded bg-[#f2f3f5] px-1 py-0.5 font-mono text-[11px] text-[#0f172a] dark:bg-[#232329] dark:text-zinc-200">
                    SMTP_PORT
                  </code>
                  ,{" "}
                  <code className="rounded bg-[#f2f3f5] px-1 py-0.5 font-mono text-[11px] text-[#0f172a] dark:bg-[#232329] dark:text-zinc-200">
                    SMTP_USER
                  </code>
                  ,{" "}
                  <code className="rounded bg-[#f2f3f5] px-1 py-0.5 font-mono text-[11px] text-[#0f172a] dark:bg-[#232329] dark:text-zinc-200">
                    SMTP_PASS
                  </code>
                  , and{" "}
                  <code className="rounded bg-[#f2f3f5] px-1 py-0.5 font-mono text-[11px] text-[#0f172a] dark:bg-[#232329] dark:text-zinc-200">
                    SMTP_FROM
                  </code>{" "}
                  in <code className="font-mono text-[11px]">apps/api/.env</code>.
                </p>
              )}

              <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-[#eceef1] pt-3.5 dark:border-[#232327]">
                <button
                  type="button"
                  disabled={verifyEmailMutation.isPending || !emailStatus?.configured}
                  onClick={() => verifyEmailMutation.mutate()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[#e5e7eb] bg-white px-3 text-[12px] font-medium text-[#374151] transition hover:bg-[#f2f3f5] disabled:cursor-not-allowed disabled:opacity-45 dark:border-[#27272c] dark:bg-[#1a1a1f] dark:text-[#d4d4d8]"
                >
                  <HIcon icon={CheckmarkCircle02Icon} size={13} />
                  {verifyEmailMutation.isPending ? "Verifying..." : "Verify connection"}
                </button>
                <button
                  type="button"
                  disabled={testEmailMutation.isPending}
                  onClick={() => testEmailMutation.mutate()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-[8px] bg-[#0b6ef6] px-3.5 text-[12px] font-medium text-white transition hover:bg-[#095bd1] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <HIcon icon={Mail01Icon} size={13} />
                  {testEmailMutation.isPending ? "Sending..." : "Send test email"}
                </button>
              </div>
            </div>
          )}

          {/* Integrations shortcut */}
          <button
            type="button"
            onClick={() => navigate("/app/integrations")}
            className="flex w-full items-center justify-between gap-3 rounded-[14px] border border-[#e5e7eb] bg-white px-5 py-4 text-left transition hover:bg-[#fafafa] dark:border-[#232327] dark:bg-[#141418] dark:hover:bg-[#18181d]"
          >
            <div>
              <p className="text-[13.5px] font-semibold text-[#0f172a] dark:text-white">
                Integrations & webhooks
              </p>
              <p className="mt-0.5 text-[12px] text-[#71717a] dark:text-[#a1a1aa]">
                Configure outgoing webhooks, API keys, and connected external tools.
              </p>
            </div>
            <HIcon icon={ArrowRight01Icon} size={16} className="shrink-0 text-[#71717a]" />
          </button>

          {/* Danger Zone */}
          <div className="rounded-[14px] border border-rose-200/80 bg-white p-5 dark:border-rose-900/40 dark:bg-[#141418]">
            <h2 className="text-[14px] font-semibold text-rose-700 dark:text-rose-400">
              Danger zone
            </h2>
            {activeWorkspace?.role === "OWNER" ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[13px] font-medium text-[#0f172a] dark:text-white">
                    Delete workspace
                  </p>
                  <p className="mt-0.5 text-[12px] text-[#71717a] dark:text-[#a1a1aa]">
                    {workspaces.length <= 1
                      ? "You cannot delete your only workspace. Create another one first."
                      : "Permanently remove this workspace, all spaces, tasks, channels, and updates."}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={workspaces.length <= 1}
                  onClick={() => {
                    setDeleteConfirmName("");
                    setDeleteOpen(true);
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-rose-300 bg-white px-3 text-[12px] font-medium text-rose-700 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-rose-900/60 dark:bg-[#1a1a1f] dark:text-rose-300 dark:hover:bg-rose-950/40"
                >
                  <HIcon icon={Delete01Icon} size={13} />
                  Delete workspace
                </button>
              </div>
            ) : (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[13px] font-medium text-[#0f172a] dark:text-white">
                    Leave workspace
                  </p>
                  <p className="mt-0.5 text-[12px] text-[#71717a] dark:text-[#a1a1aa]">
                    Lose access to all spaces and channels here. Open tasks assigned to you will be unassigned.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setLeaveOpen(true)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-rose-300 bg-white px-3 text-[12px] font-medium text-rose-700 transition hover:bg-rose-50 dark:border-rose-900/60 dark:bg-[#1a1a1f] dark:text-rose-300 dark:hover:bg-rose-950/40"
                >
                  <HIcon icon={Logout01Icon} size={13} />
                  Leave workspace
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Leave workspace confirmation */}
      <Dialog open={leaveOpen} onOpenChange={setLeaveOpen}>
        <DialogContent className="max-w-md rounded-[16px] border-[#e5e7eb] shadow-none dark:border-[#27272c] dark:bg-[#111114]">
          <DialogHeader>
            <DialogTitle className="text-[16px]">Leave {activeWorkspace?.name}</DialogTitle>
            <DialogDescription className="text-[12.5px]">
              You will lose access to this workspace&apos;s spaces, tasks, and channels. Open tasks assigned to you will be unassigned.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button
              type="button"
              onClick={() => setLeaveOpen(false)}
              className="h-9 rounded-[9px] border border-[#e5e7eb] bg-white px-4 text-[12.5px] font-medium text-[#374151] transition hover:bg-[#f2f3f5] dark:border-[#27272c] dark:bg-[#1a1a1f] dark:text-[#d4d4d8]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={leaveWorkspaceMutation.isPending}
              onClick={() => leaveWorkspaceMutation.mutate()}
              className="inline-flex h-9 items-center gap-1.5 rounded-[9px] bg-rose-600 px-4 text-[12.5px] font-medium text-white transition hover:bg-rose-700 disabled:opacity-50"
            >
              <HIcon icon={Logout01Icon} size={13} />
              {leaveWorkspaceMutation.isPending ? "Leaving..." : "Leave workspace"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete workspace confirmation */}
      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent className="max-w-md rounded-[16px] border-[#e5e7eb] shadow-none dark:border-[#27272c] dark:bg-[#111114]">
          <DialogHeader>
            <DialogTitle className="text-[16px]">Delete workspace</DialogTitle>
            <DialogDescription className="text-[12.5px]">
              Type{" "}
              <span className="font-semibold text-[#0f172a] dark:text-white">
                {activeWorkspace?.name}
              </span>{" "}
              to permanently delete this workspace and all its data.
            </DialogDescription>
          </DialogHeader>
          <Input
            value={deleteConfirmName}
            onChange={(e) => setDeleteConfirmName(e.target.value)}
            placeholder={activeWorkspace?.name}
            className="h-9 rounded-[9px] text-[13px]"
          />
          <DialogFooter>
            <button
              type="button"
              onClick={() => setDeleteOpen(false)}
              className="h-9 rounded-[9px] border border-[#e5e7eb] bg-white px-4 text-[12.5px] font-medium text-[#374151] transition hover:bg-[#f2f3f5] dark:border-[#27272c] dark:bg-[#1a1a1f] dark:text-[#d4d4d8]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={
                deleteConfirmName !== activeWorkspace?.name ||
                deleteWorkspaceMutation.isPending
              }
              onClick={() => deleteWorkspaceMutation.mutate()}
              className="inline-flex h-9 items-center gap-1.5 rounded-[9px] bg-rose-600 px-4 text-[12.5px] font-medium text-white transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <HIcon icon={Delete01Icon} size={13} />
              {deleteWorkspaceMutation.isPending ? "Deleting..." : "Delete permanently"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <E2EESetupDialog
        mode={e2eeDialog}
        hasBackup={e2ee.hasBackup}
        onClose={() => setE2EEDialog(null)}
        onEnable={() => e2ee.enableKeys(false)}
        onSaveBackup={(p) => e2ee.saveBackup(p)}
        onUnlock={(p) => e2ee.unlockWithPassphrase(p)}
        onReset={() => e2ee.resetKeys()}
      />
    </div>
  );
}
