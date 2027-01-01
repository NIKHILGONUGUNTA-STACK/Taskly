import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  Copy01Icon,
  Share08Icon,
  Tick02Icon,
  UserAdd01Icon,
  Video01Icon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import type { MeetingDTO, WorkspaceMemberDTO } from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { UserAvatar } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ActionTooltip, TooltipProvider } from "@/components/ui/tooltip";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

function HIcon({
  icon,
  size = 14,
  className,
}: {
  icon: IconSvgElement;
  size?: number;
  className?: string;
}) {
  return <HugeiconsIcon icon={icon} size={size} strokeWidth={1.7} className={className} />;
}

/**
 * Compact zero-scroll Google Meet–style joining info modal.
 * Shows just the clean room code with copy icon at end + quick teammate invite by name/email.
 */
export function MeetingLinkModal({
  open,
  onOpenChange,
  meeting,
  members,
  isTeam,
  onJoinMeeting,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  meeting: MeetingDTO | null;
  members: WorkspaceMemberDTO[];
  isTeam: boolean;
  onJoinMeeting: (roomCode: string) => void;
}) {
  const { activeWorkspace, user } = useAuth();
  const qc = useQueryClient();
  const wid = activeWorkspace?.workspaceId;

  const [copied, setCopied] = useState(false);
  const [query, setQuery] = useState("");
  const [invitedIds, setInvitedIds] = useState<string[]>([]);
  const prevOpenRef = useRef(false);

  useEffect(() => {
    if (open && !prevOpenRef.current) {
      setCopied(false);
      setQuery("");
      setInvitedIds(meeting?.participants.map((p) => p.user.id) ?? []);
    }
    prevOpenRef.current = open;
  }, [open, meeting]);

  const inviteMutation = useMutation({
    mutationFn: (userId: string) =>
      api.post(`/workspaces/${wid}/meetings/${meeting!.id}/invite`, { userId }),
    onSuccess: (_res, uid) => {
      setInvitedIds((prev) => (prev.includes(uid) ? prev : [...prev, uid]));
      toast.success("Invite sent");
      qc.invalidateQueries({ queryKey: ["meetings", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const matchingMembers = useMemo(() => {
    if (!isTeam || !query.trim()) return [];
    const q = query.trim().toLowerCase();
    return members
      .filter(
        (m) =>
          m.userId !== user?.id &&
          !invitedIds.includes(m.userId) &&
          (m.user.name.toLowerCase().includes(q) ||
            m.user.email.toLowerCase().includes(q))
      )
      .slice(0, 3);
  }, [isTeam, members, query, user?.id, invitedIds]);

  if (!meeting) return null;

  const fullUrl = `${window.location.origin}/app/meetings?room=${encodeURIComponent(
    meeting.roomCode
  )}`;

  const handleCopy = () => {
    navigator.clipboard.writeText(fullUrl);
    setCopied(true);
    toast.success("Meeting link copied");
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleShare = async () => {
    const text = `Join my Docket meeting (${meeting.roomCode}): ${fullUrl}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: meeting.title, text, url: fullUrl });
        return;
      } catch {
        // fallback copy
      }
    }
    navigator.clipboard.writeText(text);
    toast.success("Share details copied");
  };

  return (
    <TooltipProvider delayDuration={120} skipDelayDuration={200}>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[380px] gap-3.5 overflow-hidden border-[#e5e7eb] p-5 shadow-none dark:border-[#27272c] dark:bg-[#16161b]">
        <DialogHeader className="space-y-1">
          <DialogTitle className="text-[16px] font-semibold">
            Here’s your joining info
          </DialogTitle>
          <DialogDescription className="text-[12px]">
            Send this code to people you want to meet with.
          </DialogDescription>
        </DialogHeader>

        {/* Compact code pill with copy icon right at the end (no full URL dump!) */}
        <div className="flex items-center justify-between gap-2 rounded-[10px] border border-[#e5e7eb] bg-[#f5f6f8] px-3 py-2.5 dark:border-[#2a2a32] dark:bg-[#1d1d24]">
          <span className="truncate font-mono text-[13px] font-medium text-[#0f172a] dark:text-white">
            {meeting.roomCode}
          </span>
          <ActionTooltip label={copied ? "Copied" : "Copy meeting link"} side="left">
            <button
              type="button"
              onClick={handleCopy}
              aria-label="Copy meeting link"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#52525b] transition hover:bg-[#e5e7eb] hover:text-[#0f172a] dark:text-zinc-300 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <HIcon icon={copied ? Tick02Icon : Copy01Icon} size={15} />
            </button>
          </ActionTooltip>
        </div>

        {/* Compact invite people by name/email (Team Plan) */}
        {isTeam && members.length > 1 && (
          <div className="space-y-1.5">
            <div className="relative">
              <HIcon
                icon={UserAdd01Icon}
                size={13.5}
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#8b8f98]"
              />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Invite teammate by name or email..."
                className="h-8 pl-8 text-[12px]"
              />
            </div>
            {matchingMembers.length > 0 && (
              <div className="space-y-0.5 rounded-[9px] border border-[#eceef1] p-1 dark:border-[#27272c]">
                {matchingMembers.map((m) => (
                  <button
                    key={m.userId}
                    type="button"
                    disabled={inviteMutation.isPending}
                    onClick={() => inviteMutation.mutate(m.userId)}
                    className="flex w-full items-center justify-between gap-2 rounded-[7px] px-2 py-1.5 text-left text-[12px] transition hover:bg-[#f2f3f5] dark:hover:bg-white/5"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <UserAvatar user={m.user} size="xs" className="h-5 w-5" />
                      <span className="truncate font-medium">{m.user.name}</span>
                      <span className="truncate text-[11px] text-[#8b8f98]">
                        {m.user.email}
                      </span>
                    </span>
                    <span className="shrink-0 text-[11px] font-medium text-[#0b6ef6]">
                      Invite
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void handleShare()}
            className="h-8 gap-1.5 rounded-full px-3 text-[12px]"
          >
            <HIcon icon={Share08Icon} size={13} /> Share
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              onOpenChange(false);
              onJoinMeeting(meeting.roomCode);
            }}
            className="h-8 gap-1.5 rounded-full bg-[#0b6ef6] px-4 text-[12px] text-white hover:bg-[#095bd1]"
          >
            <HIcon icon={Video01Icon} size={13.5} /> Join now
          </Button>
        </div>
      </DialogContent>
    </Dialog>
    </TooltipProvider>
  );
}
