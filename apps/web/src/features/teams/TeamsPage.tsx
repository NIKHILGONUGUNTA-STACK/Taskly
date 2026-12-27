import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  Building02Icon,
  Cancel01Icon,
  CheckmarkCircle02Icon,
  Copy01Icon,
  CopyLinkIcon,
  Delete01Icon,
  Link01Icon,
  Mail01Icon,
  PlusSignIcon,
  Search01Icon,
  Shield01Icon,
  UserAdd01Icon,
  UserGroupIcon,
  UserRemove01Icon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import {
  ROLE_LABELS,
  WORKSPACE_ROLES,
  type TeamDTO,
  type WorkspaceMemberDTO,
  type WorkspaceMembership,
  type WorkspaceRole,
} from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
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

type TeamTab = "members" | "teams" | "invites" | "accounts";

interface InviteDTO {
  id: string;
  code: string;
  email: string | null;
  role: WorkspaceRole;
  expiresAt: string;
  createdAt: string;
  acceptedAt: string | null;
}

const TEAM_COLORS = [
  "#0b6ef6",
  "#111113",
  "#0ea5e9",
  "#10b981",
  "#f59e0b",
  "#ef4444",
  "#8b5cf6",
  "#ec4899",
];

const INVITEABLE_ROLES: WorkspaceRole[] = ["ADMIN", "TEAM_LEAD", "MEMBER", "VIEWER"];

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

function fmtDate(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return format(d, "dd/MM/yyyy");
}

function AccountsSection({
  workspaces,
  activeWorkspaceId,
  onSwitch,
  onWorkspaceCreatedOrJoined,
}: {
  workspaces: WorkspaceMembership[];
  activeWorkspaceId?: string;
  onSwitch: (workspaceId: string) => void;
  onWorkspaceCreatedOrJoined: (workspaceId: string) => Promise<void>;
}) {
  const qc = useQueryClient();
  const [wsName, setWsName] = useState("");
  const [wsDesc, setWsDesc] = useState("");
  const [inviteCode, setInviteCode] = useState("");

  interface IncomingInvite {
    id: string;
    code: string;
    workspaceName: string;
    workspaceType: "PERSONAL" | "TEAM";
    role: WorkspaceRole;
    memberCount: number;
    invitedBy: string;
    expiresAt: string;
  }

  const { data: myInvites = [] } = useQuery({
    queryKey: ["my-invites"],
    queryFn: () => api.get<IncomingInvite[]>("/workspaces/my-invites"),
  });

  const acceptIncoming = useMutation({
    mutationFn: (code: string) =>
      api.post<{ ok: boolean; workspaceId: string; name: string }>(
        `/workspaces/invites/${encodeURIComponent(code)}/accept`
      ),
    onSuccess: async (res) => {
      toast.success(`Joined "${res.name}"`);
      qc.invalidateQueries({ queryKey: ["my-invites"] });
      await onWorkspaceCreatedOrJoined(res.workspaceId);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const declineIncoming = useMutation({
    mutationFn: (code: string) =>
      api.post(`/workspaces/invites/${encodeURIComponent(code)}/decline`),
    onSuccess: () => {
      toast.success("Invitation declined");
      qc.invalidateQueries({ queryKey: ["my-invites"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const createTeamWs = useMutation({
    mutationFn: () =>
      api.post<WorkspaceMembership>("/workspaces", {
        name: wsName.trim(),
        description: wsDesc.trim() || undefined,
        type: "TEAM",
      }),
    onSuccess: async (created) => {
      toast.success(`Team workspace "${created.name}" created`);
      setWsName("");
      setWsDesc("");
      await onWorkspaceCreatedOrJoined(created.workspaceId);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const joinByCode = useMutation({
    mutationFn: () =>
      api.post<{ ok: boolean; workspaceId: string; name: string }>(
        `/workspaces/invites/${encodeURIComponent(inviteCode.trim().toUpperCase())}/accept`
      ),
    onSuccess: async (res) => {
      toast.success(`Joined "${res.name}"`);
      setInviteCode("");
      await onWorkspaceCreatedOrJoined(res.workspaceId);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  return (
    <div className="space-y-5">
      {/* Incoming double opt-in invitations */}
      {myInvites.length > 0 && (
        <div className="rounded-[14px] border border-[#e5e7eb] bg-white dark:border-[#232327] dark:bg-[#141418]">
          <div className="flex items-center justify-between border-b border-[#eceef1] px-4 py-3 dark:border-[#232327]">
            <div>
              <h2 className="text-[13.5px] font-semibold text-[#0f172a] dark:text-white">
                Pending invitations
              </h2>
              <p className="text-[12px] text-[#71717a] dark:text-[#a1a1aa]">
                Accept only workspaces you recognize. Declined invites enter a 24-hour cooldown.
              </p>
            </div>
            <span className="rounded-full border border-[#e5e7eb] bg-[#f9f9f8] px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-[#52525b] dark:border-[#27272c] dark:bg-[#1b1b20] dark:text-[#a1a1aa]">
              {myInvites.length}
            </span>
          </div>
          <div className="divide-y divide-[#eceef1] dark:divide-[#232327]">
            {myInvites.map((inv) => (
              <div
                key={inv.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-[13.5px] font-medium text-[#0f172a] dark:text-white">
                    {inv.workspaceName}
                  </p>
                  <p className="mt-0.5 text-[12px] text-[#71717a] dark:text-[#8e8e96]">
                    Invited by {inv.invitedBy} as {ROLE_DISPLAY[inv.role]} · {inv.memberCount}{" "}
                    {inv.memberCount === 1 ? "member" : "members"} · Expires {fmtDate(inv.expiresAt)}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    disabled={declineIncoming.isPending}
                    onClick={() => declineIncoming.mutate(inv.code)}
                    className="h-8 rounded-[8px] border border-[#e5e7eb] bg-white px-3 text-[12px] font-medium text-[#52525b] transition hover:bg-[#f2f3f5] dark:border-[#27272c] dark:bg-[#1a1a1f] dark:text-[#d4d4d8]"
                  >
                    Decline
                  </button>
                  <button
                    type="button"
                    disabled={acceptIncoming.isPending}
                    onClick={() => acceptIncoming.mutate(inv.code)}
                    className="h-8 rounded-full bg-[#0b6ef6] px-3.5 text-[12px] font-medium text-white transition hover:bg-[#095bd1] disabled:opacity-50"
                  >
                    Accept
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Workspace list */}
      <div className="rounded-[14px] border border-[#e5e7eb] bg-white dark:border-[#232327] dark:bg-[#141418]">
        <div className="flex items-center justify-between border-b border-[#eceef1] px-4 py-3 dark:border-[#232327]">
          <div>
            <h2 className="text-[13.5px] font-semibold text-[#0f172a] dark:text-white">
              Your accounts & workspaces
            </h2>
            <p className="text-[12px] text-[#71717a] dark:text-[#a1a1aa]">
              Switch between your personal space and team workspaces.
            </p>
          </div>
          <span className="rounded-full border border-[#e5e7eb] bg-[#f9f9f8] px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-[#52525b] dark:border-[#27272c] dark:bg-[#1b1b20] dark:text-[#a1a1aa]">
            {workspaces.length}
          </span>
        </div>

        <div className="divide-y divide-[#eceef1] dark:divide-[#232327]">
          {workspaces.map((ws) => {
            const isActive = ws.workspaceId === activeWorkspaceId;
            return (
              <div
                key={ws.workspaceId}
                className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-[#fafafa] dark:hover:bg-[#18181d]"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[#e5e7eb] bg-[#f9f9f8] text-[#3f3f46] dark:border-[#27272c] dark:bg-[#1c1c22] dark:text-[#d4d4d8]">
                    <HIcon
                      icon={ws.type === "TEAM" ? Building02Icon : UserGroupIcon}
                      size={16}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-[13.5px] font-medium text-[#0f172a] dark:text-white">
                        {ws.name}
                      </span>
                      <span className="rounded-full border border-[#e5e7eb] bg-[#f9f9f8] px-2 py-0.5 text-[10.5px] font-medium text-[#52525b] dark:border-[#27272c] dark:bg-[#1b1b20] dark:text-[#a1a1aa]">
                        {ws.type === "TEAM" ? "Team plan" : "Personal plan"}
                      </span>
                      {isActive && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10.5px] font-medium text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                          Active
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[12px] text-[#71717a] dark:text-[#8e8e96]">
                      {ROLE_DISPLAY[ws.role]} · {ws.memberCount}{" "}
                      {ws.memberCount === 1 ? "member" : "members"} · {ws.projectCount}{" "}
                      {ws.projectCount === 1 ? "space" : "spaces"}
                    </p>
                  </div>
                </div>

                {!isActive && (
                  <button
                    type="button"
                    onClick={() => onSwitch(ws.workspaceId)}
                    className="h-8 shrink-0 rounded-[8px] border border-[#e5e7eb] bg-white px-3 text-[12px] font-medium text-[#374151] transition hover:bg-[#f2f3f5] dark:border-[#27272c] dark:bg-[#1a1a1f] dark:text-[#d4d4d8] dark:hover:bg-[#232329]"
                  >
                    Switch
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Create & Join cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (wsName.trim().length < 2) return;
            createTeamWs.mutate();
          }}
          className="flex flex-col rounded-[14px] border border-[#e5e7eb] bg-white p-4 dark:border-[#232327] dark:bg-[#141418]"
        >
          <div className="flex items-center gap-2">
            <HIcon icon={Building02Icon} size={15} className="text-[#52525b] dark:text-[#a1a1aa]" />
            <h3 className="text-[13.5px] font-semibold text-[#0f172a] dark:text-white">
              Create team workspace
            </h3>
          </div>
          <p className="mt-1 text-[12px] text-[#71717a] dark:text-[#a1a1aa]">
            Collaborate with teammates, assign roles, run standups, and manage shared spaces.
          </p>

          <div className="mt-4 space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="new-team-ws-name">Workspace name</Label>
              <Input
                id="new-team-ws-name"
                value={wsName}
                onChange={(e) => setWsName(e.target.value)}
                placeholder="e.g. Acme Product"
                maxLength={80}
                className="h-9 rounded-[9px] text-[13px]"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-team-ws-desc">Description (optional)</Label>
              <Input
                id="new-team-ws-desc"
                value={wsDesc}
                onChange={(e) => setWsDesc(e.target.value)}
                placeholder="What your team ships together"
                maxLength={300}
                className="h-9 rounded-[9px] text-[13px]"
              />
            </div>
          </div>

          <div className="mt-4 pt-1">
            <button
              type="submit"
              disabled={wsName.trim().length < 2 || createTeamWs.isPending}
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#0b6ef6] px-4 text-[12.5px] font-medium text-white transition hover:bg-[#095bd1] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <HIcon icon={PlusSignIcon} size={13} />
              {createTeamWs.isPending ? "Creating..." : "Create team"}
            </button>
          </div>
        </form>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!inviteCode.trim()) return;
            joinByCode.mutate();
          }}
          className="flex flex-col rounded-[14px] border border-[#e5e7eb] bg-white p-4 dark:border-[#232327] dark:bg-[#141418]"
        >
          <div className="flex items-center gap-2">
            <HIcon icon={Link01Icon} size={15} className="text-[#52525b] dark:text-[#a1a1aa]" />
            <h3 className="text-[13.5px] font-semibold text-[#0f172a] dark:text-white">
              Join with invite code
            </h3>
          </div>
          <p className="mt-1 text-[12px] text-[#71717a] dark:text-[#a1a1aa]">
            Paste an invite code shared by a workspace owner, admin, or team lead.
          </p>

          <div className="mt-4 space-y-1.5">
            <Label htmlFor="join-invite-code">Invite code</Label>
            <Input
              id="join-invite-code"
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              placeholder="e.g. A1B2C3D4E5F6"
              className="h-9 rounded-[9px] font-mono text-[13px] tracking-wide"
            />
          </div>

          <div className="mt-auto pt-4">
            <button
              type="submit"
              disabled={!inviteCode.trim() || joinByCode.isPending}
              className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[#e5e7eb] bg-[#111113] px-4 text-[12.5px] font-medium text-white transition hover:bg-[#27272a] disabled:cursor-not-allowed disabled:opacity-50 dark:border-white dark:bg-white dark:text-[#0a0a0a] dark:hover:bg-[#e4e4e7]"
            >
              <HIcon icon={UserAdd01Icon} size={13} />
              {joinByCode.isPending ? "Joining..." : "Join workspace"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function TeamsPage() {
  const {
    user,
    workspaces,
    activeWorkspace,
    role: myRole,
    onlineUserIds,
    setActiveWorkspaceId,
    refreshSession,
    can,
  } = useAuth();
  const qc = useQueryClient();

  const wid = activeWorkspace?.workspaceId;
  const isTeam = activeWorkspace?.type === "TEAM";
  const canManageMembers = can("members:manage");
  const canInvite = can("members:invite");
  const canManageTeams = can("teams:manage");

  const [tab, setTab] = useState<TeamTab>("members");
  const [memberQuery, setMemberQuery] = useState("");
  const [removeTarget, setRemoveTarget] = useState<WorkspaceMemberDTO | null>(null);
  const [transferTarget, setTransferTarget] = useState<WorkspaceMemberDTO | null>(null);

  // New sub-team dialog
  const [teamModalOpen, setTeamModalOpen] = useState(false);
  const [tName, setTName] = useState("");
  const [tDesc, setTDesc] = useState("");
  const [tColor, setTColor] = useState(TEAM_COLORS[0]);
  const [tLeadId, setTLeadId] = useState<string>("__me__");

  // Invite composer
  const [invEmail, setInvEmail] = useState("");
  const [invRole, setInvRole] = useState<WorkspaceRole>("MEMBER");
  const [invDays, setInvDays] = useState("7");
  const [lastCreatedCode, setLastCreatedCode] = useState<string | null>(null);

  // Add member to sub-team selector value per teamId
  const [addTeamMemberId, setAddTeamMemberId] = useState<Record<string, string>>({});

  const { data: members = [], isLoading: membersLoading } = useQuery({
    queryKey: ["members", wid],
    queryFn: () => api.get<WorkspaceMemberDTO[]>(`/workspaces/${wid}/members`),
    enabled: Boolean(wid && isTeam),
  });

  const { data: teams = [], isLoading: teamsLoading } = useQuery({
    queryKey: ["teams", wid],
    queryFn: () => api.get<TeamDTO[]>(`/workspaces/${wid}/teams`),
    enabled: Boolean(wid && isTeam),
  });

  const { data: invites = [], isLoading: invitesLoading } = useQuery({
    queryKey: ["invites", wid],
    queryFn: () => api.get<InviteDTO[]>(`/workspaces/${wid}/invites`),
    enabled: Boolean(wid && isTeam && canInvite),
  });

  const filteredMembers = useMemo(() => {
    const q = memberQuery.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        m.user.name.toLowerCase().includes(q) ||
        m.user.email.toLowerCase().includes(q) ||
        (m.user.jobTitle?.toLowerCase().includes(q) ?? false)
    );
  }, [members, memberQuery]);

  const changeRoleMutation = useMutation({
    mutationFn: ({ mid, role }: { mid: string; role: WorkspaceRole }) =>
      api.patch<WorkspaceMemberDTO>(`/workspaces/${wid}/members/${mid}/role`, { role }),
    onSuccess: (updated) => {
      toast.success(`Updated ${updated.user.name} to ${ROLE_DISPLAY[updated.role]}`);
      qc.invalidateQueries({ queryKey: ["members", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const removeMemberMutation = useMutation({
    mutationFn: (mid: string) =>
      api.delete<{ ok: boolean; unassignedTaskCount?: number }>(
        `/workspaces/${wid}/members/${mid}`
      ),
    onSuccess: (res) => {
      const n = res?.unassignedTaskCount ?? 0;
      toast.success(
        n > 0
          ? `Member removed · ${n} open ${n === 1 ? "task" : "tasks"} unassigned`
          : "Member removed from workspace"
      );
      setRemoveTarget(null);
      qc.invalidateQueries({ queryKey: ["members", wid] });
      qc.invalidateQueries({ queryKey: ["teams", wid] });
      qc.invalidateQueries({ queryKey: ["tasks", wid] });
      void refreshSession();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const transferOwnerMutation = useMutation({
    mutationFn: (userId: string) =>
      api.post(`/workspaces/${wid}/transfer-ownership`, { userId }),
    onSuccess: async () => {
      toast.success(`Transferred ownership to ${transferTarget?.user.name ?? "member"}`);
      setTransferTarget(null);
      qc.invalidateQueries({ queryKey: ["members", wid] });
      await refreshSession();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const revokeInviteMutation = useMutation({
    mutationFn: (inviteId: string) =>
      api.delete(`/workspaces/${wid}/invites/${inviteId}`),
    onSuccess: () => {
      toast.success("Invite revoked");
      qc.invalidateQueries({ queryKey: ["invites", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const createTeamMutation = useMutation({
    mutationFn: () =>
      api.post<TeamDTO>(`/workspaces/${wid}/teams`, {
        name: tName.trim(),
        description: tDesc.trim() || undefined,
        color: tColor,
        leadId: tLeadId === "__me__" ? user?.id : tLeadId,
      }),
    onSuccess: (created) => {
      toast.success(`Team "${created.name}" created`);
      setTeamModalOpen(false);
      setTName("");
      setTDesc("");
      setTColor(TEAM_COLORS[0]);
      setTLeadId("__me__");
      qc.invalidateQueries({ queryKey: ["teams", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const addTeamMemberMutation = useMutation({
    mutationFn: ({ tid, userId }: { tid: string; userId: string }) =>
      api.post(`/workspaces/${wid}/teams/${tid}/members`, { userId }),
    onSuccess: (_res, vars) => {
      toast.success("Added member to team");
      setAddTeamMemberId((prev) => ({ ...prev, [vars.tid]: "" }));
      qc.invalidateQueries({ queryKey: ["teams", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const removeTeamMemberMutation = useMutation({
    mutationFn: ({ tid, uid }: { tid: string; uid: string }) =>
      api.delete(`/workspaces/${wid}/teams/${tid}/members/${uid}`),
    onSuccess: () => {
      toast.success("Removed member from team");
      qc.invalidateQueries({ queryKey: ["teams", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const createInviteMutation = useMutation({
    mutationFn: () => {
      const raw = invEmail.trim();
      const isEmail = raw.includes("@") && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw);
      return api.post<InviteDTO>(`/workspaces/${wid}/invites`, {
        ...(raw
          ? isEmail
            ? { email: raw.toLowerCase() }
            : { recipientUsername: raw.replace(/^@/, "").toLowerCase() }
          : {}),
        role: invRole,
        expiresInDays: Number(invDays) || 7,
      });
    },
    onSuccess: (created) => {
      setLastCreatedCode(created.code);
      setInvEmail("");
      toast.success("Invite generated");
      qc.invalidateQueries({ queryKey: ["invites", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success("Invite code copied");
    } catch {
      toast.error("Could not copy to clipboard");
    }
  };

  const copyLink = async (code: string) => {
    try {
      const url = `${window.location.origin}/join/${encodeURIComponent(code)}`;
      await navigator.clipboard.writeText(url);
      toast.success("Invite link copied");
    } catch {
      toast.error("Could not copy invite link");
    }
  };

  const handleWorkspaceCreatedOrJoined = async (newWsId: string) => {
    setActiveWorkspaceId(newWsId);
    await refreshSession();
    setTab("members");
  };

  const handleSwitchWorkspace = (newWsId: string) => {
    setActiveWorkspaceId(newWsId);
    toast.success("Switched workspace");
  };

  // Personal Plan View
  if (!isTeam) {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#0f172a] dark:text-white">
            Accounts & Teams
          </h1>
          <p className="mt-1 text-[13px] text-[#71717a] dark:text-[#a1a1aa]">
            You are currently in your personal plan. Switch to a team workspace, create a new one, or join using an invite code.
          </p>
        </div>

        <AccountsSection
          workspaces={workspaces}
          activeWorkspaceId={wid}
          onSwitch={handleSwitchWorkspace}
          onWorkspaceCreatedOrJoined={handleWorkspaceCreatedOrJoined}
        />
      </div>
    );
  }

  // Team Plan View
  const activeTab: TeamTab = tab === "invites" && !canInvite ? "members" : tab;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#0f172a] dark:text-white">
            Teams & Members
          </h1>
          <p className="mt-1 text-[13px] text-[#71717a] dark:text-[#a1a1aa]">
            Manage workspace members, roles, sub-teams, and invitations for {activeWorkspace?.name}.
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {canInvite && (
            <button
              type="button"
              onClick={() => setTab("invites")}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[8px] border border-[#e5e7eb] bg-white px-3 text-[12.5px] font-medium text-[#374151] transition hover:bg-[#f2f3f5] dark:border-[#27272c] dark:bg-[#17171b] dark:text-[#d4d4d8] dark:hover:bg-[#232329]"
            >
              <HIcon icon={UserAdd01Icon} size={13} />
              Invite
            </button>
          )}
          {canManageTeams && (
            <button
              type="button"
              onClick={() => setTeamModalOpen(true)}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-[#0b6ef6] px-3.5 text-[12.5px] font-medium text-white transition hover:bg-[#095bd1]"
            >
              <HIcon icon={PlusSignIcon} size={13} />
              New team
            </button>
          )}
        </div>
      </div>

      {/* Tabs (normal case) */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-[#e6e7eb] dark:border-[#232327]">
        {(
          [
            { id: "members", label: "Members", count: members.length, show: true },
            { id: "teams", label: "Sub-teams", count: teams.length, show: true },
            { id: "invites", label: "Invites", count: invites.length, show: canInvite },
            { id: "accounts", label: "Accounts", count: workspaces.length, show: true },
          ] as const
        )
          .filter((t) => t.show)
          .map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={cn(
                  "relative flex shrink-0 items-center gap-1.5 px-3 py-2.5 text-[12.5px] font-medium transition-colors",
                  active
                    ? "text-[#0f172a] dark:text-white"
                    : "text-[#71717a] hover:text-[#0f172a] dark:text-[#8e8e96] dark:hover:text-white"
                )}
              >
                {t.label}
                <span className="text-[11px] tabular-nums text-[#9ca3af]">{t.count}</span>
                {active && (
                  <span className="absolute bottom-[-1px] left-0 right-0 h-[2px] rounded-full bg-[#0f172a] dark:bg-white" />
                )}
              </button>
            );
          })}
      </div>

      {/* Members tab */}
      {activeTab === "members" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full max-w-xs">
              <HIcon
                icon={Search01Icon}
                size={13}
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#9ca3af]"
              />
              <input
                value={memberQuery}
                onChange={(e) => setMemberQuery(e.target.value)}
                placeholder="Filter members..."
                className="h-8 w-full rounded-[8px] border border-[#e5e7eb] bg-[#fafafa] pl-8 pr-2.5 text-[12.5px] outline-none placeholder:text-[#9ca3af] focus:border-[#a1a1aa] focus:bg-white focus:ring-1 focus:ring-[#a1a1aa]/30 dark:border-[#27272c] dark:bg-[#17171b] dark:text-white"
              />
            </div>
            <span className="text-[12px] text-[#71717a] dark:text-[#a1a1aa]">
              {members.filter((m) => onlineUserIds.includes(m.userId)).length} online now
            </span>
          </div>

          <div className="overflow-x-auto rounded-[14px] border border-[#e5e7eb] bg-white dark:border-[#232327] dark:bg-[#141418]">
            <table className="w-full min-w-[680px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[#eceef1] bg-[#fafafa] text-[11.5px] font-medium text-[#71717a] dark:border-[#232327] dark:bg-[#18181d] dark:text-[#8e8e96]">
                  <th className="px-4 py-2.5 font-medium">Member</th>
                  <th className="px-4 py-2.5 font-medium">Role</th>
                  <th className="px-4 py-2.5 font-medium">Progress</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium">Joined</th>
                  {canManageMembers && (
                    <th className="px-4 py-2.5 text-right font-medium">Action</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eceef1] dark:divide-[#232327]">
                {membersLoading ? (
                  <tr>
                    <td
                      colSpan={canManageMembers ? 6 : 5}
                      className="px-4 py-10 text-center text-[12.5px] text-[#71717a]"
                    >
                      Loading members...
                    </td>
                  </tr>
                ) : filteredMembers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={canManageMembers ? 6 : 5}
                      className="px-4 py-10 text-center text-[12.5px] text-[#71717a]"
                    >
                      No members match your search.
                    </td>
                  </tr>
                ) : (
                  filteredMembers.map((m) => {
                    const isOnline = onlineUserIds.includes(m.userId);
                    const isSelf = m.userId === user?.id;
                    const canEditRole =
                      canManageMembers && (myRole === "OWNER" || m.role !== "OWNER");
                    const canRemove = canManageMembers && m.role !== "OWNER" && !isSelf;

                    return (
                      <tr
                        key={m.id}
                        className="transition-colors hover:bg-[#fafafa] dark:hover:bg-[#18181d]"
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <UserAvatar user={m.user} size="sm" online={isOnline} />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate text-[13px] font-medium text-[#0f172a] dark:text-white">
                                  {m.user.name}
                                </span>
                                {isSelf && (
                                  <span className="rounded-full border border-[#e5e7eb] bg-[#f9f9f8] px-1.5 py-0.5 text-[10px] font-medium text-[#71717a] dark:border-[#27272c] dark:bg-[#1b1b20] dark:text-[#a1a1aa]">
                                    You
                                  </span>
                                )}
                              </div>
                              <p className="truncate text-[12px] text-[#71717a] dark:text-[#8e8e96]">
                                {m.user.email}
                                {m.user.jobTitle ? ` · ${m.user.jobTitle}` : ""}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          {canEditRole ? (
                            <Select
                              value={m.role}
                              onValueChange={(nextRole) =>
                                changeRoleMutation.mutate({
                                  mid: m.id,
                                  role: nextRole as WorkspaceRole,
                                })
                              }
                            >
                              <SelectTrigger className="h-8 w-[144px] rounded-[8px] text-[12px] shadow-none">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {WORKSPACE_ROLES.filter(
                                  (r) => myRole === "OWNER" || r !== "OWNER"
                                ).map((r) => (
                                  <SelectItem key={r} value={r} className="text-[12px]">
                                    {ROLE_DISPLAY[r]}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          ) : (
                            <span
                              title={ROLE_LABELS[m.role]}
                              className="inline-flex rounded-full border border-[#e5e7eb] bg-[#f9f9f8] px-2.5 py-0.5 text-[11.5px] font-medium text-[#374151] dark:border-[#27272c] dark:bg-[#1b1b20] dark:text-[#d4d4d8]"
                            >
                              {ROLE_DISPLAY[m.role]}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {(() => {
                            const assigned = m.assignedCount ?? 0;
                            const done = m.completedCount ?? 0;
                            const overdue = m.overdueCount ?? 0;
                            const pct = assigned ? Math.round((done / assigned) * 100) : 0;
                            if (assigned === 0) {
                              return (
                                <span className="text-[12px] text-[#9ca3af]">No tasks</span>
                              );
                            }
                            return (
                              <div className="min-w-[120px] max-w-[160px] space-y-1">
                                <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                                  <span className="font-medium text-[#374151] dark:text-[#d4d4d8]">
                                    {done}/{assigned} done
                                  </span>
                                  {overdue > 0 && (
                                    <span className="rounded-full border border-rose-200 bg-rose-50 px-1.5 py-0.2 text-[10px] font-medium text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
                                      {overdue} overdue
                                    </span>
                                  )}
                                </div>
                                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#eceef1] dark:bg-[#232327]">
                                  <div
                                    className="h-full rounded-full bg-[#111113] transition-all dark:bg-white"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                              </div>
                            );
                          })()}
                        </td>
                        <td className="px-4 py-3">
                          <span className="inline-flex items-center gap-1.5 text-[12px] text-[#52525b] dark:text-[#a1a1aa]">
                            <span
                              className={cn(
                                "h-1.5 w-1.5 rounded-full",
                                isOnline ? "bg-emerald-500" : "bg-[#cbd5e1] dark:bg-[#3f3f46]"
                              )}
                            />
                            {isOnline ? "Online" : "Offline"}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-[12px] tabular-nums text-[#71717a] dark:text-[#8e8e96]">
                          {fmtDate(m.joinedAt)}
                        </td>
                        {canManageMembers && (
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center justify-end gap-1">
                              {myRole === "OWNER" && !isSelf && (
                                <button
                                  type="button"
                                  onClick={() => setTransferTarget(m)}
                                  title="Transfer ownership"
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-[7px] border border-transparent text-[#71717a] transition hover:border-[#e5e7eb] hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:hover:border-[#27272c] dark:hover:bg-[#1f1f26] dark:hover:text-white"
                                >
                                  <HIcon icon={Shield01Icon} size={14} />
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={!canRemove}
                                onClick={() => setRemoveTarget(m)}
                                title={
                                  m.role === "OWNER"
                                    ? "Owner cannot be removed"
                                    : isSelf
                                    ? "You cannot remove yourself"
                                    : "Remove member"
                                }
                                className="inline-flex h-7 w-7 items-center justify-center rounded-[7px] border border-transparent text-[#71717a] transition hover:border-[#e5e7eb] hover:bg-[#f2f3f5] hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-30 dark:hover:border-[#27272c] dark:hover:bg-[#1f1f26]"
                              >
                                <HIcon icon={UserRemove01Icon} size={14} />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sub-teams tab */}
      {activeTab === "teams" && (
        <div>
          {teamsLoading ? (
            <div className="rounded-[14px] border border-[#e5e7eb] bg-white px-4 py-12 text-center text-[12.5px] text-[#71717a] dark:border-[#232327] dark:bg-[#141418]">
              Loading sub-teams...
            </div>
          ) : teams.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-[14px] border border-dashed border-[#d4d4d8] bg-[#fafafa] px-6 py-12 text-center dark:border-[#27272c] dark:bg-[#141418]">
              <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-[10px] border border-[#e5e7eb] bg-white text-[#52525b] dark:border-[#27272c] dark:bg-[#1b1b20] dark:text-[#a1a1aa]">
                <HIcon icon={UserGroupIcon} size={18} />
              </div>
              <p className="text-[13.5px] font-semibold text-[#0f172a] dark:text-white">
                No sub-teams yet
              </p>
              <p className="mt-1 max-w-sm text-[12.5px] text-[#71717a] dark:text-[#a1a1aa]">
                Group members into functional sub-teams like Engineering, Design, or Operations to link spaces and ownership.
              </p>
              {canManageTeams && (
                <button
                  type="button"
                  onClick={() => setTeamModalOpen(true)}
                  className="mt-4 inline-flex h-8 items-center gap-1.5 rounded-full bg-[#0b6ef6] px-3.5 text-[12.5px] font-medium text-white transition hover:bg-[#095bd1]"
                >
                  <HIcon icon={PlusSignIcon} size={13} />
                  Create sub-team
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
              {teams.map((team) => {
                const available = members.filter(
                  (m) => !team.members.some((tm) => tm.id === m.userId)
                );
                const selectedUid = addTeamMemberId[team.id] ?? "";

                return (
                  <div
                    key={team.id}
                    className="flex flex-col rounded-[14px] border border-[#e5e7eb] bg-white p-4 dark:border-[#232327] dark:bg-[#141418]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: team.color }}
                        />
                        <h3 className="truncate text-[14px] font-semibold text-[#0f172a] dark:text-white">
                          {team.name}
                        </h3>
                      </div>
                      <span className="shrink-0 rounded-full border border-[#e5e7eb] bg-[#f9f9f8] px-2 py-0.5 text-[10.5px] font-medium tabular-nums text-[#52525b] dark:border-[#27272c] dark:bg-[#1b1b20] dark:text-[#a1a1aa]">
                        {team.projectCount} {team.projectCount === 1 ? "space" : "spaces"}
                      </span>
                    </div>

                    {team.description ? (
                      <p className="mt-1.5 line-clamp-2 text-[12px] text-[#71717a] dark:text-[#a1a1aa]">
                        {team.description}
                      </p>
                    ) : (
                      <p className="mt-1.5 text-[12px] text-[#a1a1aa] dark:text-[#52525b]">
                        No description
                      </p>
                    )}

                    {/* Lead */}
                    <div className="mt-3 flex items-center gap-2 border-t border-[#eceef1] pt-3 dark:border-[#232327]">
                      <span className="text-[11px] font-medium text-[#71717a] dark:text-[#8e8e96]">
                        Lead:
                      </span>
                      {team.lead ? (
                        <div className="flex min-w-0 items-center gap-1.5">
                          <UserAvatar user={team.lead} size="xs" />
                          <span className="truncate text-[12px] font-medium text-[#0f172a] dark:text-white">
                            {team.lead.name}
                          </span>
                        </div>
                      ) : (
                        <span className="text-[12px] text-[#9ca3af]">Unassigned</span>
                      )}
                    </div>

                    {/* Members chips */}
                    <div className="mt-3 space-y-1.5">
                      <span className="text-[11px] font-medium text-[#71717a] dark:text-[#8e8e96]">
                        Members ({team.members.length})
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {team.members.map((member) => (
                          <span
                            key={member.id}
                            className="inline-flex items-center gap-1.5 rounded-full border border-[#e5e7eb] bg-[#f9f9f8] py-0.5 pl-1 pr-2 text-[11.5px] text-[#374151] dark:border-[#27272c] dark:bg-[#1b1b20] dark:text-[#d4d4d8]"
                          >
                            <UserAvatar user={member} size="xs" className="h-5 w-5" />
                            <span className="max-w-[110px] truncate">{member.name}</span>
                            {canManageTeams && (
                              <button
                                type="button"
                                onClick={() =>
                                  removeTeamMemberMutation.mutate({
                                    tid: team.id,
                                    uid: member.id,
                                  })
                                }
                                title={`Remove ${member.name}`}
                                className="rounded-full p-0.5 text-[#9ca3af] transition hover:bg-[#e5e7eb] hover:text-rose-600 dark:hover:bg-[#2a2a32]"
                              >
                                <HIcon icon={Cancel01Icon} size={10} />
                              </button>
                            )}
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Add member control */}
                    {canManageTeams && available.length > 0 && (
                      <div className="mt-auto flex items-center gap-2 pt-3.5">
                        <Select
                          value={selectedUid}
                          onValueChange={(val) =>
                            setAddTeamMemberId((prev) => ({ ...prev, [team.id]: val }))
                          }
                        >
                          <SelectTrigger className="h-8 flex-1 rounded-[8px] text-[12px] shadow-none">
                            <SelectValue placeholder="Add member..." />
                          </SelectTrigger>
                          <SelectContent>
                            {available.map((m) => (
                              <SelectItem key={m.userId} value={m.userId} className="text-[12px]">
                                {m.user.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <button
                          type="button"
                          disabled={!selectedUid || addTeamMemberMutation.isPending}
                          onClick={() =>
                            addTeamMemberMutation.mutate({
                              tid: team.id,
                              userId: selectedUid,
                            })
                          }
                          className="inline-flex h-8 shrink-0 items-center rounded-[8px] border border-[#e5e7eb] bg-white px-2.5 text-[12px] font-medium text-[#374151] transition hover:bg-[#f2f3f5] disabled:cursor-not-allowed disabled:opacity-40 dark:border-[#27272c] dark:bg-[#1a1a1f] dark:text-[#d4d4d8] dark:hover:bg-[#232329]"
                        >
                          Add
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Invites tab */}
      {activeTab === "invites" && canInvite && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createInviteMutation.mutate();
            }}
            className="rounded-[14px] border border-[#e5e7eb] bg-white p-4 dark:border-[#232327] dark:bg-[#141418]"
          >
            <h2 className="text-[13.5px] font-semibold text-[#0f172a] dark:text-white">
              Generate invite code
            </h2>
            <p className="mt-0.5 text-[12px] text-[#71717a] dark:text-[#a1a1aa]">
              Share a single-use code with a teammate so they can join from their Teams page.
            </p>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-12">
              <div className="space-y-1.5 sm:col-span-5">
                <Label htmlFor="invite-email">Email or @username (optional)</Label>
                <Input
                  id="invite-email"
                  type="text"
                  value={invEmail}
                  onChange={(e) => setInvEmail(e.target.value)}
                  placeholder="teammate@company.com or @handle"
                  className="h-9 rounded-[9px] text-[13px]"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-3">
                <Label>Role</Label>
                <Select
                  value={invRole}
                  onValueChange={(v) => setInvRole(v as WorkspaceRole)}
                >
                  <SelectTrigger className="h-9 rounded-[9px] text-[12.5px] shadow-none">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {INVITEABLE_ROLES.map((r) => (
                      <SelectItem key={r} value={r} className="text-[12.5px]">
                        {ROLE_DISPLAY[r]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Expires in</Label>
                <Select value={invDays} onValueChange={setInvDays}>
                  <SelectTrigger className="h-9 rounded-[9px] text-[12.5px] shadow-none">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {["1", "3", "7", "14", "30"].map((d) => (
                      <SelectItem key={d} value={d} className="text-[12.5px]">
                        {d} {d === "1" ? "day" : "days"}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-end sm:col-span-2">
                <button
                  type="submit"
                  disabled={createInviteMutation.isPending}
                  className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-[9px] bg-[#0b6ef6] px-3 text-[12.5px] font-medium text-white transition hover:bg-[#095bd1] disabled:opacity-50"
                >
                  Generate
                </button>
              </div>
            </div>

            {lastCreatedCode && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 dark:border-emerald-900/50 dark:bg-emerald-950/30">
                <div className="flex items-center gap-2 text-[12.5px] text-emerald-800 dark:text-emerald-200">
                  <HIcon icon={CheckmarkCircle02Icon} size={15} />
                  <span>New invite ready:</span>
                  <code className="rounded bg-white px-2 py-0.5 font-mono text-[13px] font-semibold tracking-wide text-[#0f172a] dark:bg-[#111114] dark:text-white">
                    {lastCreatedCode}
                  </code>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => copyLink(lastCreatedCode)}
                    className="inline-flex h-7 items-center gap-1.5 rounded-[7px] border border-emerald-300 bg-white px-2.5 text-[12px] font-medium text-emerald-800 transition hover:bg-emerald-50 dark:border-emerald-800 dark:bg-[#111114] dark:text-emerald-200"
                  >
                    <HIcon icon={CopyLinkIcon} size={12} />
                    Copy link
                  </button>
                  <button
                    type="button"
                    onClick={() => copyCode(lastCreatedCode)}
                    className="inline-flex h-7 items-center gap-1.5 rounded-[7px] border border-emerald-300 bg-white px-2.5 text-[12px] font-medium text-emerald-800 transition hover:bg-emerald-50 dark:border-emerald-800 dark:bg-[#111114] dark:text-emerald-200"
                  >
                    <HIcon icon={Copy01Icon} size={12} />
                    Copy code
                  </button>
                </div>
              </div>
            )}
          </form>

          {/* Pending invites */}
          <div className="rounded-[14px] border border-[#e5e7eb] bg-white dark:border-[#232327] dark:bg-[#141418]">
            <div className="border-b border-[#eceef1] px-4 py-3 dark:border-[#232327]">
              <h3 className="text-[13.5px] font-semibold text-[#0f172a] dark:text-white">
                Pending invites
              </h3>
            </div>
            {invitesLoading ? (
              <p className="px-4 py-8 text-center text-[12.5px] text-[#71717a]">
                Loading invites...
              </p>
            ) : invites.length === 0 ? (
              <p className="px-4 py-8 text-center text-[12.5px] text-[#71717a]">
                No pending invite codes.
              </p>
            ) : (
              <div className="divide-y divide-[#eceef1] dark:divide-[#232327]">
                {invites.map((inv) => {
                  const expired = new Date(inv.expiresAt).getTime() < Date.now();
                  return (
                    <div
                      key={inv.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <code className="rounded-[6px] border border-[#e5e7eb] bg-[#f9f9f8] px-2 py-0.5 font-mono text-[12.5px] font-semibold text-[#0f172a] dark:border-[#27272c] dark:bg-[#1b1b20] dark:text-white">
                            {inv.code}
                          </code>
                          <span className="rounded-full border border-[#e5e7eb] bg-[#f9f9f8] px-2 py-0.5 text-[11px] font-medium text-[#52525b] dark:border-[#27272c] dark:bg-[#1b1b20] dark:text-[#a1a1aa]">
                            {ROLE_DISPLAY[inv.role]}
                          </span>
                          {expired && (
                            <span className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
                              Expired
                            </span>
                          )}
                        </div>
                        <p className="mt-1 flex items-center gap-1.5 text-[12px] text-[#71717a] dark:text-[#8e8e96]">
                          <HIcon icon={Mail01Icon} size={12} />
                          <span>{inv.email || "Anyone with code"}</span>
                          <span>·</span>
                          <span>Expires {fmtDate(inv.expiresAt)}</span>
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => copyLink(inv.code)}
                          className="inline-flex h-7 items-center gap-1.5 rounded-[7px] border border-[#e5e7eb] bg-white px-2.5 text-[12px] font-medium text-[#374151] transition hover:bg-[#f2f3f5] dark:border-[#27272c] dark:bg-[#1a1a1f] dark:text-[#d4d4d8] dark:hover:bg-[#232329]"
                        >
                          <HIcon icon={CopyLinkIcon} size={12} />
                          Copy link
                        </button>
                        <button
                          type="button"
                          onClick={() => copyCode(inv.code)}
                          className="inline-flex h-7 items-center gap-1.5 rounded-[7px] border border-[#e5e7eb] bg-white px-2.5 text-[12px] font-medium text-[#374151] transition hover:bg-[#f2f3f5] dark:border-[#27272c] dark:bg-[#1a1a1f] dark:text-[#d4d4d8] dark:hover:bg-[#232329]"
                        >
                          <HIcon icon={Copy01Icon} size={12} />
                          Code
                        </button>
                        <button
                          type="button"
                          disabled={revokeInviteMutation.isPending}
                          onClick={() => revokeInviteMutation.mutate(inv.id)}
                          title="Revoke invite"
                          className="inline-flex h-7 items-center gap-1 rounded-[7px] border border-[#e5e7eb] bg-white px-2 text-[12px] font-medium text-[#71717a] transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40 dark:border-[#27272c] dark:bg-[#1a1a1f] dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                        >
                          <HIcon icon={Delete01Icon} size={12} />
                          Revoke
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Accounts tab */}
      {activeTab === "accounts" && (
        <AccountsSection
          workspaces={workspaces}
          activeWorkspaceId={wid}
          onSwitch={handleSwitchWorkspace}
          onWorkspaceCreatedOrJoined={handleWorkspaceCreatedOrJoined}
        />
      )}

      {/* New sub-team modal */}
      <Dialog open={teamModalOpen} onOpenChange={setTeamModalOpen}>
        <DialogContent className="rounded-[16px] border-[#e5e7eb] shadow-none dark:border-[#27272c] dark:bg-[#111114]">
          <DialogHeader>
            <DialogTitle className="text-[16px]">Create sub-team</DialogTitle>
            <DialogDescription className="text-[12.5px]">
              Organize teammates around a department, squad, or product area.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (tName.trim().length < 2) return;
              createTeamMutation.mutate();
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="subteam-name">Team name</Label>
              <Input
                id="subteam-name"
                value={tName}
                onChange={(e) => setTName(e.target.value)}
                placeholder="e.g. Engineering"
                maxLength={60}
                required
                className="h-9 rounded-[9px] text-[13px]"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="subteam-desc">Description (optional)</Label>
              <Textarea
                id="subteam-desc"
                value={tDesc}
                onChange={(e) => setTDesc(e.target.value)}
                placeholder="What this sub-team owns"
                maxLength={250}
                className="min-h-[72px] rounded-[9px] text-[13px]"
              />
            </div>

            <div className="space-y-1.5">
              <Label>Team lead</Label>
              <Select value={tLeadId} onValueChange={setTLeadId}>
                <SelectTrigger className="h-9 rounded-[9px] text-[12.5px] shadow-none">
                  <SelectValue placeholder="Choose lead" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__me__" className="text-[12.5px]">
                    {user?.name} (you)
                  </SelectItem>
                  {members
                    .filter((m) => m.userId !== user?.id)
                    .map((m) => (
                      <SelectItem key={m.userId} value={m.userId} className="text-[12.5px]">
                        {m.user.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Color</Label>
              <div className="flex flex-wrap items-center gap-2">
                {TEAM_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setTColor(hex)}
                    aria-label={`Select color ${hex}`}
                    className={cn(
                      "h-6 w-6 rounded-full border-2 transition",
                      tColor === hex
                        ? "scale-110 border-[#0f172a] dark:border-white"
                        : "border-transparent hover:scale-105"
                    )}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>

            <DialogFooter>
              <button
                type="button"
                onClick={() => setTeamModalOpen(false)}
                className="h-9 rounded-[9px] border border-[#e5e7eb] bg-white px-4 text-[12.5px] font-medium text-[#374151] transition hover:bg-[#f2f3f5] dark:border-[#27272c] dark:bg-[#1a1a1f] dark:text-[#d4d4d8]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={tName.trim().length < 2 || createTeamMutation.isPending}
                className="h-9 rounded-[9px] bg-[#0b6ef6] px-4 text-[12.5px] font-medium text-white transition hover:bg-[#095bd1] disabled:opacity-50"
              >
                {createTeamMutation.isPending ? "Creating..." : "Create team"}
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Confirm remove member modal */}
      <Dialog
        open={Boolean(removeTarget)}
        onOpenChange={(open) => {
          if (!open) setRemoveTarget(null);
        }}
      >
        <DialogContent className="max-w-md rounded-[16px] border-[#e5e7eb] shadow-none dark:border-[#27272c] dark:bg-[#111114]">
          <DialogHeader>
            <DialogTitle className="text-[16px]">Remove member</DialogTitle>
            <DialogDescription className="text-[12.5px]">
              Remove{" "}
              <span className="font-medium text-[#0f172a] dark:text-white">
                {removeTarget?.user.name}
              </span>{" "}
              from {activeWorkspace?.name}? They will lose access to all spaces and channels, and their open tasks will be unassigned.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button
              type="button"
              onClick={() => setRemoveTarget(null)}
              className="h-9 rounded-[9px] border border-[#e5e7eb] bg-white px-4 text-[12.5px] font-medium text-[#374151] transition hover:bg-[#f2f3f5] dark:border-[#27272c] dark:bg-[#1a1a1f] dark:text-[#d4d4d8]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={removeMemberMutation.isPending}
              onClick={() => removeTarget && removeMemberMutation.mutate(removeTarget.id)}
              className="inline-flex h-9 items-center gap-1.5 rounded-[9px] bg-rose-600 px-4 text-[12.5px] font-medium text-white transition hover:bg-rose-700 disabled:opacity-50"
            >
              <HIcon icon={Delete01Icon} size={13} />
              {removeMemberMutation.isPending ? "Removing..." : "Remove member"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm transfer ownership modal */}
      <Dialog
        open={Boolean(transferTarget)}
        onOpenChange={(open) => {
          if (!open) setTransferTarget(null);
        }}
      >
        <DialogContent className="max-w-md rounded-[16px] border-[#e5e7eb] shadow-none dark:border-[#27272c] dark:bg-[#111114]">
          <DialogHeader>
            <DialogTitle className="text-[16px]">Transfer ownership</DialogTitle>
            <DialogDescription className="text-[12.5px]">
              Make{" "}
              <span className="font-medium text-[#0f172a] dark:text-white">
                {transferTarget?.user.name}
              </span>{" "}
              the Owner of {activeWorkspace?.name}? Your role will change to Admin.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button
              type="button"
              onClick={() => setTransferTarget(null)}
              className="h-9 rounded-[9px] border border-[#e5e7eb] bg-white px-4 text-[12.5px] font-medium text-[#374151] transition hover:bg-[#f2f3f5] dark:border-[#27272c] dark:bg-[#1a1a1f] dark:text-[#d4d4d8]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={transferOwnerMutation.isPending}
              onClick={() =>
                transferTarget && transferOwnerMutation.mutate(transferTarget.userId)
              }
              className="inline-flex h-9 items-center gap-1.5 rounded-[9px] bg-[#111113] px-4 text-[12.5px] font-medium text-white transition hover:bg-[#27272a] disabled:opacity-50 dark:bg-white dark:text-[#0a0a0a]"
            >
              <HIcon icon={Shield01Icon} size={13} />
              {transferOwnerMutation.isPending ? "Transferring..." : "Transfer ownership"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
