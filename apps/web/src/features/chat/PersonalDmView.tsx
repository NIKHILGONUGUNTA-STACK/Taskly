import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  BubbleChatIcon,
  CheckmarkCircle02Icon,
  LockIcon,
  Mail01Icon,
  Message01Icon,
  SentIcon,
  SmileIcon,
  UserAdd01Icon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import type { E2EEPublicKeyDTO, UserSummary } from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useE2EE } from "@/hooks/useE2EE";
import { decryptMessage, encryptMessage, makePairKey } from "@/lib/e2ee";
import { getSocket } from "@/lib/socket";
import { cn, timeAgo } from "@/lib/utils";
import { UserAvatar } from "@/components/shared";
import { ChatComposer } from "@/components/chat/ChatComposer";
import { E2EESetupDialog, type E2EEDialogMode } from "@/components/chat/E2EESetupDialog";
import { Input, Label } from "@/components/ui/input";

const QUICK_EMOJIS = ["👍", "❤️", "🔥", "✅", "👀"];

export interface DmMessageDTO {
  id: string;
  pairKey: string;
  senderId: string;
  recipientId: string;
  body: string;
  isEncrypted?: boolean;
  encryptionAlgo?: string | null;
  encryptionIv?: string | null;
  senderKeyVersion?: number | null;
  recipientKeyVersion?: number | null;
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
  const [replyTo, setReplyTo] = useState<{ authorName: string; body: string } | null>(null);
  const [reactOpenFor, setReactOpenFor] = useState<string | null>(null);
  const [localReactions, setLocalReactions] = useState<Record<string, string[]>>({});
  const [e2eeDialog, setE2EEDialog] = useState<E2EEDialogMode>(null);
  const [decryptedMap, setDecryptedMap] = useState<Record<string, string>>({});
  const e2ee = useE2EE();
  const endRef = useRef<HTMLDivElement | null>(null);

  const { data: peerKey = null } = useQuery({
    queryKey: ["e2ee-peer", peerId],
    queryFn: () => api.get<E2EEPublicKeyDTO | null>(`/e2ee/users/${peerId}`),
    enabled: Boolean(peerId),
  });
  const e2eeActive = e2ee.status === "ready" && Boolean(peerKey);
  const scopeId = user?.id && peerId ? makePairKey(user.id, peerId) : "";

  const { data: requests = { incoming: [], outgoing: [] } } = useQuery({
    queryKey: ["dm-requests"],
    queryFn: () => api.get<DmRequestsResponse>("/dm/requests"),
    enabled: !peerId,
  });

  const {
    data: threadData,
    isLoading: threadLoading,
    error: threadError,
  } = useQuery({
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
    setReplyTo(null);
    setReactOpenFor(null);
    if (peerId && threadData) {
      qc.invalidateQueries({ queryKey: ["dm-threads"] });
    }
  }, [peerId, threadData, qc]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [peerId, messages.length]);

  useEffect(() => {
    let active = true;
    if (!scopeId || e2ee.status !== "ready" || !peerKey) {
      setDecryptedMap({});
      return;
    }
    const encryptedRows = messages.filter((m) => m.isEncrypted && m.encryptionIv);
    if (encryptedRows.length === 0) return;

    (async () => {
      const aes = await e2ee.deriveAesForPeer(peerKey, scopeId);
      if (!aes || !active) return;
      const updates: Record<string, string> = {};
      await Promise.all(
        encryptedRows.map(async (m) => {
          try {
            updates[m.id] = await decryptMessage(aes, m.body, m.encryptionIv!, scopeId);
          } catch {
            updates[m.id] = "Encrypted message (could not decrypt with current key)";
          }
        })
      );
      if (active) setDecryptedMap((prev) => ({ ...prev, ...updates }));
    })();

    return () => {
      active = false;
    };
  }, [messages, scopeId, peerKey, e2ee.status, e2ee.deriveAesForPeer]);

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
    mutationFn: async () => {
      const text = draft.trim();
      const plain = replyTo
        ? `> ${replyTo.authorName}: ${replyTo.body.slice(0, 80)}\n${text}`
        : text;
      if (e2eeActive && peerKey && scopeId && e2ee.localKey) {
        const aes = await e2ee.deriveAesForPeer(peerKey, scopeId);
        if (aes) {
          const enc = await encryptMessage(aes, plain, scopeId);
          return api.post<DmMessageDTO>(`/dm/threads/${peerId}/messages`, {
            ...enc,
            senderKeyVersion: e2ee.localKey.keyVersion,
            recipientKeyVersion: peerKey.keyVersion,
          });
        }
      }
      return api.post<DmMessageDTO>(`/dm/threads/${peerId}/messages`, { body: plain });
    },
    onSuccess: (created) => {
      setDraft("");
      setReplyTo(null);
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

  const toggleQuickEmoji = (msgId: string, emoji: string) => {
    setLocalReactions((prev) => {
      const cur = prev[msgId] ?? [];
      const next = cur.includes(emoji) ? cur.filter((e) => e !== emoji) : [...cur, emoji];
      return { ...prev, [msgId]: next };
    });
    setReactOpenFor(null);
  };

  // Requests / Find external people view (flat, no outer card box)
  if (!peerId) {
    return (
      <div className="flex h-full flex-col px-5 lg:px-6">
        <div className="flex h-[48px] shrink-0 items-center justify-between border-b border-[#eceef1] px-1 dark:border-[#232327]">
          <div className="flex items-center gap-2">
            <HIcon icon={Message01Icon} size={15} className="text-[#71717a]" />
            <h1 className="text-[15px] font-semibold tracking-[-0.01em] text-[#0f172a] dark:text-white">
              Find people &amp; requests
            </h1>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto py-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!reqQuery.trim()) return;
              sendRequest.mutate();
            }}
            className="max-w-lg space-y-3"
          >
            <div className="flex items-center gap-2">
              <HIcon icon={UserAdd01Icon} size={15} className="text-[#52525b]" />
              <h2 className="text-[13.5px] font-semibold text-[#0f172a] dark:text-white">
                Message someone outside your team
              </h2>
            </div>
            <p className="text-[12px] text-[#71717a] dark:text-[#8e8e96]">
              Teammates in your workspace appear directly under Direct Messages. Use{" "}
              <code className="font-mono">@username</code> or email to connect with other Taskly users.
            </p>
            <div className="space-y-2.5 pt-1">
              <div className="space-y-1">
                <Label htmlFor="dm-req-query">@username or email</Label>
                <Input
                  id="dm-req-query"
                  value={reqQuery}
                  onChange={(e) => setReqQuery(e.target.value)}
                  placeholder="@handle or person@example.com"
                  className="h-9 rounded-[9px] text-[13px]"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="dm-req-note">Intro note (optional)</Label>
                <Input
                  id="dm-req-note"
                  value={reqNote}
                  onChange={(e) => setReqNote(e.target.value)}
                  placeholder="Hi, wanted to connect about..."
                  maxLength={240}
                  className="h-9 rounded-[9px] text-[13px]"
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

          <div className="max-w-lg space-y-2 border-t border-[#eceef1] pt-4 dark:border-[#232327]">
            <h3 className="text-[13px] font-semibold text-[#0f172a] dark:text-white">
              Incoming requests ({requests.incoming.length})
            </h3>
            {requests.incoming.length === 0 ? (
              <p className="py-4 text-[12px] text-[#8b8f98]">No pending message requests.</p>
            ) : (
              <div className="divide-y divide-[#eceef1] dark:divide-[#232327]">
                {requests.incoming.map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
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
                        className="h-7 rounded-[7px] border border-[#e5e7eb] px-2.5 text-[12px] font-medium text-[#52525b] hover:bg-[#f2f3f5] dark:border-[#27272c]"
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

          {requests.outgoing.length > 0 && (
            <div className="max-w-lg space-y-2 border-t border-[#eceef1] pt-4 dark:border-[#232327]">
              <h3 className="text-[13px] font-semibold text-[#0f172a] dark:text-white">
                Sent requests ({requests.outgoing.length})
              </h3>
              <div className="divide-y divide-[#eceef1] dark:divide-[#232327]">
                {requests.outgoing.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between gap-3 py-2.5"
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
                          Pending · {timeAgo(r.createdAt)}
                        </p>
                      </div>
                    </div>
                    <span className="rounded-full bg-[#f2f3f5] px-2 py-0.5 text-[10.5px] font-medium text-[#71717a] dark:bg-[#1f1f26]">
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

  // Clean borderless WhatsApp-style 1:1 DM view
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-[52px] shrink-0 items-center justify-between gap-2 border-b border-[#eceef1] px-5 dark:border-[#232327]">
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
        {peer && (
          <div className="flex shrink-0 items-center gap-1.5">
            {e2eeActive ? (
              <span
                title={`Safety number: ${peerKey?.fingerprint}`}
                className="inline-flex h-6 items-center gap-1 rounded-full bg-emerald-50 px-2.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
              >
                <HIcon icon={LockIcon} size={11} />
                Encrypted
              </span>
            ) : e2ee.status === "missing" ? (
              <button
                type="button"
                onClick={() => setE2EEDialog("enable")}
                className="inline-flex h-6 items-center gap-1 rounded-full border border-[#e5e7eb] px-2.5 text-[11px] font-medium text-[#52525b] hover:bg-[#f2f3f5] dark:border-[#27272c] dark:text-[#d4d4d8]"
              >
                <HIcon icon={LockIcon} size={11} />
                Enable E2EE
              </button>
            ) : e2ee.status === "locked" ? (
              <button
                type="button"
                onClick={() => setE2EEDialog(e2ee.hasBackup ? "unlock" : "reset")}
                className="inline-flex h-6 items-center gap-1 rounded-full bg-amber-50 px-2.5 text-[11px] font-medium text-amber-700 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-300"
              >
                <HIcon icon={LockIcon} size={11} />
                Unlock keys
              </button>
            ) : (
              <span className="text-[11px] text-[#8b8f98]">
                Not encrypted · waiting for key
              </span>
            )}
          </div>
        )}
      </div>

      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-5 py-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {threadLoading ? (
          <p className="py-10 text-center text-[12.5px] text-[#8b8f98]">Loading messages...</p>
        ) : threadError ? (
          <p className="py-10 text-center text-[12.5px] text-rose-600">
            {threadError instanceof Error ? threadError.message : "Could not load conversation"}
          </p>
        ) : messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <p className="text-[13.5px] font-semibold text-[#0f172a] dark:text-white">
              Say hello to {peer?.name}
            </p>
            <p className="mt-1 text-[12px] text-[#8b8f98]">
              Private direct conversation across your Taskly account.
            </p>
          </div>
        ) : (
          messages.map((m) => {
            const mine = m.senderId === user?.id;
            const emojis = localReactions[m.id] ?? [];
            const resolvedBody = m.isEncrypted
              ? decryptedMap[m.id] ??
                (e2ee.status === "locked"
                  ? "Locked encrypted message"
                  : e2ee.status === "missing"
                  ? "Enable encryption to view this message"
                  : "Decrypting...")
              : m.body;
            const lines = resolvedBody.split("\n");
            const hasQuote = lines[0]?.startsWith("> ");
            const quoteLine = hasQuote ? lines[0].slice(2) : null;
            const mainBody = hasQuote ? lines.slice(1).join("\n") : resolvedBody;

            return (
              <div
                key={m.id}
                className={cn(
                  "group flex items-start gap-2",
                  mine ? "justify-end" : "justify-start"
                )}
              >
                {!mine && <UserAvatar user={m.sender} size="xs" className="mt-0.5 shrink-0" />}

                {/* Hover actions on LEFT of own bubbles */}
                {mine && (
                  <div className="relative mt-1 hidden items-center gap-0.5 rounded-full border border-[#e5e7eb] bg-white px-1 py-0.5 group-hover:flex dark:border-[#2a2a30] dark:bg-[#16161b]">
                    <button
                      type="button"
                      title="React"
                      onClick={() => setReactOpenFor((v) => (v === m.id ? null : m.id))}
                      className="flex h-6 w-6 items-center justify-center rounded-full text-[#71717a] hover:bg-[#f2f3f5]"
                    >
                      <HIcon icon={SmileIcon} size={13} />
                    </button>
                    <button
                      type="button"
                      title="Reply"
                      onClick={() => setReplyTo({ authorName: "You", body: mainBody })}
                      className="flex h-6 w-6 items-center justify-center rounded-full text-[#71717a] hover:bg-[#f2f3f5]"
                    >
                      <HIcon icon={BubbleChatIcon} size={13} />
                    </button>
                    {reactOpenFor === m.id && (
                      <div className="absolute bottom-8 right-0 z-20 flex items-center gap-0.5 rounded-full border border-[#e5e7eb] bg-white px-1.5 py-1 dark:border-[#2a2a30] dark:bg-[#141418]">
                        {QUICK_EMOJIS.map((em) => (
                          <button
                            key={em}
                            type="button"
                            onClick={() => toggleQuickEmoji(m.id, em)}
                            className="flex h-6 w-6 items-center justify-center rounded-full text-[13px] hover:bg-[#f2f3f5]"
                          >
                            {em}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className={cn("flex max-w-[70%] flex-col", mine ? "items-end" : "items-start")}>
                  <div
                    className={cn(
                      "rounded-2xl px-3.5 py-2 text-[13px] leading-[1.45]",
                      mine
                        ? "rounded-tr-[4px] bg-[#0b6ef6] text-white"
                        : "rounded-tl-[4px] bg-[#f2f3f5] text-[#0f172a] dark:bg-[#1f1f26] dark:text-[#f4f4f5]"
                    )}
                  >
                    {quoteLine && (
                      <div
                        className={cn(
                          "mb-1.5 rounded-[8px] border-l-2 px-2 py-1 text-[11px]",
                          mine
                            ? "border-white/70 bg-white/15 text-white/90"
                            : "border-[#0b6ef6] bg-white/70 text-[#52525b] dark:bg-[#141418] dark:text-[#a1a1aa]"
                        )}
                      >
                        {quoteLine}
                      </div>
                    )}
                    <p className="whitespace-pre-wrap break-words">{mainBody}</p>
                    <p
                      className={cn(
                        "mt-1 flex items-center justify-end gap-1 text-[10px]",
                        mine ? "text-white/70" : "text-[#8b8f98]"
                      )}
                    >
                      {m.isEncrypted && <HIcon icon={LockIcon} size={10} />}
                      <span>{timeAgo(m.createdAt)}</span>
                    </p>
                  </div>
                  {emojis.length > 0 && (
                    <div className="mt-0.5 flex gap-1">
                      {emojis.map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => toggleQuickEmoji(m.id, em)}
                          className="rounded-full border border-[#e5e7eb] bg-white px-1.5 py-0.5 text-[11px] dark:border-[#2a2a30] dark:bg-[#16161b]"
                        >
                          {em}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Hover actions on RIGHT of opposite bubbles */}
                {!mine && (
                  <div className="relative mt-1 hidden items-center gap-0.5 rounded-full border border-[#e5e7eb] bg-white px-1 py-0.5 group-hover:flex dark:border-[#2a2a30] dark:bg-[#16161b]">
                    <button
                      type="button"
                      title="React"
                      onClick={() => setReactOpenFor((v) => (v === m.id ? null : m.id))}
                      className="flex h-6 w-6 items-center justify-center rounded-full text-[#71717a] hover:bg-[#f2f3f5]"
                    >
                      <HIcon icon={SmileIcon} size={13} />
                    </button>
                    <button
                      type="button"
                      title="Reply"
                      onClick={() => setReplyTo({ authorName: m.sender.name, body: mainBody })}
                      className="flex h-6 w-6 items-center justify-center rounded-full text-[#71717a] hover:bg-[#f2f3f5]"
                    >
                      <HIcon icon={BubbleChatIcon} size={13} />
                    </button>
                    {reactOpenFor === m.id && (
                      <div className="absolute bottom-8 left-0 z-20 flex items-center gap-0.5 rounded-full border border-[#e5e7eb] bg-white px-1.5 py-1 dark:border-[#2a2a30] dark:bg-[#141418]">
                        {QUICK_EMOJIS.map((em) => (
                          <button
                            key={em}
                            type="button"
                            onClick={() => toggleQuickEmoji(m.id, em)}
                            className="flex h-6 w-6 items-center justify-center rounded-full text-[13px] hover:bg-[#f2f3f5]"
                          >
                            {em}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      <ChatComposer
        value={draft}
        onChange={setDraft}
        onSubmit={() => sendMsg.mutate()}
        placeholder={peer ? `Message ${peer.name}` : "Write a message..."}
        disabled={sendMsg.isPending}
        replyTo={replyTo}
        onCancelReply={() => setReplyTo(null)}
      />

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
