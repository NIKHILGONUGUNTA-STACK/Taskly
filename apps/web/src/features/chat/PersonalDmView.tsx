import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  BubbleChatIcon,
  CheckmarkCircle02Icon,
  Delete01Icon,
  LockIcon,
  Mail01Icon,
  Message01Icon,
  PencilEdit01Icon,
  SentIcon,
  SmileIcon,
  Tick02Icon,
  TickDouble02Icon,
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
  deliveredAt?: string | null;
  readAt: string | null;
  createdAt: string;
}

function formatMsgTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function getDateKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function formatDateDivider(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diffDays = Math.round((startOf(now) - startOf(d)) / 86400000);
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  return d.toLocaleDateString([], {
    day: "numeric",
    month: "short",
    ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
  });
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
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingBody, setEditingBody] = useState("");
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

    const onDmDelivered = (payload: {
      pairKey: string;
      recipientId: string;
      deliveredAt: string;
    }) => {
      if (payload.recipientId !== peerId) return;
      qc.setQueryData<{ peer: UserSummary; messages: DmMessageDTO[] }>(
        ["dm-messages", peerId],
        (prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            messages: prev.messages.map((m) =>
              m.senderId === user?.id && !m.deliveredAt
                ? { ...m, deliveredAt: payload.deliveredAt }
                : m
            ),
          };
        }
      );
    };

    const onDmRead = (payload: {
      pairKey: string;
      readerId: string;
      readAt: string;
    }) => {
      if (payload.readerId !== peerId) return;
      qc.setQueryData<{ peer: UserSummary; messages: DmMessageDTO[] }>(
        ["dm-messages", peerId],
        (prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            messages: prev.messages.map((m) =>
              m.senderId === user?.id && !m.readAt
                ? { ...m, deliveredAt: m.deliveredAt ?? payload.readAt, readAt: payload.readAt }
                : m
            ),
          };
        }
      );
    };

    const onDmMessageUpdated = (dto: DmMessageDTO) => {
      if (dto.senderId !== peerId && dto.recipientId !== peerId) return;
      qc.setQueryData<{ peer: UserSummary; messages: DmMessageDTO[] }>(
        ["dm-messages", peerId],
        (prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            messages: prev.messages.map((m) => (m.id === dto.id ? dto : m)),
          };
        }
      );
    };

    const onDmMessageDeleted = (payload: { id: string; pairKey: string }) => {
      qc.setQueryData<{ peer: UserSummary; messages: DmMessageDTO[] }>(
        ["dm-messages", peerId],
        (prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            messages: prev.messages.filter((m) => m.id !== payload.id),
          };
        }
      );
      qc.invalidateQueries({ queryKey: ["dm-threads"] });
    };

    sock.on("dm:message", onDmMessage);
    sock.on("dm:message:updated", onDmMessageUpdated);
    sock.on("dm:message:deleted", onDmMessageDeleted);
    sock.on("dm:delivered", onDmDelivered);
    sock.on("dm:read", onDmRead);
    return () => {
      sock.off("dm:message", onDmMessage);
      sock.off("dm:message:updated", onDmMessageUpdated);
      sock.off("dm:message:deleted", onDmMessageDeleted);
      sock.off("dm:delivered", onDmDelivered);
      sock.off("dm:read", onDmRead);
    };
  }, [peerId, qc, user?.id]);

  const sendMsg = useMutation({
    mutationFn: async () => {
      const text = draft.trim();
      const plain = replyTo
        ? `> ${replyTo.authorName}: ${replyTo.body.slice(0, 80)}\n${text}`
        : text;
      if (e2ee.status === "locked") {
        throw new Error("Unlock your encryption key to send messages.");
      }
      if (e2ee.status !== "ready" || !e2ee.localKey) {
        throw new Error("Initializing end-to-end encryption — try again in a second.");
      }
      if (!peerKey || !scopeId) {
        throw new Error(
          `Waiting for ${peer?.name || "this contact"} to sign in once to initialize their encryption key.`
        );
      }
      const aes = await e2ee.deriveAesForPeer(peerKey, scopeId);
      if (!aes) throw new Error("Could not derive encryption key.");
      const enc = await encryptMessage(aes, plain, scopeId);
      return api.post<DmMessageDTO>(`/dm/threads/${peerId}/messages`, {
        ...enc,
        senderKeyVersion: e2ee.localKey.keyVersion,
        recipientKeyVersion: peerKey.keyVersion,
      });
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

  const editDmMsg = useMutation({
    mutationFn: async ({ id, body }: { id: string; body: string }) => {
      const target = messages.find((m) => m.id === id);
      if (target?.isEncrypted && e2eeActive && peerKey && scopeId && e2ee.localKey) {
        const aes = await e2ee.deriveAesForPeer(peerKey, scopeId);
        if (aes) {
          const enc = await encryptMessage(aes, body, scopeId);
          return api.patch<DmMessageDTO>(`/dm/messages/${id}`, {
            ...enc,
            senderKeyVersion: e2ee.localKey.keyVersion,
            recipientKeyVersion: peerKey.keyVersion,
          });
        }
      }
      return api.patch<DmMessageDTO>(`/dm/messages/${id}`, { body });
    },
    onSuccess: (updated) => {
      setEditingMsgId(null);
      setEditingBody("");
      qc.setQueryData<{ peer: UserSummary; messages: DmMessageDTO[] }>(
        ["dm-messages", peerId],
        (prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            messages: prev.messages.map((m) => (m.id === updated.id ? updated : m)),
          };
        }
      );
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteDmMsg = useMutation({
    mutationFn: (id: string) => api.delete(`/dm/messages/${id}`),
    onSuccess: (_res, id) => {
      qc.setQueryData<{ peer: UserSummary; messages: DmMessageDTO[] }>(
        ["dm-messages", peerId],
        (prev) => {
          if (!prev) return prev;
          return { ...prev, messages: prev.messages.filter((m) => m.id !== id) };
        }
      );
      qc.invalidateQueries({ queryKey: ["dm-threads"] });
      toast.success("Message deleted");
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
                title={`End-to-end encrypted · Safety number: ${peerKey?.fingerprint}`}
                className="inline-flex h-6 items-center gap-1 rounded-full bg-emerald-50 px-2.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
              >
                <HIcon icon={LockIcon} size={11} />
                Encrypted
              </span>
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
                {e2ee.status === "ready" ? "Waiting for peer key" : "Encrypting..."}
              </span>
            )}
          </div>
        )}
      </div>

      <div className="bg-dm-wallpaper relative flex min-h-0 flex-1 flex-col">
        <div className="relative z-10 min-h-0 flex-1 overflow-y-auto px-5 pt-3 pb-[72px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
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
            messages.map((m, idx) => {
              const mine = m.senderId === user?.id;
              const prev = idx > 0 ? messages[idx - 1] : null;
              const showDateDivider = !prev || getDateKey(prev.createdAt) !== getDateKey(m.createdAt);
              const isFirstInGroup = !prev || prev.senderId !== m.senderId || showDateDivider;
              const emojis = localReactions[m.id] ?? [];
              const isRead = Boolean(m.readAt);
              const isDelivered =
                isRead || Boolean(m.deliveredAt) || Boolean(peerId && onlineUserIds.includes(peerId));
              const resolvedBody = m.isEncrypted
                ? decryptedMap[m.id] ??
                (e2ee.status === "locked"
                  ? "Unlock encryption to view this message"
                  : e2ee.status === "missing" || e2ee.status === "loading"
                    ? "Initializing encryption..."
                    : "Decrypting...")
                : m.body;
              const lines = resolvedBody.split("\n");
              const hasQuote = lines[0]?.startsWith("> ");
              const quoteLine = hasQuote ? lines[0].slice(2) : null;
              const mainBody = hasQuote ? lines.slice(1).join("\n") : resolvedBody;

              const isEditing = editingMsgId === m.id;
              const actionsVisible = reactOpenFor === m.id;

              return (
                <div key={m.id}>
                  {showDateDivider && (
                    <div className="my-3 flex justify-center">
                      <span className="rounded-full border border-[#e5e7eb]/80 bg-white/85 px-3 py-0.5 text-[11px] font-medium text-[#52525b] backdrop-blur-[2px] dark:border-[#2a2a33] dark:bg-[#1c1c23]/90 dark:text-[#a1a1aa]">
                        {formatDateDivider(m.createdAt)}
                      </span>
                    </div>
                  )}
                  <div
                    className={cn(
                      "flex",
                      mine ? "justify-end" : "justify-start",
                      isFirstInGroup && idx > 0 && !showDateDivider ? "mt-2.5" : "mt-1"
                    )}
                  >
                    <div
                      className={cn(
                        "group relative flex max-w-[72%] flex-col",
                        mine ? "items-end" : "items-start"
                      )}
                    >
                      {/* Floating hover actions — zero layout shift, no dead hover gap */}
                      {!isEditing && mine && (
                        <div
                          className={cn(
                            "absolute right-full top-1/2 z-10 flex -translate-y-1/2 items-center pr-1.5 transition-opacity duration-100",
                            "opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto focus-within:opacity-100 focus-within:pointer-events-auto"
                          )}
                        >
                          <div className="flex items-center gap-0.5 rounded-full border border-[#e5e7eb] bg-white px-1 py-0.5 dark:border-[#2a2a30] dark:bg-[#16161b]">
                            <button
                              type="button"
                              title="Edit message"
                              onClick={() => {
                                setEditingMsgId(m.id);
                                setEditingBody(resolvedBody);
                              }}
                              className="flex h-6 w-6 items-center justify-center rounded-full text-[#71717a] hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:hover:bg-[#232329]"
                            >
                              <HIcon icon={PencilEdit01Icon} size={13} />
                            </button>
                            <button
                              type="button"
                              title="Delete message"
                              onClick={() => {
                                if (confirm("Delete this message?")) deleteDmMsg.mutate(m.id);
                              }}
                              className="flex h-6 w-6 items-center justify-center rounded-full text-[#71717a] hover:bg-[#f2f3f5] hover:text-rose-600 dark:hover:bg-[#232329]"
                            >
                              <HIcon icon={Delete01Icon} size={13} />
                            </button>
                          </div>
                        </div>
                      )}

                      {!isEditing && !mine && (
                        <div
                          className={cn(
                            "absolute left-full top-1/2 z-10 flex -translate-y-1/2 items-center pl-1.5 transition-opacity duration-100",
                            actionsVisible
                              ? "opacity-100 pointer-events-auto"
                              : "opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto focus-within:opacity-100 focus-within:pointer-events-auto"
                          )}
                        >
                          <div className="relative flex items-center gap-0.5 rounded-full border border-[#e5e7eb] bg-white px-1 py-0.5 dark:border-[#2a2a30] dark:bg-[#16161b]">
                            <button
                              type="button"
                              title="React"
                              onClick={() => setReactOpenFor((v) => (v === m.id ? null : m.id))}
                              className="flex h-6 w-6 items-center justify-center rounded-full text-[#71717a] hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:hover:bg-[#232329]"
                            >
                              <HIcon icon={SmileIcon} size={13} />
                            </button>
                            <button
                              type="button"
                              title="Reply"
                              onClick={() => setReplyTo({ authorName: m.sender.name, body: mainBody })}
                              className="flex h-6 w-6 items-center justify-center rounded-full text-[#71717a] hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:hover:bg-[#232329]"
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
                                    className="flex h-6 w-6 items-center justify-center rounded-full text-[13px] hover:bg-[#f2f3f5] dark:hover:bg-[#232329]"
                                  >
                                    {em}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      {isEditing ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (!editingBody.trim()) return;
                            editDmMsg.mutate({ id: m.id, body: editingBody.trim() });
                          }}
                          className="flex w-full min-w-[240px] gap-1.5"
                        >
                          <input
                            autoFocus
                            value={editingBody}
                            onChange={(e) => setEditingBody(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Escape") {
                                setEditingMsgId(null);
                                setEditingBody("");
                              }
                            }}
                            className="h-8 flex-1 rounded-full border border-[#e2e5ea] bg-white px-3 text-[12.5px] outline-none focus:border-[#a1a1aa] dark:border-[#27272c] dark:bg-[#111114] dark:text-white"
                          />
                          <button
                            type="submit"
                            disabled={editDmMsg.isPending}
                            className="h-8 rounded-full bg-[#0b6ef6] px-3 text-[11.5px] font-medium text-white"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMsgId(null);
                              setEditingBody("");
                            }}
                            className="h-8 rounded-full border border-[#e5e7eb] bg-white px-2.5 text-[11.5px] text-[#52525b] dark:border-[#27272c] dark:bg-[#17171b]"
                          >
                            Cancel
                          </button>
                        </form>
                      ) : (
                        <div
                          className={cn(
                            "flow-root rounded-2xl px-3 py-1.5 text-[13px] leading-[1.4]",
                            mine
                              ? cn("bg-[#0b6ef6] text-white", isFirstInGroup && "rounded-tr-[4px]")
                              : cn(
                                "border border-[#e7e7ea]/90 bg-white text-[#0f172a] dark:border-[#2b2b34] dark:bg-[#1c1c23] dark:text-[#f4f4f5]",
                                isFirstInGroup && "rounded-tl-[4px]"
                              )
                          )}
                        >
                          {quoteLine && (
                            <div
                              className={cn(
                                "mb-1 rounded-[7px] border-l-2 px-2 py-0.5 text-[11px]",
                                mine
                                  ? "border-white/70 bg-white/15 text-white/90"
                                  : "border-[#0b6ef6] bg-[#f4f5f7] text-[#52525b] dark:bg-[#141418] dark:text-[#a1a1aa]"
                              )}
                            >
                              {quoteLine}
                            </div>
                          )}
                          <span className="whitespace-pre-wrap break-words">{mainBody}</span>
                          <span
                            className={cn(
                              "float-right ml-2 mt-[3px] inline-flex items-center gap-0.5 whitespace-nowrap text-[10px] leading-none",
                              mine ? "text-white/75" : "text-[#8b8f98]"
                            )}
                          >
                            {m.isEncrypted && <HIcon icon={LockIcon} size={9} />}
                            <span>{formatMsgTime(m.createdAt)}</span>
                            {mine && (
                              <HIcon
                                icon={isDelivered ? TickDouble02Icon : Tick02Icon}
                                size={12}
                                className={cn(
                                  "ml-0.5",
                                  isRead ? "text-[#7dd3fc]" : "text-white/75"
                                )}
                              />
                            )}
                          </span>
                        </div>
                      )}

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
                  </div>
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
          floating
          replyTo={replyTo}
          onCancelReply={() => setReplyTo(null)}
        />
      </div>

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
