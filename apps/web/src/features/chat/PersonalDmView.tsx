import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  CheckmarkCircle02Icon,
  Mail01Icon,
  Message01Icon,
  SentIcon,
  UserAdd01Icon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import type { UserSummary } from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { getSocket } from "@/lib/socket";
import { cn, timeAgo } from "@/lib/utils";
import { UserAvatar } from "@/components/shared";
import { Input, Label } from "@/components/ui/input";

export interface DmMessageDTO {
  id: string;
  pairKey: string;
  senderId: string;
  recipientId: string;
  body: string;
  sender: UserSummary;
  readAt: string | null;
  createdAt: string;
}

export interface DmRequestDTO {
  id: string;
  status: string;
  note: string | null;
  sender: UserSummary;
  recipient: UserSummary;
  createdAt: string;
}

export interface DmRequestsResponse {
  incoming: DmRequestDTO[];
  outgoing: DmRequestDTO[];
}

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

export function PersonalDmView({
  peerId,
  onOpenDm,
}: {
  peerId: string | null;
  onOpenDm: (targetPeerId: string) => void;
}) {
  const { user, onlineUserIds } = useAuth();
  const qc = useQueryClient();

  const [draft, setDraft] = useState("");
  const [reqQuery, setReqQuery] = useState("");
  const [reqNote, setReqNote] = useState("");
  const endRef = useRef<HTMLDivElement | null>(null);

  const { data: requests = { incoming: [], outgoing: [] } } = useQuery({
    queryKey: ["dm-requests"],
    queryFn: () => api.get<DmRequestsResponse>("/dm/requests"),
    enabled: !peerId,
  });

  const { data: threadData, isLoading: threadLoading, error: threadError } = useQuery({
    queryKey: ["dm-messages", peerId],
    queryFn: () =>
      api.get<{ peer: UserSummary; messages: DmMessageDTO[] }>(
        `/dm/threads/${peerId}/messages`
      ),
    enabled: Boolean(peerId),
  });

  const messages = threadData?.messages ?? [];
  const peer = threadData?.peer ?? null;

  useEffect(() => {
    if (peerId && threadData) {
      qc.invalidateQueries({ queryKey: ["dm-threads"] });
    }
  }, [peerId, threadData, qc]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [peerId, messages.length]);

  useEffect(() => {
    const sock = getSocket();
    if (!sock || !peerId) return;

    const onDmMessage = (dto: DmMessageDTO) => {
      if (dto.senderId !== peerId && dto.recipientId !== peerId) return;
      qc.setQueryData<{ peer: UserSummary; messages: DmMessageDTO[] }>(
        ["dm-messages", peerId],
        (prev) => {
          if (!prev) return prev;
          if (prev.messages.some((m) => m.id === dto.id)) return prev;
          return { ...prev, messages: [...prev.messages, dto] };
        }
      );
      qc.invalidateQueries({ queryKey: ["dm-threads"] });
    };

    sock.on("dm:message", onDmMessage);
    return () => {
      sock.off("dm:message", onDmMessage);
    };
  }, [peerId, qc]);

  const sendMsg = useMutation({
    mutationFn: () =>
      api.post<DmMessageDTO>(`/dm/threads/${peerId}/messages`, {
        body: draft.trim(),
      }),
    onSuccess: (created) => {
      setDraft("");
      qc.setQueryData<{ peer: UserSummary; messages: DmMessageDTO[] }>(
        ["dm-messages", peerId],
        (prev) => {
          if (!prev) return prev;
          if (prev.messages.some((m) => m.id === created.id)) return prev;
          return { ...prev, messages: [...prev.messages, created] };
        }
      );
      qc.invalidateQueries({ queryKey: ["dm-threads"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const sendRequest = useMutation({
    mutationFn: () =>
      api.post<{ alreadyConnected?: boolean; peer?: UserSummary }>("/dm/requests", {
        query: reqQuery.trim(),
        note: reqNote.trim() || undefined,
      }),
    onSuccess: (res) => {
      setReqQuery("");
      setReqNote("");
      qc.invalidateQueries({ queryKey: ["dm-requests"] });
      qc.invalidateQueries({ queryKey: ["dm-threads"] });
      if (res.alreadyConnected && res.peer) {
        toast.success(`Opened chat with ${res.peer.name}`);
        onOpenDm(res.peer.id);
      } else {
        toast.success("DM request sent");
      }
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const acceptRequest = useMutation({
    mutationFn: (id: string) =>
      api.post<{ ok: boolean; peer: UserSummary }>(`/dm/requests/${id}/accept`),
    onSuccess: (res) => {
      toast.success(`Connected with ${res.peer.name}`);
      qc.invalidateQueries({ queryKey: ["dm-requests"] });
      qc.invalidateQueries({ queryKey: ["dm-threads"] });
      onOpenDm(res.peer.id);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const declineRequest = useMutation({
    mutationFn: (id: string) => api.post(`/dm/requests/${id}/decline`),
    onSuccess: () => {
      toast.success("Request declined");
      qc.invalidateQueries({ queryKey: ["dm-requests"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  // Requests / Find people view
  if (!peerId) {
    return (
      <div className="flex h-[calc(100vh-110px)] min-h-[420px] flex-col overflow-hidden rounded-[14px] border border-[#e6e7eb] bg-white dark:border-[#232327] dark:bg-[#111114]">
        <div className="flex h-[52px] shrink-0 items-center justify-between border-b border-[#eceef1] px-4 dark:border-[#232327]">
          <div className="flex items-center gap-2">
            <HIcon icon={Message01Icon} size={15} className="text-[#71717a]" />
            <h1 className="text-[15px] font-semibold tracking-[-0.01em] text-[#0f172a] dark:text-white">
              Direct Messages &amp; Requests
            </h1>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
          {/* Send new DM request */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!reqQuery.trim()) return;
              sendRequest.mutate();
            }}
            className="max-w-xl rounded-[14px] border border-[#e5e7eb] bg-[#fafafa] p-4 dark:border-[#232327] dark:bg-[#16161b]"
          >
            <div className="flex items-center gap-2">
              <HIcon icon={UserAdd01Icon} size={15} className="text-[#52525b]" />
              <h2 className="text-[13.5px] font-semibold text-[#0f172a] dark:text-white">
                Start a personal conversation
              </h2>
            </div>
            <p className="mt-0.5 text-[12px] text-[#71717a] dark:text-[#8e8e96]">
              Find any Taskly user by <code className="font-mono">@username</code> or email. They must accept before messages open.
            </p>
            <div className="mt-3 space-y-2.5">
              <div className="space-y-1">
                <Label htmlFor="dm-req-query">@username or email</Label>
                <Input
                  id="dm-req-query"
                  value={reqQuery}
                  onChange={(e) => setReqQuery(e.target.value)}
                  placeholder="@handle or person@example.com"
                  className="h-9 rounded-[9px] bg-white text-[13px] dark:bg-[#111114]"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="dm-req-note">Intro note (optional)</Label>
                <Input
                  id="dm-req-note"
                  value={reqNote}
                  onChange={(e) => setReqNote(e.target.value)}
                  placeholder="Hi, wanted to sync on..."
                  maxLength={240}
                  className="h-9 rounded-[9px] bg-white text-[13px] dark:bg-[#111114]"
                />
              </div>
              <button
                type="submit"
                disabled={!reqQuery.trim() || sendRequest.isPending}
                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#0b6ef6] px-4 text-[12.5px] font-medium text-white transition hover:bg-[#095bd1] disabled:opacity-50"
              >
                <HIcon icon={SentIcon} size={13} />
                {sendRequest.isPending ? "Sending..." : "Send request"}
              </button>
            </div>
          </form>

          {/* Incoming requests */}
          <div className="max-w-xl space-y-2">
            <h3 className="text-[13px] font-semibold text-[#0f172a] dark:text-white">
              Incoming requests ({requests.incoming.length})
            </h3>
            {requests.incoming.length === 0 ? (
              <p className="rounded-[12px] border border-dashed border-[#e5e7eb] px-4 py-6 text-center text-[12px] text-[#8b8f98] dark:border-[#27272c]">
                No pending message requests.
              </p>
            ) : (
              <div className="divide-y divide-[#eceef1] rounded-[12px] border border-[#e5e7eb] bg-white dark:divide-[#232327] dark:border-[#232327] dark:bg-[#141418]">
                {requests.incoming.map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <UserAvatar user={r.sender} size="sm" />
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-medium text-[#0f172a] dark:text-white">
                          {r.sender.name}
                          {r.sender.username && (
                            <span className="ml-1.5 font-mono text-[11px] font-normal text-[#8b8f98]">
                              @{r.sender.username}
                            </span>
                          )}
                        </p>
                        <p className="truncate text-[11.5px] text-[#71717a]">
                          {r.note || r.sender.email}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={declineRequest.isPending}
                        onClick={() => declineRequest.mutate(r.id)}
                        className="h-7 rounded-[7px] border border-[#e5e7eb] bg-white px-2.5 text-[12px] font-medium text-[#52525b] hover:bg-[#f2f3f5] dark:border-[#27272c] dark:bg-[#1a1a1f]"
                      >
                        Decline
                      </button>
                      <button
                        type="button"
                        disabled={acceptRequest.isPending}
                        onClick={() => acceptRequest.mutate(r.id)}
                        className="inline-flex h-7 items-center gap-1 rounded-full bg-[#0b6ef6] px-3 text-[12px] font-medium text-white hover:bg-[#095bd1]"
                      >
                        <HIcon icon={CheckmarkCircle02Icon} size={12} />
                        Accept
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Outgoing requests */}
          {requests.outgoing.length > 0 && (
            <div className="max-w-xl space-y-2">
              <h3 className="text-[13px] font-semibold text-[#0f172a] dark:text-white">
                Sent requests ({requests.outgoing.length})
              </h3>
              <div className="divide-y divide-[#eceef1] rounded-[12px] border border-[#e5e7eb] bg-white dark:divide-[#232327] dark:border-[#232327] dark:bg-[#141418]">
                {requests.outgoing.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between gap-3 px-4 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <UserAvatar user={r.recipient} size="xs" />
                      <div className="min-w-0">
                        <p className="truncate text-[12.5px] font-medium text-[#0f172a] dark:text-white">
                          {r.recipient.name}
                          {r.recipient.username && (
                            <span className="ml-1.5 font-mono text-[11px] font-normal text-[#8b8f98]">
                              @{r.recipient.username}
                            </span>
                          )}
                        </p>
                        <p className="truncate text-[11px] text-[#8b8f98]">
                          <HIcon icon={Mail01Icon} size={10} className="mr-1 inline" />
                          Pending · sent {timeAgo(r.createdAt)}
                        </p>
                      </div>
                    </div>
                    <span className="rounded-full border border-[#e5e7eb] bg-[#f9f9f8] px-2 py-0.5 text-[10.5px] font-medium text-[#71717a] dark:border-[#27272c] dark:bg-[#1b1b20]">
                      Waiting
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Active 1:1 Personal DM Thread
  return (
    <div className="flex h-[calc(100vh-110px)] min-h-[420px] flex-col overflow-hidden rounded-[14px] border border-[#e6e7eb] bg-white dark:border-[#232327] dark:bg-[#111114]">
      <div className="flex h-[52px] shrink-0 items-center justify-between border-b border-[#eceef1] px-4 dark:border-[#232327]">
        {peer ? (
          <div className="flex min-w-0 items-center gap-2.5">
            <UserAvatar user={peer} size="sm" online={onlineUserIds.includes(peer.id)} />
            <div className="min-w-0">
              <p className="truncate text-[14px] font-semibold tracking-[-0.01em] text-[#0f172a] dark:text-white">
                {peer.name}
              </p>
              <p className="truncate text-[11px] text-[#8b8f98]">
                {peer.username ? `@${peer.username} · ` : ""}
                {peer.email}
              </p>
            </div>
          </div>
        ) : (
          <span className="text-[13.5px] font-medium text-[#8b8f98]">Direct Message</span>
        )}
        <span className="rounded-full border border-[#e5e7eb] bg-[#f9f9f8] px-2 py-0.5 text-[10.5px] font-medium text-[#71717a] dark:border-[#27272c] dark:bg-[#1b1b20]">
          Personal DM
        </span>
      </div>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-3">
        {threadLoading ? (
          <p className="py-10 text-center text-[12.5px] text-[#8b8f98]">Loading messages...</p>
        ) : threadError ? (
          <p className="py-10 text-center text-[12.5px] text-rose-600">
            {threadError instanceof Error ? threadError.message : "Could not load conversation"}
          </p>
        ) : messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <p className="text-[13.5px] font-semibold text-[#0f172a] dark:text-white">
              Connected with {peer?.name}
            </p>
            <p className="mt-1 text-[12px] text-[#8b8f98]">
              This is a private personal conversation across your Taskly account.
            </p>
          </div>
        ) : (
          messages.map((m) => {
            const mine = m.senderId === user?.id;
            return (
              <div
                key={m.id}
                className={cn("flex items-end gap-2", mine ? "justify-end" : "justify-start")}
              >
                {!mine && <UserAvatar user={m.sender} size="xs" />}
                <div
                  className={cn(
                    "max-w-[72%] rounded-[12px] px-3 py-2 text-[13px] leading-relaxed",
                    mine
                      ? "bg-[#111113] text-white dark:bg-white dark:text-[#0a0a0a]"
                      : "border border-[#eceef1] bg-[#f9f9f8] text-[#0f172a] dark:border-[#232327] dark:bg-[#18181d] dark:text-white"
                  )}
                >
                  <p className="whitespace-pre-wrap break-words">{m.body}</p>
                  <p
                    className={cn(
                      "mt-0.5 text-[10px]",
                      mine ? "text-white/65 dark:text-[#52525b]" : "text-[#8b8f98]"
                    )}
                  >
                    {timeAgo(m.createdAt)}
                  </p>
                </div>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!draft.trim()) return;
          sendMsg.mutate();
        }}
        className="flex shrink-0 items-center gap-2 border-t border-[#eceef1] px-4 py-2.5 dark:border-[#232327]"
      >
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={peer ? `Message ${peer.name}` : "Write a message..."}
          className="h-9 flex-1 rounded-[10px] border border-[#e2e5ea] bg-[#fafafa] px-3 text-[13px] outline-none transition placeholder:text-[#9ca3af] focus:border-[#a1a1aa] focus:bg-white focus:ring-1 focus:ring-[#a1a1aa]/30 dark:border-[#27272c] dark:bg-[#17171b] dark:text-white"
        />
        <button
          type="submit"
          disabled={!draft.trim() || sendMsg.isPending}
          aria-label="Send message"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#111113] text-white transition hover:bg-[#27272a] disabled:opacity-45 dark:bg-white dark:text-[#0a0a0a]"
        >
          <HIcon icon={SentIcon} size={15} />
        </button>
      </form>
    </div>
  );
}
