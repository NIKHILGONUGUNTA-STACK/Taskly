import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { format } from "date-fns";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  AlertCircleIcon,
  ArrowRight01Icon,
  Building02Icon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  UserAdd01Icon,
  UserGroupIcon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import type { WorkspaceRole } from "@taskly/shared";
import { DocketMark } from "@/components/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

interface InvitePreview {
  valid: boolean;
  reason?: string;
  code?: string;
  workspaceName?: string;
  workspaceType?: "PERSONAL" | "TEAM";
  role?: WorkspaceRole;
  memberCount?: number;
  expiresAt?: string;
  emailBound?: boolean;
}

const ROLE_DISPLAY: Record<WorkspaceRole, string> = {
  OWNER: "Owner",
  ADMIN: "Admin",
  TEAM_LEAD: "Team lead",
  MEMBER: "Member",
  VIEWER: "Viewer",
};

const PENDING_INVITE_KEY = "taskly_pending_invite";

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

export function JoinInvitePage() {
  const { code = "" } = useParams<{ code: string }>();
  const { user, loading: authLoading, setActiveWorkspaceId, refreshSession } = useAuth();
  const navigate = useNavigate();

  const normalized = code.trim().toUpperCase();
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .get<InvitePreview>(`/workspaces/invites/${encodeURIComponent(normalized)}/preview`)
      .then((res) => {
        if (active) setPreview(res);
      })
      .catch(() => {
        if (active) setPreview({ valid: false, reason: "Could not validate invite link" });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [normalized]);

  // If already logged in and returning via redirect, clear stored pending code
  useEffect(() => {
    if (user && sessionStorage.getItem(PENDING_INVITE_KEY) === normalized) {
      sessionStorage.removeItem(PENDING_INVITE_KEY);
    }
  }, [user, normalized]);

  const handleAuthRedirect = (path: "/login" | "/register") => {
    sessionStorage.setItem(PENDING_INVITE_KEY, normalized);
    navigate(`${path}?next=${encodeURIComponent(`/join/${normalized}`)}`);
  };

  const handleAccept = async () => {
    setJoining(true);
    try {
      const res = await api.post<{ ok: boolean; workspaceId: string; name: string }>(
        `/workspaces/invites/${encodeURIComponent(normalized)}/accept`
      );
      sessionStorage.removeItem(PENDING_INVITE_KEY);
      setActiveWorkspaceId(res.workspaceId);
      await refreshSession();
      toast.success(`Joined "${res.name}"`);
      navigate("/app");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not join workspace");
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f9f9f8] px-4 py-10 dark:bg-[#0d0d0f]">
      <div className="w-full max-w-[440px] rounded-[16px] border border-[#e6e7eb] bg-white p-6 dark:border-[#232327] dark:bg-[#111114]">
        {/* Brand mark */}
        <div className="mb-5 flex items-center gap-2">
          <DocketMark className="h-7 w-7" />
          <span className="text-[15px] font-semibold tracking-[-0.015em] text-[#0f172a] dark:text-white">
            Docket
          </span>
        </div>

        {loading || authLoading ? (
          <div className="py-10 text-center text-[13px] text-[#71717a]">
            Checking invite link...
          </div>
        ) : !preview?.valid ? (
          <div className="space-y-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-[10px] border border-rose-200 bg-rose-50 text-rose-600 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-400">
              <HIcon icon={AlertCircleIcon} size={18} />
            </div>
            <div>
              <h1 className="text-[18px] font-semibold tracking-[-0.015em] text-[#0f172a] dark:text-white">
                Invite unavailable
              </h1>
              <p className="mt-1 text-[13px] text-[#71717a] dark:text-[#a1a1aa]">
                {preview?.reason || "This invite code is invalid or expired."}
              </p>
            </div>
            <div className="flex items-center gap-2 pt-2">
              <Link
                to={user ? "/app" : "/login"}
                className="inline-flex h-9 items-center gap-1.5 rounded-[9px] border border-[#e5e7eb] bg-[#111113] px-4 text-[12.5px] font-medium text-white transition hover:bg-[#27272a] dark:border-white dark:bg-white dark:text-[#0a0a0a]"
              >
                {user ? "Back to workspace" : "Go to sign in"}
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-[10px] border border-[#e5e7eb] bg-[#f9f9f8] text-[#0f172a] dark:border-[#27272c] dark:bg-[#1a1a1f] dark:text-white">
              <HIcon
                icon={preview.workspaceType === "TEAM" ? Building02Icon : UserGroupIcon}
                size={18}
              />
            </div>

            <div>
              <p className="text-[12px] font-medium text-[#71717a] dark:text-[#8e8e96]">
                Workspace invitation
              </p>
              <h1 className="mt-1 text-[20px] font-semibold tracking-[-0.02em] text-[#0f172a] dark:text-white">
                Join {preview.workspaceName}
              </h1>
              <p className="mt-1 text-[13px] text-[#71717a] dark:text-[#a1a1aa]">
                You&apos;ve been invited as{" "}
                <span className="font-medium text-[#0f172a] dark:text-white">
                  {preview.role ? ROLE_DISPLAY[preview.role] : "Member"}
                </span>
                .
              </p>
            </div>

            <div className="space-y-2 rounded-[12px] border border-[#eceef1] bg-[#fafafa] px-3.5 py-3 text-[12px] text-[#52525b] dark:border-[#232327] dark:bg-[#17171b] dark:text-[#a1a1aa]">
              <div className="flex items-center justify-between">
                <span>Plan</span>
                <span className="font-medium text-[#0f172a] dark:text-white">
                  {preview.workspaceType === "TEAM" ? "Team plan" : "Personal plan"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Members</span>
                <span className="font-medium tabular-nums text-[#0f172a] dark:text-white">
                  {preview.memberCount ?? 1}
                </span>
              </div>
              {preview.expiresAt && (
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1">
                    <HIcon icon={Clock01Icon} size={12} />
                    Expires
                  </span>
                  <span className="font-medium tabular-nums text-[#0f172a] dark:text-white">
                    {format(new Date(preview.expiresAt), "MMM d, yyyy")}
                  </span>
                </div>
              )}
              {preview.emailBound && (
                <p className="border-t border-[#e5e7eb] pt-2 text-[11.5px] text-amber-700 dark:border-[#27272c] dark:text-amber-300">
                  This invite is restricted to a specific email address.
                </p>
              )}
            </div>

            {user ? (
              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={joining}
                  onClick={handleAccept}
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full bg-[#0b6ef6] px-4 text-[13px] font-medium text-white transition hover:bg-[#095bd1] disabled:opacity-50"
                >
                  <HIcon icon={CheckmarkCircle02Icon} size={15} />
                  {joining ? "Joining workspace..." : `Accept & join ${preview.workspaceName}`}
                </button>
                <p className="text-center text-[11.5px] text-[#71717a] dark:text-[#8e8e96]">
                  Signed in as {user.email}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => handleAuthRedirect("/login")}
                  className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-full bg-[#0b6ef6] px-4 text-[13px] font-medium text-white transition hover:bg-[#095bd1]"
                >
                  Sign in to join
                  <HIcon icon={ArrowRight01Icon} size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => handleAuthRedirect("/register")}
                  className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-full border border-[#e5e7eb] bg-white px-4 text-[13px] font-medium text-[#374151] transition hover:bg-[#f2f3f5] dark:border-[#27272c] dark:bg-[#1a1a1f] dark:text-[#d4d4d8]"
                >
                  <HIcon icon={UserAdd01Icon} size={14} />
                  Create account &amp; join
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
