import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useOutletContext, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  BubbleChatIcon,
  Cancel01Icon,
  Delete01Icon,
  GithubIcon,
  HashtagIcon,
  Link01Icon,
  LockIcon,
  Logout01Icon,
  Megaphone01Icon,
  MessageMultiple01Icon,
  MoreHorizontalCircle01Icon,
  Notification02Icon,
  NotificationOff01Icon,
  PencilEdit01Icon,
  PinIcon,
  PinOffIcon,
  Search01Icon,
  SentIcon,
  SmileIcon,
  TaskAdd01Icon,
  Tick02Icon,
  TickDouble02Icon,
  UserGroupIcon,
  UserRemove01Icon,
  VolumeHighIcon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import {
  TASK_PRIORITIES,
  type ChannelCategoryDTO,
  type ChannelDTO,
  type ChannelKind,
  type ChannelNotifyLevel,
  type E2EEPublicKeyDTO,
  type HistoryMode,
  type MessageDTO,
  type ProjectDTO,
  type TaskPriority,
  type WorkspaceMemberDTO,
} from "@taskly/shared";
import { api, getAccessToken } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useE2EE } from "@/hooks/useE2EE";
import { useChannelE2EE } from "@/hooks/useChannelE2EE";
import { decryptMessage, encryptMessage } from "@/lib/e2ee";
import { getSocket } from "@/lib/socket";
import { cn, timeAgo } from "@/lib/utils";
import type { OutletContextValue } from "@/components/layout/AppShell";
import { UserAvatar } from "@/components/shared";
import { ChatComposer } from "@/components/chat/ChatComposer";
import { E2EESetupDialog, type E2EEDialogMode } from "@/components/chat/E2EESetupDialog";
import { MessageText } from "@/components/chat/MessageText";
import { PersonalDmView } from "@/features/chat/PersonalDmView";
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
  DropdownMenuTrigger,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/primitives";

const QUICK_EMOJIS = ["👍", "❤️", "🔥", "✅", "👀"];

function formatMsgTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function formatDiscordStamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const datePart = d.toLocaleDateString([], {
    month: "numeric",
    day: "numeric",
    year: "2-digit",
  });
  const timePart = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return `${datePart}, ${timePart}`;
}

function shortAuthorName(author: { username?: string | null; name: string }): string {
  return author.username || author.name.trim().split(/\s+/)[0] || author.name;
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

function loadDraftMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem("taskly_chat_drafts");
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function saveDraftMap(map: Record<string, string>) {
  try {
    localStorage.setItem("taskly_chat_drafts", JSON.stringify(map));
  } catch {
    // ignore quota errors
  }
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

export function ChatPage() {
  const { activeWorkspace, user, onlineUserIds, can } = useAuth();
  const { openTask } = useOutletContext<OutletContextValue>();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const qc = useQueryClient();

  const wid = activeWorkspace?.workspaceId;
  const isPersonal = activeWorkspace?.type === "PERSONAL";
  const channelIdParam = params.get("channel") || "";
  const dmPeerParam = params.get("dm") || "";
  const tabParam = params.get("tab") || "";

  const [draft, setDraft] = useState("");
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [dmReplyTo, setDmReplyTo] = useState<{ authorName: string; body: string } | null>(null);
  const [forumTitleDraft, setForumTitleDraft] = useState("");
  const [threadParentId, setThreadParentId] = useState<string | null>(null);
  const [threadDraft, setThreadDraft] = useState("");
  const [replyingToId, setReplyingToId] = useState<string | null>(null);
  const [nestedReplyDraft, setNestedReplyDraft] = useState("");
  const [collapsedBranchIds, setCollapsedBranchIds] = useState<Record<string, boolean>>({});
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({});
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingBody, setEditingBody] = useState("");
  const [reactOpenFor, setReactOpenFor] = useState<string | null>(null);

  const [rightPanel, setRightPanel] = useState<"pins" | "members" | "links" | null>(null);
  const [unreadSince, setUnreadSince] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [channelSearchQ, setChannelSearchQ] = useState("");
  const [hasMoreHistory, setHasMoreHistory] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);

  const [editChOpen, setEditChOpen] = useState(false);
  const [editChName, setEditChName] = useState("");
  const [editChDesc, setEditChDesc] = useState("");
  const [editChKind, setEditChKind] = useState<ChannelKind>("TEXT");
  const [editChCategoryId, setEditChCategoryId] = useState("");
  const [addMemberUid, setAddMemberUid] = useState("");
  const [addHistoryMode, setAddHistoryMode] = useState<HistoryMode>("NONE");
  const [e2eeDialog, setE2EEDialog] = useState<E2EEDialogMode>(null);
  const [decryptedDmMap, setDecryptedDmMap] = useState<Record<string, string>>({});
  const e2ee = useE2EE();

  const [convertMsg, setConvertMsg] = useState<MessageDTO | null>(null);
  const [cvProjectId, setCvProjectId] = useState("");
  const [cvTitle, setCvTitle] = useState("");
  const [cvPriority, setCvPriority] = useState<TaskPriority>("MEDIUM");
  const [cvAssigneeId, setCvAssigneeId] = useState("");

  const listEndRef = useRef<HTMLDivElement | null>(null);
  const typingTimerRef = useRef<number | null>(null);
  const draftsRef = useRef<Record<string, string>>(loadDraftMap());
  const prevChannelRef = useRef<string>("");
  const prevLastMsgIdRef = useRef<string | null>(null);
  const loadingOlderRef = useRef<boolean>(false);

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

  const { data: projects = [] } = useQuery({
    queryKey: ["projects", wid],
    queryFn: () => api.get<ProjectDTO[]>(`/workspaces/${wid}/projects`),
    enabled: Boolean(wid),
  });

  const { data: members = [] } = useQuery({
    queryKey: ["members", wid],
    queryFn: () => api.get<WorkspaceMemberDTO[]>(`/workspaces/${wid}/members`),
    enabled: Boolean(wid && !isPersonal),
  });

  const activeChannel = useMemo(
    () =>
      channels.find((c) => c.id === channelIdParam) ??
      channels.find((c) => c.type !== "DM") ??
      channels[0] ??
      null,
    [channels, channelIdParam]
  );

  const activeChannelId = activeChannel?.id || "";

  const { data: channelMembers = [] } = useQuery({
    queryKey: ["channel-members", wid, activeChannelId],
    queryFn: () =>
      api.get<
        {
          id: string;
          channelId: string;
          userId: string;
          role?: string;
          historyVisibleFrom?: string | null;
          notifyLevel?: string;
          lastReadAt: string | null;
          user: WorkspaceMemberDTO["user"];
        }[]
      >(`/workspaces/${wid}/channels/${activeChannelId}/members`),
    enabled: Boolean(wid && activeChannelId && !isPersonal),
  });

  const dmPeer = useMemo(() => {
    if (activeChannel?.type !== "DM") return null;
    return channelMembers.find((cm) => cm.userId !== user?.id)?.user ?? null;
  }, [activeChannel?.type, channelMembers, user?.id]);

  const dmPeerLastReadAt = useMemo(() => {
    if (activeChannel?.type !== "DM") return null;
    return channelMembers.find((cm) => cm.userId !== user?.id)?.lastReadAt ?? null;
  }, [activeChannel?.type, channelMembers, user?.id]);

  const { data: dmPeerKey = null } = useQuery({
    queryKey: ["e2ee-peer", dmPeer?.id],
    queryFn: () => api.get<E2EEPublicKeyDTO | null>(`/e2ee/users/${dmPeer!.id}`),
    enabled: Boolean(activeChannel?.type === "DM" && dmPeer?.id),
  });
  const dmE2EEActive =
    activeChannel?.type === "DM" && e2ee.status === "ready" && Boolean(dmPeerKey);
  const channelE2EE = useChannelE2EE(
    activeChannelId,
    Boolean(activeChannel && activeChannel.type !== "DM"),
    e2ee
  );

  useEffect(() => {
    if (!channelIdParam && !dmPeerParam && tabParam !== "requests" && activeChannelId) {
      setParams({ channel: activeChannelId }, { replace: true });
    }
  }, [channelIdParam, dmPeerParam, tabParam, activeChannelId, setParams]);

  useEffect(() => {
    setThreadParentId(null);
    setReplyingToId(null);
    setNestedReplyDraft("");
    setCollapsedBranchIds({});
    setEditingMsgId(null);
    setReactOpenFor(null);
    setTypingUsers({});
    setSearchOpen(false);
    setChannelSearchQ("");
    setForumTitleDraft("");
    setDmReplyTo(null);
    setRightPanel(null);
    setUnreadSince(null);
    setHasMoreHistory(false);
    setNextCursor(null);
    setHighlightedMsgId(null);
    // Restore persisted draft for this channel
    setDraft(activeChannelId ? draftsRef.current[activeChannelId] ?? "" : "");
    prevLastMsgIdRef.current = null;
    if (wid && activeChannelId) {
      const chObj = channels.find((c) => c.id === activeChannelId);
      if (chObj && (chObj.unreadCount ?? 0) > 0 && chObj.lastReadAt) {
        setUnreadSince(chObj.lastReadAt);
      }
      api.post(`/workspaces/${wid}/channels/${activeChannelId}/read`, {}).then(() => {
        qc.invalidateQueries({ queryKey: ["channels", wid] });
      }).catch(() => {});
    }
  }, [activeChannelId, wid, qc]);

  const { data: messages = [], isLoading: messagesLoading } = useQuery({
    queryKey: ["messages", wid, activeChannelId],
    queryFn: async () => {
      const apiBase = import.meta.env.VITE_API_URL || "/api/v1";
      const token = getAccessToken();
      const resp = await fetch(
        `${apiBase}/workspaces/${wid}/channels/${activeChannelId}/messages?limit=100`,
        {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          credentials: "include",
        }
      );
      if (!resp.ok) throw new Error(`Failed to load messages (${resp.status})`);
      setHasMoreHistory(resp.headers.get("X-Has-More") === "true");
      setNextCursor(resp.headers.get("X-Next-Cursor"));
      return (await resp.json()) as MessageDTO[];
    },
    enabled: Boolean(wid && activeChannelId),
  });

  const { data: pinnedMessages = [] } = useQuery({
    queryKey: ["channel-pins", wid, activeChannelId],
    queryFn: () =>
      api.get<MessageDTO[]>(`/workspaces/${wid}/channels/${activeChannelId}/pins`),
    enabled: Boolean(wid && activeChannelId && rightPanel === "pins"),
  });

  const { data: searchHits = [], isFetching: searchLoading } = useQuery({
    queryKey: ["channel-search", wid, activeChannelId, channelSearchQ.trim()],
    queryFn: () =>
      api.get<MessageDTO[]>(
        `/workspaces/${wid}/channels/${activeChannelId}/search?q=${encodeURIComponent(
          channelSearchQ.trim()
        )}`
      ),
    enabled: Boolean(
      wid && activeChannelId && searchOpen && channelSearchQ.trim().length > 0
    ),
  });

  const loadOlderMessages = async () => {
    if (!wid || !activeChannelId || !nextCursor || loadingOlder) return;
    loadingOlderRef.current = true;
    setLoadingOlder(true);
    try {
      const apiBase = import.meta.env.VITE_API_URL || "/api/v1";
      const token = getAccessToken();
      const resp = await fetch(
        `${apiBase}/workspaces/${wid}/channels/${activeChannelId}/messages?limit=100&before=${encodeURIComponent(
          nextCursor
        )}`,
        {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          credentials: "include",
        }
      );
      if (!resp.ok) throw new Error("Could not load earlier messages");
      const older = (await resp.json()) as MessageDTO[];
      setHasMoreHistory(resp.headers.get("X-Has-More") === "true");
      setNextCursor(resp.headers.get("X-Next-Cursor"));
      qc.setQueryData<MessageDTO[]>(["messages", wid, activeChannelId], (prev = []) => {
        const seen = new Set(prev.map((m) => m.id));
        return [...older.filter((m) => !seen.has(m.id)), ...prev];
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load earlier messages");
    } finally {
      setLoadingOlder(false);
      window.setTimeout(() => {
        loadingOlderRef.current = false;
      }, 150);
    }
  };

  // Build full recursive parent -> children map for Reddit-style nested threads
  const topMessages = useMemo(() => messages.filter((m) => !m.parentId), [messages]);
  const sharedLinks = useMemo(() => {
    const urlRe = /https?:\/\/[^\s<>()]+/gi;
    const seen = new Set<string>();
    const out: { url: string; host: string; author: MessageDTO["author"]; createdAt: string; msgId: string }[] = [];
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m.isEncrypted) continue;
      const matches = m.body.match(urlRe);
      if (!matches) continue;
      for (const raw of matches) {
        const clean = raw.replace(/[.,;!?]+$/, "");
        if (seen.has(clean)) continue;
        seen.add(clean);
        let host = clean;
        try {
          host = new URL(clean).hostname.replace(/^www\./, "");
        } catch {
          // keep raw
        }
        out.push({ url: clean, host, author: m.author, createdAt: m.createdAt, msgId: m.id });
      }
    }
    return out;
  }, [messages]);
  const firstUnreadMsgId = useMemo(() => {
    if (!unreadSince) return null;
    const cutoff = new Date(unreadSince).getTime();
    const hit = topMessages.find(
      (m) => m.author.id !== user?.id && !m.isSystem && new Date(m.createdAt).getTime() > cutoff
    );
    return hit?.id ?? null;
  }, [unreadSince, topMessages, user?.id]);
  const childrenByParent = useMemo(() => {
    const map = new Map<string, MessageDTO[]>();
    for (const m of messages) {
      if (!m.parentId) continue;
      const list = map.get(m.parentId) ?? [];
      list.push(m);
      map.set(m.parentId, list);
    }
    return map;
  }, [messages]);

  const countDescendants = (id: string): number => {
    const direct = childrenByParent.get(id) ?? [];
    let total = direct.length;
    for (const child of direct) {
      total += countDescendants(child.id);
    }
    return total;
  };

  const threadParent = useMemo(
    () => messages.find((m) => m.id === threadParentId) ?? null,
    [messages, threadParentId]
  );
  const threadReplies = useMemo(
    () => (threadParentId ? childrenByParent.get(threadParentId) ?? [] : []),
    [childrenByParent, threadParentId]
  );
  const threadTotalCount = threadParentId ? countDescendants(threadParentId) : 0;

  const getThreadSummary = (id: string): { count: number; authors: MessageDTO["author"][]; lastAt: string | null } => {
    const authorsMap = new Map<string, MessageDTO["author"]>();
    let count = 0;
    let lastAt: string | null = null;
    const walk = (parentId: string) => {
      for (const child of childrenByParent.get(parentId) ?? []) {
        count += 1;
        if (!authorsMap.has(child.author.id)) authorsMap.set(child.author.id, child.author);
        if (!lastAt || child.createdAt > lastAt) lastAt = child.createdAt;
        walk(child.id);
      }
    };
    walk(id);
    return { count, authors: Array.from(authorsMap.values()).slice(0, 3), lastAt };
  };

  const jumpToMessage = (target: MessageDTO) => {
    const rootId = target.parentId ?? target.id;
    if (target.parentId && activeChannel?.type !== "DM") {
      setThreadParentId(target.parentId);
    }
    setRightPanel(null);
    setSearchOpen(false);
    window.setTimeout(() => {
      const el = document.querySelector(`[data-msg-id="${rootId}"]`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        setHighlightedMsgId(rootId);
        window.setTimeout(() => {
          setHighlightedMsgId((cur) => (cur === rootId ? null : cur));
        }, 1800);
      }
    }, 60);
  };

  useEffect(() => {
    const lastId = topMessages[topMessages.length - 1]?.id ?? null;
    if (loadingOlderRef.current) {
      prevLastMsgIdRef.current = lastId;
      return;
    }
    const switchedChannel = prevChannelRef.current !== activeChannelId;
    const appendedNewBottom = Boolean(lastId && lastId !== prevLastMsgIdRef.current);
    if (switchedChannel || appendedNewBottom) {
      listEndRef.current?.scrollIntoView({ behavior: switchedChannel ? "auto" : "smooth" });
    }
    prevChannelRef.current = activeChannelId;
    prevLastMsgIdRef.current = lastId;
  }, [activeChannelId, topMessages]);

  useEffect(() => {
    let active = true;
    if (!activeChannelId || e2ee.status !== "ready") {
      setDecryptedDmMap({});
      return;
    }
    const encRows = messages.filter((m) => m.isEncrypted && m.encryptionIv);
    if (encRows.length === 0) return;

    (async () => {
      const updates: Record<string, string> = {};
      if (activeChannel?.type === "DM") {
        if (!dmPeerKey) return;
        const aes = await e2ee.deriveAesForPeer(dmPeerKey, activeChannelId);
        if (!aes || !active) return;
        await Promise.all(
          encRows.map(async (m) => {
            try {
              updates[m.id] = await decryptMessage(aes, m.body, m.encryptionIv!, activeChannelId);
            } catch {
              updates[m.id] = "Encrypted message (could not decrypt with current key)";
            }
          })
        );
      } else {
        await Promise.all(
          encRows.map(async (m) => {
            try {
              updates[m.id] = await channelE2EE.decrypt(m);
            } catch {
              updates[m.id] = "Encrypted message (awaiting channel key)";
            }
          })
        );
      }
      if (active) setDecryptedDmMap((prev) => ({ ...prev, ...updates }));
    })();

    return () => {
      active = false;
    };
  }, [
    messages,
    activeChannel?.type,
    activeChannelId,
    dmPeerKey,
    e2ee.status,
    e2ee.deriveAesForPeer,
    channelE2EE.epochKeysSize,
    channelE2EE.decrypt,
  ]);

  // Real-time Socket.IO room subscription & events
  useEffect(() => {
    const sock = getSocket();
    if (!sock || !activeChannelId || !wid) return;

    sock.emit("chat:join", activeChannelId);

    const onMsg = (dto: MessageDTO) => {
      if (dto.channelId !== activeChannelId) return;
      qc.setQueryData<MessageDTO[]>(["messages", wid, activeChannelId], (prev = []) => {
        if (prev.some((m) => m.id === dto.id)) return prev;
        const next = [...prev, dto];
        if (dto.parentId) {
          return next.map((m) =>
            m.id === dto.parentId ? { ...m, replyCount: m.replyCount + 1 } : m
          );
        }
        return next;
      });
      qc.invalidateQueries({ queryKey: ["channels", wid] });
    };

    const onMsgUpdated = (dto: MessageDTO) => {
      if (dto.channelId !== activeChannelId) return;
      qc.setQueryData<MessageDTO[]>(["messages", wid, activeChannelId], (prev = []) =>
        prev.map((m) => (m.id === dto.id ? dto : m))
      );
    };

    const onMsgDeleted = (payload: { id: string; channelId: string }) => {
      if (payload.channelId !== activeChannelId) return;
      qc.setQueryData<MessageDTO[]>(["messages", wid, activeChannelId], (prev = []) =>
        prev.filter((m) => m.id !== payload.id)
      );
      if (threadParentId === payload.id) setThreadParentId(null);
      qc.invalidateQueries({ queryKey: ["channels", wid] });
    };

    const onReaction = (payload: { messageId: string; reactions: Record<string, string[]> }) => {
      qc.setQueryData<MessageDTO[]>(["messages", wid, activeChannelId], (prev = []) =>
        prev.map((m) =>
          m.id === payload.messageId ? { ...m, reactions: payload.reactions } : m
        )
      );
    };

    const onTyping = (payload: {
      channelId: string;
      userId: string;
      userName: string;
      isTyping: boolean;
    }) => {
      if (payload.channelId !== activeChannelId || payload.userId === user?.id) return;
      setTypingUsers((prev) => {
        const next = { ...prev };
        if (payload.isTyping) next[payload.userId] = payload.userName;
        else delete next[payload.userId];
        return next;
      });
    };

    const onChatRead = (payload: {
      channelId: string;
      userId: string;
      lastReadAt: string;
    }) => {
      if (payload.channelId !== activeChannelId || payload.userId === user?.id) return;
      qc.invalidateQueries({ queryKey: ["channel-members", wid, activeChannelId] });
    };

    sock.on("chat:message", onMsg);
    sock.on("chat:message:updated", onMsgUpdated);
    sock.on("chat:message:deleted", onMsgDeleted);
    sock.on("chat:reaction", onReaction);
    sock.on("chat:typing", onTyping);
    sock.on("chat:read", onChatRead);

    return () => {
      sock.emit("chat:leave", activeChannelId);
      sock.off("chat:message", onMsg);
      sock.off("chat:message:updated", onMsgUpdated);
      sock.off("chat:message:deleted", onMsgDeleted);
      sock.off("chat:reaction", onReaction);
      sock.off("chat:typing", onTyping);
      sock.off("chat:read", onChatRead);
    };
  }, [activeChannelId, wid, qc, user?.id, threadParentId]);

  const emitTyping = (isTyping: boolean) => {
    const sock = getSocket();
    if (!sock || !activeChannelId) return;
    sock.emit("chat:typing", { channelId: activeChannelId, isTyping });
  };

  const handleDraftChange = (val: string) => {
    setDraft(val);
    if (activeChannelId) {
      if (val) draftsRef.current[activeChannelId] = val;
      else delete draftsRef.current[activeChannelId];
      saveDraftMap(draftsRef.current);
    }
    emitTyping(val.trim().length > 0);
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    typingTimerRef.current = window.setTimeout(() => emitTyping(false), 1800);
  };

  const sendMutation = useMutation({
    mutationFn: async ({
      body,
      parentId,
      forumTitle,
    }: {
      body: string;
      parentId?: string;
      forumTitle?: string;
    }) => {
      if (!activeChannelId) throw new Error("No active channel");
      if (e2ee.status === "locked") {
        throw new Error("Unlock your encryption key to send messages.");
      }
      if (e2ee.status !== "ready" || !e2ee.localKey) {
        throw new Error("Initializing end-to-end encryption — try again in a second.");
      }

      if (activeChannel?.type === "DM") {
        if (!dmPeerKey) {
          throw new Error(
            `Waiting for ${dmPeer?.name || "this teammate"} to sign in once to initialize their encryption key.`
          );
        }
        const aes = await e2ee.deriveAesForPeer(dmPeerKey, activeChannelId);
        if (!aes) throw new Error("Could not derive encryption key.");
        const enc = await encryptMessage(aes, body, activeChannelId);
        return api.post<MessageDTO>(
          `/workspaces/${wid}/channels/${activeChannelId}/messages`,
          {
            ...enc,
            parentId: parentId ?? null,
            senderKeyVersion: e2ee.localKey.keyVersion,
            recipientKeyVersion: dmPeerKey.keyVersion,
          }
        );
      }

      // Always-on default E2EE for every group/project/public/private channel
      const enc = await channelE2EE.encrypt(body);
      return api.post<MessageDTO>(`/workspaces/${wid}/channels/${activeChannelId}/messages`, {
        ...enc,
        parentId: parentId ?? null,
        forumTitle: forumTitle?.trim() || null,
      });
    },
    onSuccess: (created, vars) => {
      qc.setQueryData<MessageDTO[]>(["messages", wid, activeChannelId], (prev = []) => {
        if (prev.some((m) => m.id === created.id)) return prev;
        const next = [...prev, created];
        if (vars.parentId) {
          return next.map((m) =>
            m.id === vars.parentId ? { ...m, replyCount: m.replyCount + 1 } : m
          );
        }
        return next;
      });
      if (vars.parentId) {
        if (vars.parentId === threadParentId) setThreadDraft("");
        else {
          setReplyingToId(null);
          setNestedReplyDraft("");
        }
      } else {
        setDraft("");
        if (activeChannelId) {
          delete draftsRef.current[activeChannelId];
          saveDraftMap(draftsRef.current);
        }
        setDmReplyTo(null);
        setForumTitleDraft("");
        emitTyping(false);
      }
      qc.invalidateQueries({ queryKey: ["channels", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const pinMutation = useMutation({
    mutationFn: (id: string) =>
      api.post<MessageDTO>(`/workspaces/${wid}/messages/${id}/pin`),
    onSuccess: (updated) => {
      qc.setQueryData<MessageDTO[]>(["messages", wid, activeChannelId], (prev = []) =>
        prev.map((m) => (m.id === updated.id ? updated : m))
      );
      qc.invalidateQueries({ queryKey: ["channel-pins", wid, activeChannelId] });
      qc.invalidateQueries({ queryKey: ["channels", wid] });
      toast.success(updated.isPinned ? "Message pinned" : "Message unpinned");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const notifyPrefMutation = useMutation({
    mutationFn: (notifyLevel: ChannelNotifyLevel) =>
      api.patch<{ ok: boolean; notifyLevel: ChannelNotifyLevel }>(
        `/workspaces/${wid}/channels/${activeChannelId}/preferences`,
        { notifyLevel }
      ),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["channels", wid] });
      toast.success(
        res.notifyLevel === "MUTED"
          ? "Channel muted"
          : res.notifyLevel === "MENTIONS"
          ? "Notifications: mentions only"
          : "Notifications: all messages"
      );
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const editMsgMutation = useMutation({
    mutationFn: async ({ id, body }: { id: string; body: string }) => {
      const target = messages.find((m) => m.id === id);
      if (e2ee.status === "locked") {
        throw new Error("Unlock your encryption key to edit messages.");
      }
      if (activeChannel?.type === "DM") {
        if (!dmE2EEActive || !dmPeerKey || !activeChannelId || !e2ee.localKey) {
          throw new Error("Encryption is not ready for this conversation.");
        }
        const aes = await e2ee.deriveAesForPeer(dmPeerKey, activeChannelId);
        if (!aes) throw new Error("Could not derive encryption key.");
        const enc = await encryptMessage(aes, body, activeChannelId);
        return api.patch<MessageDTO>(`/workspaces/${wid}/messages/${id}`, {
          ...enc,
          senderKeyVersion: e2ee.localKey.keyVersion,
          recipientKeyVersion: dmPeerKey.keyVersion,
        });
      }
      if (target?.isEncrypted || channelE2EE.ready) {
        const enc = await channelE2EE.encrypt(body);
        return api.patch<MessageDTO>(`/workspaces/${wid}/messages/${id}`, enc);
      }
      return api.patch<MessageDTO>(`/workspaces/${wid}/messages/${id}`, { body });
    },
    onSuccess: (updated) => {
      qc.setQueryData<MessageDTO[]>(["messages", wid, activeChannelId], (prev = []) =>
        prev.map((m) => (m.id === updated.id ? updated : m))
      );
      setEditingMsgId(null);
      setEditingBody("");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteMsgMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/workspaces/${wid}/messages/${id}`),
    onSuccess: (_res, id) => {
      qc.setQueryData<MessageDTO[]>(["messages", wid, activeChannelId], (prev = []) =>
        prev.filter((m) => m.id !== id)
      );
      if (threadParentId === id) setThreadParentId(null);
      qc.invalidateQueries({ queryKey: ["channels", wid] });
      toast.success("Message deleted");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const reactMutation = useMutation({
    mutationFn: ({ id, emoji }: { id: string; emoji: string }) =>
      api.post<{ messageId: string; reactions: Record<string, string[]> }>(
        `/workspaces/${wid}/messages/${id}/react`,
        { emoji }
      ),
    onSuccess: (res) => {
      qc.setQueryData<MessageDTO[]>(["messages", wid, activeChannelId], (prev = []) =>
        prev.map((m) =>
          m.id === res.messageId ? { ...m, reactions: res.reactions } : m
        )
      );
      setReactOpenFor(null);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const convertTaskMutation = useMutation({
    mutationFn: () =>
      api.post(`/workspaces/${wid}/messages/${convertMsg!.id}/convert-task`, {
        projectId: cvProjectId,
        title: cvTitle.trim() || undefined,
        priority: cvPriority,
        assigneeId: cvAssigneeId || null,
      }),
    onSuccess: () => {
      toast.success("Task created from message");
      setConvertMsg(null);
      qc.invalidateQueries({ queryKey: ["messages", wid, activeChannelId] });
      qc.invalidateQueries({ queryKey: ["tasks", wid] });
      qc.invalidateQueries({ queryKey: ["projects", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const updateChannelMutation = useMutation({
    mutationFn: () =>
      api.patch<ChannelDTO>(`/workspaces/${wid}/channels/${activeChannelId}`, {
        name: editChName.trim(),
        description: editChDesc.trim() || null,
        categoryId:
          editChCategoryId && editChCategoryId !== "none" ? editChCategoryId : null,
        ...(can("projects:manage") ? { kind: editChKind } : {}),
      }),
    onSuccess: () => {
      toast.success("Channel updated");
      setEditChOpen(false);
      qc.invalidateQueries({ queryKey: ["channels", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteChannelMutation = useMutation({
    mutationFn: () => api.delete(`/workspaces/${wid}/channels/${activeChannelId}`),
    onSuccess: () => {
      toast.success("Channel deleted");
      qc.invalidateQueries({ queryKey: ["channels", wid] });
      setParams({}, { replace: true });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const addChannelMemberMutation = useMutation({
    mutationFn: ({
      userId,
      historyMode,
    }: {
      userId: string;
      historyMode: HistoryMode;
    }) =>
      api.post(`/workspaces/${wid}/channels/${activeChannelId}/members`, {
        userId,
        historyMode,
      }),
    onSuccess: () => {
      toast.success("Added member to channel");
      setAddMemberUid("");
      setAddHistoryMode("NONE");
      qc.invalidateQueries({ queryKey: ["channel-members", wid, activeChannelId] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const removeChannelMemberMutation = useMutation({
    mutationFn: (uid: string) =>
      api.delete(`/workspaces/${wid}/channels/${activeChannelId}/members/${uid}`),
    onSuccess: (_res, uid) => {
      if (uid === user?.id) {
        toast.success(`Left #${activeChannel?.name}`);
        setRightPanel(null);
        qc.invalidateQueries({ queryKey: ["channels", wid] });
        setParams({}, { replace: true });
      } else {
        toast.success("Removed member from channel");
        qc.invalidateQueries({ queryKey: ["channel-members", wid, activeChannelId] });
      }
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const openConvertModal = (m: MessageDTO) => {
    setConvertMsg(m);
    setCvProjectId(activeChannel?.projectId || projects[0]?.id || "");
    setCvTitle(m.isEncrypted ? decryptedDmMap[m.id]?.slice(0, 120) || "" : m.body.slice(0, 120));
    setCvPriority("MEDIUM");
    setCvAssigneeId(m.author.id);
  };

  if (dmPeerParam || tabParam === "requests") {
    return (
      <PersonalDmView
        peerId={dmPeerParam || null}
        onOpenDm={(pid) => setParams({ dm: pid })}
      />
    );
  }

  if (!activeChannel) {
    return (
      <div className="flex h-full flex-col items-center justify-center px-6 text-center">
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-[10px] border border-[#e5e7eb] bg-[#fafafa] text-[#71717a] dark:border-[#27272c] dark:bg-[#17171b]">
          <HIcon icon={HashtagIcon} size={18} />
        </div>
        <p className="text-[14px] font-semibold text-[#0f172a] dark:text-white">
          No channels yet
        </p>
        <p className="mt-1 max-w-sm text-[12.5px] text-[#8b8f98]">
          Click Add Channel in the sidebar or create a new Work Space to start messaging.
        </p>
      </div>
    );
  }

  const linkedSpace = activeChannel.projectId
    ? projects.find((p) => p.id === activeChannel.projectId) ?? null
    : null;
  const typingNames = Object.values(typingUsers);
  const canDeleteAnyMsg = can("tasks:delete_any");

  const renderMessageRow = (m: MessageDTO, inThread = false, isFirstInGroup = true) => {
    const isAuthor = m.author.id === user?.id;
    const isEditing = editingMsgId === m.id;
    const displayBody = m.isEncrypted
      ? decryptedDmMap[m.id] ??
        (e2ee.status === "locked"
          ? "Unlock encryption to view this message"
          : e2ee.status === "missing" || e2ee.status === "loading"
          ? "Initializing encryption..."
          : "Decrypting...")
      : m.body;
    const reactionEntries = Object.entries(m.reactions || {}).filter(
      ([, ids]) => Array.isArray(ids) && ids.length > 0
    );

    if (m.isSystem) {
      const isGithub = /github|pull request|\bpr\b|issue #|commit|pushed|merged/i.test(m.body);
      if (isGithub) {
        return (
          <div
            key={m.id}
            data-msg-id={m.id}
            className="group relative -mx-5 flex items-start gap-2.5 px-5 py-1.5 transition-colors hover:bg-[#f4f4f5] dark:hover:bg-[#1e1e24]"
          >
            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#111113] text-white dark:bg-white dark:text-[#0a0a0a]">
              <HIcon icon={GithubIcon} size={14} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="text-[13px] font-semibold text-[#0f172a] dark:text-white">
                  GitHub
                </span>
                <span className="rounded bg-[#e7e8ec] px-1.5 py-0.5 text-[9.5px] font-medium text-[#52525b] dark:bg-[#232329] dark:text-[#a1a1aa]">
                  App
                </span>
                <span className="text-[10.5px] text-[#8b8f98]">
                  {formatDiscordStamp(m.createdAt)}
                </span>
              </div>
              <p className="mt-0.5 text-[13px] leading-[1.45] text-[#374151] dark:text-[#d4d4d8]">
                {m.body}
              </p>
            </div>
          </div>
        );
      }
      return (
        <div key={m.id} data-msg-id={m.id} className="flex justify-center py-1">
          <span className="rounded-full border border-[#eceef1] bg-[#f9f9f8] px-3 py-1 text-[11px] text-[#71717a] dark:border-[#232327] dark:bg-[#16161b] dark:text-[#a1a1aa]">
            {m.body}
          </span>
        </div>
      );
    }

    if (inThread) {
      return (
        <div
          key={m.id}
          className="group relative flex items-start gap-2.5 rounded-[10px] px-2.5 py-2 transition-colors hover:bg-[#f2f3f5]/70 dark:hover:bg-[#16161b]"
        >
          <UserAvatar user={m.author} size="sm" className="mt-0.5" />
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-2">
              <span className="text-[12.5px] font-semibold text-[#0f172a] dark:text-white">
                {m.author.name}
              </span>
              <span className="text-[10.5px] text-[#9ca3af]">{timeAgo(m.createdAt)}</span>
            </div>

            {isEditing ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!editingBody.trim()) return;
                  editMsgMutation.mutate({ id: m.id, body: editingBody.trim() });
                }}
                className="mt-1.5 flex gap-1.5"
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
                  className="h-8 flex-1 rounded-[8px] border border-[#e2e5ea] bg-white px-2.5 text-[12.5px] outline-none focus:border-[#a1a1aa] focus:ring-1 focus:ring-[#a1a1aa]/30 dark:border-[#27272c] dark:bg-[#111114] dark:text-white"
                />
                <button
                  type="submit"
                  className="h-8 rounded-[8px] bg-[#111113] px-3 text-[11.5px] font-medium text-white dark:bg-white dark:text-[#0a0a0a]"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingMsgId(null);
                    setEditingBody("");
                  }}
                  className="h-8 rounded-[8px] border border-[#e5e7eb] px-2.5 text-[11.5px] text-[#52525b] dark:border-[#27272c]"
                >
                  Cancel
                </button>
              </form>
            ) : (
              <MessageText body={displayBody} className="mt-0.5 text-[13px] leading-[1.5] text-[#27272a] dark:text-[#e4e4e7]" />
            )}

            {m.linkedTask && (
              <button
                type="button"
                onClick={() => openTask(m.linkedTask!.id)}
                className="mt-1.5 inline-flex items-center gap-1.5 rounded-[7px] border border-[#e5e7eb] bg-white px-2 py-1 text-[11.5px] text-[#374151] transition hover:bg-[#f2f3f5] dark:border-[#2a2a30] dark:bg-[#111114] dark:text-[#d4d4d8]"
              >
                <span className="font-mono text-[10.5px] font-semibold text-[#0b6ef6]">
                  {m.linkedTask.code}
                </span>
                <span className="max-w-[260px] truncate">{m.linkedTask.title}</span>
              </button>
            )}

            {reactionEntries.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {reactionEntries.map(([emoji, ids]) => {
                  const mine = user ? ids.includes(user.id) : false;
                  return (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => reactMutation.mutate({ id: m.id, emoji })}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] transition",
                        mine
                          ? "border-[#111113] bg-[#f1f2f4] font-medium text-[#0f172a] dark:border-white dark:bg-[#232329] dark:text-white"
                          : "border-[#e5e7eb] bg-white text-[#52525b] hover:bg-[#f5f6f8] dark:border-[#27272c] dark:bg-[#141418] dark:text-[#a1a1aa]"
                      )}
                    >
                      <span>{emoji}</span>
                      <span className="tabular-nums">{ids.length}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {can("chat:send") && m.id !== threadParentId && (
              <button
                type="button"
                onClick={() => {
                  setReplyingToId((prev) => (prev === m.id ? null : m.id));
                  setNestedReplyDraft("");
                }}
                className="mt-1 inline-flex items-center gap-1 rounded-[6px] px-1.5 py-0.5 text-[11px] font-medium text-[#71717a] transition hover:bg-[#eceef1] hover:text-[#0f172a] dark:hover:bg-[#232329] dark:hover:text-white"
              >
                <HIcon icon={BubbleChatIcon} size={11} />
                Reply
              </button>
            )}
          </div>

          {!isEditing && (
            <div className="absolute -top-2.5 right-2 hidden items-center gap-0.5 rounded-full border border-[#e5e7eb] bg-white px-1 py-0.5 group-hover:flex dark:border-[#2a2a30] dark:bg-[#111114]">
              {can("chat:send") && (
                <div className="relative">
                  <button
                    type="button"
                    title="Add reaction"
                    onClick={() => setReactOpenFor((v) => (v === m.id ? null : m.id))}
                    className="flex h-6 w-6 items-center justify-center rounded-full text-[#71717a] hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:hover:bg-[#232329]"
                  >
                    <HIcon icon={SmileIcon} size={13} />
                  </button>
                  {reactOpenFor === m.id && (
                    <div className="absolute right-0 top-7 z-20 flex items-center gap-0.5 rounded-full border border-[#e5e7eb] bg-white px-1.5 py-1 dark:border-[#2a2a30] dark:bg-[#141418]">
                      {QUICK_EMOJIS.map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => reactMutation.mutate({ id: m.id, emoji: em })}
                          className="flex h-6 w-6 items-center justify-center rounded-full text-[13px] hover:bg-[#f2f3f5] dark:hover:bg-[#232329]"
                        >
                          {em}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {!m.linkedTask && can("tasks:create") && (
                <button
                  type="button"
                  title="Convert to task"
                  onClick={() => openConvertModal(m)}
                  className="flex h-6 w-6 items-center justify-center rounded-full text-[#71717a] hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:hover:bg-[#232329]"
                >
                  <HIcon icon={TaskAdd01Icon} size={13} />
                </button>
              )}
              {isAuthor && can("chat:send") && (
                <button
                  type="button"
                  title="Edit message"
                  onClick={() => {
                    setEditingMsgId(m.id);
                    setEditingBody(displayBody);
                  }}
                  className="flex h-6 w-6 items-center justify-center rounded-full text-[#71717a] hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:hover:bg-[#232329]"
                >
                  <HIcon icon={PencilEdit01Icon} size={13} />
                </button>
              )}
              {(isAuthor || canDeleteAnyMsg) && (
                <button
                  type="button"
                  title="Delete message"
                  onClick={() => {
                    if (confirm("Delete this message?")) deleteMsgMutation.mutate(m.id);
                  }}
                  className="flex h-6 w-6 items-center justify-center rounded-full text-[#71717a] hover:bg-[#f2f3f5] hover:text-rose-600 dark:hover:bg-[#232329]"
                >
                  <HIcon icon={Delete01Icon} size={13} />
                </button>
              )}
            </div>
          )}
        </div>
      );
    }

    const isDmChannel = activeChannel.type === "DM";
    const isForumChannel = activeChannel.kind === "FORUM";
    const hoverActionsBar = !isEditing ? (
      <div
        className={cn(
          "absolute z-10 flex items-center transition-opacity duration-100",
          isDmChannel
            ? cn("top-1/2 -translate-y-1/2", isAuthor ? "right-full pr-1.5" : "left-full pl-1.5")
            : "right-4 -top-2.5",
          reactOpenFor === m.id
            ? "opacity-100 pointer-events-auto"
            : "opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto focus-within:opacity-100 focus-within:pointer-events-auto"
        )}
      >
        <div className="relative flex shrink-0 items-center gap-0.5 rounded-full border border-[#e5e7eb] bg-white px-1 py-0.5 dark:border-[#2a2a30] dark:bg-[#16161b]">
          {/* React & Reply only on opposite messages (keeps own bubbles clean, no self-reply!) */}
          {!isAuthor && can("chat:send") && (
            <div className="relative">
              <button
                type="button"
                title="Add reaction"
                onClick={() => setReactOpenFor((v) => (v === m.id ? null : m.id))}
                className="flex h-6 w-6 items-center justify-center rounded-full text-[#71717a] hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:hover:bg-[#232329]"
              >
                <HIcon icon={SmileIcon} size={13} />
              </button>
              {reactOpenFor === m.id && (
                <div className="absolute bottom-8 left-0 z-20 flex items-center gap-0.5 rounded-full border border-[#e5e7eb] bg-white px-1.5 py-1 dark:border-[#2a2a30] dark:bg-[#141418]">
                  {QUICK_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => reactMutation.mutate({ id: m.id, emoji: em })}
                      className="flex h-6 w-6 items-center justify-center rounded-full text-[13px] hover:bg-[#f2f3f5] dark:hover:bg-[#232329]"
                    >
                      {em}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          {!isAuthor && can("chat:send") && (
            <button
              type="button"
              title={isDmChannel ? "Reply" : "Reply in thread"}
              onClick={() => {
                if (isDmChannel) {
                  const lines = displayBody.split("\n");
                  const main = lines[0]?.startsWith("> ") ? lines.slice(1).join("\n") : displayBody;
                  setDmReplyTo({ authorName: m.author.name, body: main });
                } else {
                  setThreadParentId(m.id);
                }
              }}
              className="flex h-6 w-6 items-center justify-center rounded-full text-[#71717a] hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:hover:bg-[#232329]"
            >
              <HIcon icon={BubbleChatIcon} size={13} />
            </button>
          )}
          {!isDmChannel && !m.linkedTask && can("tasks:create") && (
            <button
              type="button"
              title="Convert to task"
              onClick={() => openConvertModal(m)}
              className="flex h-6 w-6 items-center justify-center rounded-full text-[#71717a] hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:hover:bg-[#232329]"
            >
              <HIcon icon={TaskAdd01Icon} size={13} />
            </button>
          )}
          {can("projects:manage") && (
            <button
              type="button"
              title={m.isPinned ? "Unpin message" : "Pin message"}
              onClick={() => pinMutation.mutate(m.id)}
              className={cn(
                "flex h-6 w-6 items-center justify-center rounded-full hover:bg-[#f2f3f5] dark:hover:bg-[#232329]",
                m.isPinned ? "text-[#0b6ef6]" : "text-[#71717a] hover:text-[#0f172a]"
              )}
            >
              <HIcon icon={m.isPinned ? PinOffIcon : PinIcon} size={13} />
            </button>
          )}
          {isAuthor && can("chat:send") && (
            <button
              type="button"
              title="Edit message"
              onClick={() => {
                setEditingMsgId(m.id);
                setEditingBody(displayBody);
              }}
              className="flex h-6 w-6 items-center justify-center rounded-full text-[#71717a] hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:hover:bg-[#232329]"
            >
              <HIcon icon={PencilEdit01Icon} size={13} />
            </button>
          )}
          {(isAuthor || canDeleteAnyMsg) && (
            <button
              type="button"
              title="Delete message"
              onClick={() => {
                if (confirm("Delete this message?")) deleteMsgMutation.mutate(m.id);
              }}
              className="flex h-6 w-6 items-center justify-center rounded-full text-[#71717a] hover:bg-[#f2f3f5] hover:text-rose-600 dark:hover:bg-[#232329]"
            >
              <HIcon icon={Delete01Icon} size={13} />
            </button>
          )}
        </div>
      </div>
    ) : null;

    const threadMeta = getThreadSummary(m.id);
    const totalReplies = threadMeta.count;
    const isHighlighted = highlightedMsgId === m.id;
    const isReadByPeer =
      isDmChannel &&
      isAuthor &&
      Boolean(dmPeerLastReadAt && new Date(dmPeerLastReadAt) >= new Date(m.createdAt));
    const isDeliveredToPeer =
      isDmChannel &&
      isAuthor &&
      (isReadByPeer || Boolean(dmPeer && onlineUserIds.includes(dmPeer.id)));

    // ---- Forum Topic row (Discord anatomy: avatar left, username + date/time top, title + msg below, highlight ONLY on hover) ----
    if (!isDmChannel && isForumChannel) {
      return (
        <div
          key={m.id}
          data-msg-id={m.id}
          onClick={() => {
            if (!isEditing) setThreadParentId(m.id);
          }}
          className={cn(
            "group relative -mx-5 flex cursor-pointer items-start justify-between gap-4 px-5 py-2 transition-colors",
            isHighlighted
              ? "bg-[#eef4ff]/70 dark:bg-[#17213a]/40"
              : "hover:bg-[#f4f4f5] dark:hover:bg-[#1e1e24]"
          )}
        >
          <div onClick={(e) => e.stopPropagation()}>{hoverActionsBar}</div>
          <div className="flex min-w-0 flex-1 items-start gap-2.5">
            <UserAvatar user={m.author} size="sm" className="mt-0.5 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-[13px] font-semibold text-[#0f172a] dark:text-white">
                  {shortAuthorName(m.author)}
                </span>
                <span className="text-[10.5px] text-[#8b8f98]">
                  {formatDiscordStamp(m.createdAt)}
                </span>
                {m.isPinned && (
                  <span className="inline-flex shrink-0 items-center gap-0.5 text-[10px] font-medium text-[#0b6ef6]">
                    <HIcon icon={PinIcon} size={9} /> Pinned
                  </span>
                )}
                {m.linkedTask && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openTask(m.linkedTask!.id);
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded bg-[#eef4ff] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#0b6ef6]"
                  >
                    {m.linkedTask.code}
                  </button>
                )}
              </div>
              {m.forumTitle && (
                <h3 className="mt-0.5 text-[13.5px] font-semibold text-[#0f172a] dark:text-white">
                  {m.forumTitle}
                </h3>
              )}
              <div className="mt-0.5 text-[13px] leading-[1.45] text-[#1f2937] dark:text-[#e4e4e7]">
                <MessageText body={displayBody} className="inline" />
                {m.editedAt && (
                  <span className="ml-1.5 text-[10.5px] text-[#9ca3af]">(edited)</span>
                )}
              </div>
            </div>
          </div>

          {totalReplies > 0 && (
            <div className="mt-1 flex shrink-0 items-center gap-1.5">
              {threadMeta.authors.length > 0 && (
                <span className="hidden -space-x-1.5 sm:flex">
                  {threadMeta.authors.map((a) => (
                    <UserAvatar
                      key={a.id}
                      user={a}
                      size="xs"
                      className="h-4 w-4 ring-1 ring-white dark:ring-[#111114]"
                    />
                  ))}
                </span>
              )}
              <span className="inline-flex items-center gap-1 text-[11px] font-medium tabular-nums text-[#0b6ef6]">
                <HIcon icon={BubbleChatIcon} size={11} />
                {totalReplies}
              </span>
            </div>
          )}
        </div>
      );
    }

    // ---- Discord-style channel row (avatar left, username + date/time top, msg below, highlight ONLY on hover) ----
    if (!isDmChannel) {
      return (
        <div
          key={m.id}
          data-msg-id={m.id}
          className={cn(
            "group relative -mx-5 flex items-start gap-2.5 px-5 transition-colors",
            isHighlighted
              ? "bg-[#eef4ff]/70 dark:bg-[#17213a]/40"
              : "hover:bg-[#f4f4f5] dark:hover:bg-[#1e1e24]",
            isFirstInGroup ? "mt-2 py-1 first:mt-0" : "py-0.5"
          )}
        >
          {hoverActionsBar}
          {isFirstInGroup ? (
            <UserAvatar user={m.author} size="sm" className="mt-0.5 shrink-0" />
          ) : (
            <span className="w-7 shrink-0 pt-0.5 text-right text-[9.5px] text-transparent transition-colors group-hover:text-[#9ca3af]">
              {formatMsgTime(m.createdAt)}
            </span>
          )}
          <div className="min-w-0 flex-1">
            {isFirstInGroup && (
              <div className="flex items-baseline gap-2">
                <span className="text-[13px] font-semibold text-[#0f172a] dark:text-white">
                  {shortAuthorName(m.author)}
                </span>
                <span className="text-[10.5px] text-[#8b8f98]">
                  {formatDiscordStamp(m.createdAt)}
                </span>
                {m.isPinned && (
                  <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-[#0b6ef6]">
                    <HIcon icon={PinIcon} size={9} /> Pinned
                  </span>
                )}
              </div>
            )}
            {isEditing ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!editingBody.trim()) return;
                  editMsgMutation.mutate({ id: m.id, body: editingBody.trim() });
                }}
                className="mt-1 flex max-w-xl gap-1.5"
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
                  className="h-8 flex-1 rounded-[8px] border border-[#e2e5ea] bg-white px-2.5 text-[12.5px] outline-none focus:border-[#a1a1aa] dark:border-[#27272c] dark:bg-[#111114] dark:text-white"
                />
                <button
                  type="submit"
                  className="h-8 rounded-[8px] bg-[#0b6ef6] px-3 text-[11.5px] font-medium text-white"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingMsgId(null);
                    setEditingBody("");
                  }}
                  className="h-8 rounded-[8px] border border-[#e5e7eb] px-2.5 text-[11.5px] text-[#52525b]"
                >
                  Cancel
                </button>
              </form>
            ) : (
              <div className="text-[13px] leading-[1.48] text-[#1f2937] dark:text-[#e4e4e7]">
                <MessageText body={displayBody} className="inline" />
                {m.editedAt && (
                  <span className="ml-1.5 text-[10.5px] text-[#9ca3af]">(edited)</span>
                )}
              </div>
            )}
            {m.linkedTask && (
              <button
                type="button"
                onClick={() => openTask(m.linkedTask!.id)}
                className="mt-1 inline-flex items-center gap-1.5 rounded-[7px] border border-[#e5e7eb] bg-white px-2 py-0.5 text-[11.5px] text-[#374151] hover:bg-[#f2f3f5] dark:border-[#2a2a30] dark:bg-[#111114] dark:text-[#d4d4d8]"
              >
                <span className="font-mono text-[10.5px] font-semibold text-[#0b6ef6]">
                  {m.linkedTask.code}
                </span>
                <span className="max-w-[260px] truncate">{m.linkedTask.title}</span>
              </button>
            )}
            {reactionEntries.length > 0 && (
              <div className="mt-1 flex flex-wrap gap-1">
                {reactionEntries.map(([emoji, ids]) => {
                  const mine = user ? ids.includes(user.id) : false;
                  return (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => reactMutation.mutate({ id: m.id, emoji })}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] transition",
                        mine
                          ? "border-[#111113] bg-[#f1f2f4] font-medium text-[#0f172a] dark:border-white dark:bg-[#232329] dark:text-white"
                          : "border-[#e5e7eb] bg-white text-[#52525b] hover:bg-[#f5f6f8] dark:border-[#27272c] dark:bg-[#141418] dark:text-[#a1a1aa]"
                      )}
                    >
                      <span>{emoji}</span>
                      <span className="tabular-nums">{ids.length}</span>
                    </button>
                  );
                })}
              </div>
            )}
            {totalReplies > 0 && (
              <button
                type="button"
                onClick={() => setThreadParentId(m.id)}
                className="mt-1 inline-flex items-center gap-1.5 rounded-[7px] px-1.5 py-0.5 text-[11.5px] font-medium text-[#0b6ef6] transition hover:bg-[#eef4ff] dark:hover:bg-[#17213a]"
              >
                {threadMeta.authors.length > 0 && (
                  <span className="flex -space-x-1">
                    {threadMeta.authors.map((a) => (
                      <UserAvatar key={a.id} user={a} size="xs" className="h-4 w-4 ring-1 ring-white dark:ring-[#111114]" />
                    ))}
                  </span>
                )}
                <span>
                  {totalReplies} {totalReplies === 1 ? "reply" : "replies"}
                </span>
                {threadMeta.lastAt && (
                  <span className="text-[10.5px] font-normal text-[#8b8f98]">
                    · Last reply {timeAgo(threadMeta.lastAt)}
                  </span>
                )}
              </button>
            )}
          </div>
        </div>
      );
    }

    // ---- WhatsApp-style bubbles (1:1 workspace DM channels) ----
    return (
      <div
        key={m.id}
        data-msg-id={m.id}
        className={cn(
          "flex items-start gap-2 rounded-[10px] transition-colors",
          isAuthor ? "justify-end" : "justify-start",
          isHighlighted && "bg-[#eef4ff]/60 p-1 dark:bg-[#17213a]/40",
          isFirstInGroup ? "mt-2.5 first:mt-0" : "mt-1"
        )}
      >
        {/* In 1:1 DMs, peer avatar lives in the top header; in group channels, show once per sender group */}
        {!isAuthor && !isDmChannel && (
          isFirstInGroup ? (
            <UserAvatar user={m.author} size="xs" className="mt-0.5 shrink-0" />
          ) : (
            <span className="w-6 shrink-0" />
          )
        )}

        <div
          className={cn(
            "group relative flex max-w-[72%] flex-col",
            isAuthor ? "items-end" : "items-start"
          )}
        >
          {hoverActionsBar}
          {isEditing ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!editingBody.trim()) return;
                editMsgMutation.mutate({ id: m.id, body: editingBody.trim() });
              }}
              className="flex w-full min-w-[260px] gap-1.5"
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
                className="h-8 rounded-full border border-[#e5e7eb] px-2.5 text-[11.5px] text-[#52525b] dark:border-[#27272c]"
              >
                Cancel
              </button>
            </form>
          ) : (
            <div
              className={cn(
                "flow-root rounded-2xl px-3 py-1.5 text-[13px] leading-[1.4]",
                isAuthor
                  ? cn("bg-[#0b6ef6] text-white", isFirstInGroup && "rounded-tr-[4px]")
                  : cn(
                      isDmChannel
                        ? "border border-[#e7e7ea]/90 bg-white text-[#0f172a] dark:border-[#2b2b34] dark:bg-[#1c1c23] dark:text-[#f4f4f5]"
                        : "bg-[#f2f3f5] text-[#0f172a] dark:bg-[#1f1f26] dark:text-[#f4f4f5]",
                      isFirstInGroup && "rounded-tl-[4px]"
                    )
              )}
            >
              {!isAuthor && !isDmChannel && isFirstInGroup && (
                <p className="mb-0.5 text-[11px] font-semibold text-[#52525b] dark:text-[#a1a1aa]">
                  {m.author.name}
                </p>
              )}
              {m.forumTitle && (
                <p
                  className={cn(
                    "mb-0.5 text-[13px] font-semibold",
                    isAuthor ? "text-white" : "text-[#0f172a] dark:text-white"
                  )}
                >
                  {m.forumTitle}
                </p>
              )}
              {isDmChannel && (() => {
                const lines = displayBody.split("\n");
                const hasQuote = lines[0]?.startsWith("> ");
                const quoteLine = hasQuote ? lines[0].slice(2) : null;
                const mainText = hasQuote ? lines.slice(1).join("\n") : displayBody;
                return (
                  <>
                    {quoteLine && (
                      <div
                        className={cn(
                          "mb-1 rounded-[7px] border-l-2 px-2 py-0.5 text-[11px]",
                          isAuthor
                            ? "border-white/70 bg-white/15 text-white/90"
                            : "border-[#0b6ef6] bg-[#f4f5f7] text-[#52525b] dark:bg-[#141418] dark:text-[#a1a1aa]"
                        )}
                      >
                        {quoteLine}
                      </div>
                    )}
                    <div className="inline">
                      <MessageText body={mainText} isOwnBubble={isAuthor} className="inline" />
                      <span
                        className={cn(
                          "float-right ml-2 mt-[3px] inline-flex items-center gap-0.5 whitespace-nowrap text-[10px] leading-none",
                          isAuthor ? "text-white/75" : "text-[#8b8f98]"
                        )}
                      >
                        {m.isEncrypted && <HIcon icon={LockIcon} size={9} />}
                        {m.isPinned && <HIcon icon={PinIcon} size={9} />}
                        {m.editedAt && <span>edited</span>}
                        <span>{formatMsgTime(m.createdAt)}</span>
                        {isAuthor && (
                          <HIcon
                            icon={isDeliveredToPeer ? TickDouble02Icon : Tick02Icon}
                            size={12}
                            className={cn(
                              "ml-0.5",
                              isReadByPeer ? "text-[#7dd3fc]" : "text-white/75"
                            )}
                          />
                        )}
                      </span>
                    </div>
                  </>
                );
              })()}
              {!isDmChannel && (
              <div className="inline">
                <MessageText body={displayBody} isOwnBubble={isAuthor} className="inline" />
                <span
                  className={cn(
                    "float-right ml-2 mt-[3px] inline-flex items-center gap-0.5 whitespace-nowrap text-[10px] leading-none",
                    isAuthor ? "text-white/75" : "text-[#8b8f98]"
                  )}
                >
                  {m.isEncrypted && <HIcon icon={LockIcon} size={9} />}
                  {m.isPinned && <HIcon icon={PinIcon} size={9} />}
                  {m.editedAt && <span>edited</span>}
                  <span>{formatMsgTime(m.createdAt)}</span>
                </span>
              </div>
              )}
            </div>
          )}

          {m.linkedTask && (
            <button
              type="button"
              onClick={() => openTask(m.linkedTask!.id)}
              className="mt-1 inline-flex items-center gap-1.5 rounded-full border border-[#e5e7eb] bg-white px-2.5 py-0.5 text-[11.5px] text-[#374151] transition hover:bg-[#f2f3f5] dark:border-[#2a2a30] dark:bg-[#111114] dark:text-[#d4d4d8]"
            >
              <span className="font-mono text-[10.5px] font-semibold text-[#0b6ef6]">
                {m.linkedTask.code}
              </span>
              <span className="max-w-[240px] truncate">{m.linkedTask.title}</span>
            </button>
          )}

          {reactionEntries.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-1">
              {reactionEntries.map(([emoji, ids]) => {
                const mine = user ? ids.includes(user.id) : false;
                return (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => reactMutation.mutate({ id: m.id, emoji })}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] transition",
                      mine
                        ? "border-[#111113] bg-[#f1f2f4] font-medium text-[#0f172a] dark:border-white dark:bg-[#232329] dark:text-white"
                        : "border-[#e5e7eb] bg-white text-[#52525b] hover:bg-[#f5f6f8] dark:border-[#27272c] dark:bg-[#141418] dark:text-[#a1a1aa]"
                    )}
                  >
                    <span>{emoji}</span>
                    <span className="tabular-nums">{ids.length}</span>
                  </button>
                );
              })}
            </div>
          )}

          {!isDmChannel && totalReplies > 0 && (
            <button
              type="button"
              onClick={() => setThreadParentId(m.id)}
              className="mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium text-[#0b6ef6] transition hover:bg-[#eef4ff] dark:hover:bg-[#17213a]"
            >
              <HIcon icon={BubbleChatIcon} size={11} />
              {totalReplies} {totalReplies === 1 ? "reply" : "replies"}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="flex h-full min-h-0">
      {/* Main Channel Column (borderless edge-to-edge inside main rounded card) */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Header */}
        <div className="flex h-[52px] shrink-0 items-center justify-between gap-3 border-b border-[#eceef1] px-5 dark:border-[#232327]">
          <div className="flex min-w-0 items-center gap-2.5">
            {activeChannel.type === "DM" && dmPeer ? (
              <>
                <UserAvatar
                  user={dmPeer}
                  size="sm"
                  online={onlineUserIds.includes(dmPeer.id)}
                />
                <div className="min-w-0">
                  <h1 className="truncate text-[14px] font-semibold tracking-[-0.01em] text-[#0f172a] dark:text-white">
                    {dmPeer.name}
                  </h1>
                  <p className="truncate text-[11px] text-[#8b8f98]">
                    {dmPeer.username ? `@${dmPeer.username} · ` : ""}
                    {dmPeer.email}
                  </p>
                </div>
              </>
            ) : (
              <>
                <HIcon
                  icon={
                    activeChannel.isPrivate
                      ? LockIcon
                      : activeChannel.kind === "ANNOUNCEMENT"
                      ? Megaphone01Icon
                      : activeChannel.kind === "FORUM"
                      ? MessageMultiple01Icon
                      : activeChannel.kind === "VOICE"
                      ? VolumeHighIcon
                      : HashtagIcon
                  }
                  size={15}
                  className="shrink-0 text-[#71717a]"
                />
                <h1 className="truncate text-[15px] font-semibold tracking-[-0.01em] text-[#0f172a] dark:text-white">
                  {activeChannel.name}
                </h1>
                {activeChannel.description && (
                  <span className="hidden truncate text-[12px] text-[#8b8f98] sm:inline">
                    · {activeChannel.description}
                  </span>
                )}
              </>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {e2ee.status === "locked" ? (
              <button
                type="button"
                onClick={() => setE2EEDialog(e2ee.hasBackup ? "unlock" : "reset")}
                className="inline-flex h-6 items-center gap-1 rounded-full bg-amber-50 px-2.5 text-[11px] font-medium text-amber-700 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-300"
              >
                <HIcon icon={LockIcon} size={11} />
                Unlock keys
              </button>
            ) : activeChannel.type === "DM" && dmPeer ? (
              dmE2EEActive ? (
                <span
                  title={`End-to-end encrypted · Safety number: ${dmPeerKey?.fingerprint}`}
                  className="inline-flex h-6 items-center gap-1 rounded-full bg-emerald-50 px-2.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                >
                  <HIcon icon={LockIcon} size={11} />
                  Encrypted
                </span>
              ) : (
                <span className="hidden text-[11px] text-[#8b8f98] sm:inline">
                  {e2ee.status === "ready" ? "Waiting for peer key" : "Encrypting..."}
                </span>
              )
            ) : channelE2EE.ready ? (
              <span
                title={`End-to-end encrypted by default (key epoch ${channelE2EE.currentEpoch})`}
                className="inline-flex h-6 items-center gap-1 rounded-full bg-emerald-50 px-2.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
              >
                <HIcon icon={LockIcon} size={11} />
                Encrypted
              </span>
            ) : (
              <span className="hidden items-center gap-1 text-[11px] text-[#8b8f98] sm:inline-flex">
                <HIcon icon={LockIcon} size={11} />
                Encrypting...
              </span>
            )}
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              title="Search in channel"
              className={cn(
                "flex h-7 w-7 items-center justify-center rounded-full transition",
                searchOpen
                  ? "bg-[#e9eaee] text-[#0f172a] dark:bg-[#25252d] dark:text-white"
                  : "text-[#71717a] hover:bg-[#f2f3f5] dark:hover:bg-[#1e1e24]"
              )}
            >
              <HIcon icon={Search01Icon} size={14} />
            </button>

            <button
              type="button"
              onClick={() => {
                setThreadParentId(null);
                setRightPanel((v) => (v === "pins" ? null : "pins"));
              }}
              title="Pinned messages"
              className={cn(
                "inline-flex h-7 items-center gap-1 rounded-full px-2 text-[11.5px] font-medium transition",
                rightPanel === "pins"
                  ? "bg-[#e9eaee] text-[#0f172a] dark:bg-[#25252d] dark:text-white"
                  : "text-[#71717a] hover:bg-[#f2f3f5] dark:hover:bg-[#1e1e24]"
              )}
            >
              <HIcon icon={PinIcon} size={13} />
              {Boolean(activeChannel.pinnedCount && activeChannel.pinnedCount > 0) && (
                <span className="tabular-nums">{activeChannel.pinnedCount}</span>
              )}
            </button>

            {activeChannel.type !== "DM" && (
              <button
                type="button"
                onClick={() => {
                  setThreadParentId(null);
                  setRightPanel((v) => (v === "links" ? null : "links"));
                }}
                title="Shared links"
                className={cn(
                  "inline-flex h-7 items-center gap-1 rounded-full px-2 text-[11.5px] font-medium transition",
                  rightPanel === "links"
                    ? "bg-[#e9eaee] text-[#0f172a] dark:bg-[#25252d] dark:text-white"
                    : "text-[#71717a] hover:bg-[#f2f3f5] dark:hover:bg-[#1e1e24]"
                )}
              >
                <HIcon icon={Link01Icon} size={13} />
                {sharedLinks.length > 0 && (
                  <span className="tabular-nums">{sharedLinks.length}</span>
                )}
              </button>
            )}

            {activeChannel.type !== "DM" && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    title="Notification settings"
                    className={cn(
                      "flex h-7 w-7 items-center justify-center rounded-full transition hover:bg-[#f2f3f5] dark:hover:bg-[#1e1e24]",
                      activeChannel.notifyLevel === "MUTED" ? "text-[#a1a1aa]" : "text-[#71717a]"
                    )}
                  >
                    <HIcon
                      icon={
                        activeChannel.notifyLevel === "MUTED"
                          ? NotificationOff01Icon
                          : Notification02Icon
                      }
                      size={14}
                    />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-44">
                  {(
                    [
                      { key: "ALL", label: "All messages" },
                      { key: "MENTIONS", label: "Mentions only" },
                      { key: "MUTED", label: "Mute channel" },
                    ] as const
                  ).map((opt) => (
                    <DropdownMenuItem
                      key={opt.key}
                      onClick={() => notifyPrefMutation.mutate(opt.key)}
                      className={cn(
                        activeChannel.notifyLevel === opt.key && "font-semibold"
                      )}
                    >
                      {opt.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            {!isPersonal && activeChannel.type !== "DM" && (
              <button
                type="button"
                onClick={() => {
                  setThreadParentId(null);
                  setRightPanel((v) => (v === "members" ? null : "members"));
                }}
                title="Channel members"
                className={cn(
                  "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-medium transition",
                  rightPanel === "members"
                    ? "border-[#d4d4d8] bg-[#e9eaee] text-[#0f172a] dark:border-[#3f3f46] dark:bg-[#25252d] dark:text-white"
                    : "border-[#e5e7eb] bg-white text-[#374151] hover:bg-[#f2f3f5] dark:border-[#27272c] dark:bg-[#17171b] dark:text-[#d4d4d8]"
                )}
              >
                <HIcon icon={UserGroupIcon} size={13} className="text-[#71717a]" />
                <span className="tabular-nums">{channelMembers.length}</span>
              </button>
            )}
            {linkedSpace && (
              <button
                type="button"
                onClick={() => navigate(`/app/tasks?project=${linkedSpace.id}`)}
                className="inline-flex h-7 items-center gap-1.5 rounded-full border border-[#e5e7eb] bg-[#f9f9f8] px-2.5 text-[11.5px] font-medium text-[#374151] transition hover:bg-[#efeeec] dark:border-[#27272c] dark:bg-[#17171b] dark:text-[#d4d4d8]"
              >
                <span
                  className="h-2 w-2 rounded-[3px]"
                  style={{ backgroundColor: linkedSpace.color }}
                />
                {linkedSpace.name}
              </button>
            )}
            {activeChannel.type !== "DM" && can("chat:send") && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label="Channel options"
                    className="flex h-7 w-7 items-center justify-center rounded-[7px] text-[#71717a] transition hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:hover:bg-[#1e1e24]"
                  >
                    <HIcon icon={MoreHorizontalCircle01Icon} size={15} />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-44">
                  {!isPersonal && (
                    <DropdownMenuItem
                      onClick={() => {
                        setThreadParentId(null);
                        setRightPanel("members");
                      }}
                    >
                      <HIcon icon={UserGroupIcon} size={13} /> Members
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem
                    onClick={() => {
                      setEditChName(activeChannel.name);
                      setEditChDesc(activeChannel.description || "");
                      setEditChKind(activeChannel.kind || "TEXT");
                      setEditChCategoryId(activeChannel.categoryId || "none");
                      setEditChOpen(true);
                    }}
                  >
                    <HIcon icon={PencilEdit01Icon} size={13} /> Edit channel
                  </DropdownMenuItem>
                  {!isPersonal && user?.id && (
                    <DropdownMenuItem
                      onClick={() => removeChannelMemberMutation.mutate(user.id)}
                    >
                      <HIcon icon={Logout01Icon} size={13} /> Leave channel
                    </DropdownMenuItem>
                  )}
                  {can("projects:manage") && (
                    <DropdownMenuItem
                      onClick={() => {
                        if (confirm(`Delete #${activeChannel.name} and all messages?`)) {
                          deleteChannelMutation.mutate();
                        }
                      }}
                      className="text-rose-600 focus:text-rose-600"
                    >
                      <HIcon icon={Delete01Icon} size={13} /> Delete channel
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </div>

        {/* In-channel search bar (respects member history cutoff) */}
        {searchOpen && (
          <div className="shrink-0 border-b border-[#eceef1] bg-[#fafafa] px-5 py-2 dark:border-[#232327] dark:bg-[#141418]">
            <div className="flex items-center gap-2">
              <HIcon icon={Search01Icon} size={14} className="shrink-0 text-[#8b8f98]" />
              <input
                autoFocus
                value={channelSearchQ}
                onChange={(e) => setChannelSearchQ(e.target.value)}
                placeholder={`Search messages in #${activeChannel.name}...`}
                className="h-7 flex-1 bg-transparent text-[12.5px] outline-none placeholder:text-[#9ca3af] dark:text-white"
              />
              <button
                type="button"
                onClick={() => {
                  setSearchOpen(false);
                  setChannelSearchQ("");
                }}
                className="text-[11px] text-[#71717a] hover:text-[#0f172a]"
              >
                Close
              </button>
            </div>
            {channelSearchQ.trim().length > 0 && (
              <div className="mt-2 max-h-48 space-y-1.5 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {searchLoading ? (
                  <p className="text-[11.5px] text-[#8b8f98]">Searching...</p>
                ) : searchHits.length === 0 ? (
                  <p className="text-[11.5px] text-[#8b8f98]">No matching messages.</p>
                ) : (
                  searchHits.map((hit) => (
                    <div
                      key={hit.id}
                      onClick={() => jumpToMessage(hit)}
                      className="cursor-pointer rounded-[8px] border border-[#eceef1] bg-white px-2.5 py-1.5 text-[12px] hover:bg-[#f2f3f5] dark:border-[#232327] dark:bg-[#111114]"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#8b8f98]">
                        <span className="font-medium text-[#374151] dark:text-[#d4d4d8]">
                          {hit.author.name}
                        </span>
                        <span>{timeAgo(hit.createdAt)}</span>
                      </div>
                      <p className="truncate text-[#27272a] dark:text-[#e4e4e7]">
                        {hit.forumTitle ? `${hit.forumTitle} — ` : ""}
                        {hit.body}
                      </p>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}

        {/* Voice room banner */}
        {activeChannel.kind === "VOICE" && (
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#eceef1] bg-[#f9f9f8] px-5 py-2.5 dark:border-[#232327] dark:bg-[#16161b]">
            <div className="flex items-center gap-2.5">
              <HIcon icon={VolumeHighIcon} size={16} className="text-[#0b6ef6]" />
              <div>
                <p className="text-[12.5px] font-semibold text-[#0f172a] dark:text-white">
                  Voice room
                </p>
                <p className="text-[11px] text-[#71717a]">
                  Live audio &amp; screen share rooms connect through Meetings.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate("/app/meetings")}
              className="h-7 shrink-0 rounded-full bg-[#0b6ef6] px-3 text-[12px] font-medium text-white hover:bg-[#095bd1]"
            >
              Open Meetings
            </button>
          </div>
        )}

        {/* Message List wrapper (doodle wallpaper extends behind floating composer pill on DMs) */}
        <div
          className={cn(
            "relative flex min-h-0 flex-1 flex-col",
            activeChannel.type === "DM" && "bg-dm-wallpaper"
          )}
        >
        <div
          className={cn(
            "relative z-10 min-h-0 flex-1 overflow-y-auto px-5 pt-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
            activeChannel.type === "DM" ? "pb-[72px]" : "pb-3"
          )}
        >
          {hasMoreHistory && (
            <div className="flex justify-center pb-1">
              <button
                type="button"
                disabled={loadingOlder}
                onClick={loadOlderMessages}
                className="rounded-full border border-[#e5e7eb] bg-white px-3 py-1 text-[11px] font-medium text-[#52525b] hover:bg-[#f2f3f5] disabled:opacity-50 dark:border-[#27272c] dark:bg-[#17171b]"
              >
                {loadingOlder ? "Loading..." : "Load earlier messages"}
              </button>
            </div>
          )}
          {messagesLoading ? (
            <p className="py-10 text-center text-[12.5px] text-[#8b8f98]">
              Loading messages...
            </p>
          ) : topMessages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <p className="text-[13.5px] font-semibold text-[#0f172a] dark:text-white">
                {activeChannel.type === "DM" && dmPeer
                  ? `Say hello to ${dmPeer.name}`
                  : activeChannel.kind === "FORUM"
                  ? `Start a topic in #${activeChannel.name}`
                  : `Start the conversation in #${activeChannel.name}`}
              </p>
              <p className="mt-1 text-[12px] text-[#8b8f98]">
                Messages appear in real time. Hover any message to react, reply, or create a task.
              </p>
            </div>
          ) : (
            topMessages.map((m, idx) => {
              const prev = idx > 0 ? topMessages[idx - 1] : null;
              const showDateDivider =
                !prev || getDateKey(prev.createdAt) !== getDateKey(m.createdAt);
              const isFirstInGroup =
                !prev ||
                prev.author.id !== m.author.id ||
                prev.isSystem ||
                showDateDivider;
              const showUnreadDivider = firstUnreadMsgId === m.id;
              return (
                <div key={m.id}>
                  {showDateDivider && (
                    <div className="my-3 flex justify-center">
                      <span
                        className={cn(
                          "rounded-full border px-3 py-0.5 text-[11px] font-medium",
                          activeChannel.type === "DM"
                            ? "border-[#e5e7eb]/80 bg-white/85 text-[#52525b] backdrop-blur-[2px] dark:border-[#2a2a33] dark:bg-[#1c1c23]/90 dark:text-[#a1a1aa]"
                            : "border-[#eceef1] bg-[#fafafa] text-[#71717a] dark:border-[#232327] dark:bg-[#17171b] dark:text-[#a1a1aa]"
                        )}
                      >
                        {formatDateDivider(m.createdAt)}
                      </span>
                    </div>
                  )}
                  {showUnreadDivider && (
                    <div className="my-2.5 flex items-center gap-2">
                      <span className="h-[1px] flex-1 bg-rose-300/80 dark:bg-rose-700/60" />
                      <span className="text-[10.5px] font-semibold text-rose-500">
                        New messages
                      </span>
                      <span className="h-[1px] flex-1 bg-rose-300/80 dark:bg-rose-700/60" />
                    </div>
                  )}
                  {renderMessageRow(m, false, isFirstInGroup)}
                </div>
              );
            })
          )}
          <div ref={listEndRef} />
        </div>

        {/* Unified Pill Composer (read-only banner for Announcement channels for members) */}
        {can("chat:send") &&
          (activeChannel.kind === "ANNOUNCEMENT" && !can("projects:manage") ? (
            <div className="shrink-0 border-t border-[#eceef1] bg-[#f9f9f8] px-5 py-3 text-center text-[12px] text-[#71717a] dark:border-[#232327] dark:bg-[#141418]">
              Only Owners, Admins, and Team Leads can post announcements in #{activeChannel.name}.
            </div>
          ) : (
            <ChatComposer
              value={draft}
              onChange={handleDraftChange}
              onSubmit={() => {
                const text = draft.trim();
                const finalBody =
                  activeChannel.type === "DM" && dmReplyTo
                    ? `> ${dmReplyTo.authorName}: ${dmReplyTo.body.slice(0, 80)}\n${text}`
                    : text;
                sendMutation.mutate({
                  body: finalBody,
                  forumTitle:
                    activeChannel.kind === "FORUM" ? forumTitleDraft.trim() || undefined : undefined,
                });
              }}
              placeholder={
                activeChannel.type === "DM" && dmPeer
                  ? `Message ${dmPeer.name}`
                  : activeChannel.kind === "FORUM"
                  ? "Write your topic details..."
                  : `Message #${activeChannel.name}`
              }
              disabled={sendMutation.isPending}
              floating={activeChannel.type === "DM"}
              replyTo={activeChannel.type === "DM" ? dmReplyTo : null}
              onCancelReply={() => setDmReplyTo(null)}
            >
              {activeChannel.kind === "FORUM" && (
                <input
                  value={forumTitleDraft}
                  onChange={(e) => setForumTitleDraft(e.target.value)}
                  maxLength={140}
                  placeholder="Topic title (optional)"
                  className="mb-1.5 h-8 w-full rounded-[10px] border border-[#e2e5ea] bg-[#fafafa] px-3 text-[12.5px] font-medium outline-none focus:border-[#a1a1aa] focus:bg-white dark:border-[#27272c] dark:bg-[#17171b] dark:text-white"
                />
              )}
            {(() => {
              if (isPersonal || members.length === 0 || activeChannel.type === "DM") return null;
              const match = /(?:^|\s)@([a-z0-9_]*)$/i.exec(draft);
              if (!match) return null;
              const q = match[1].toLowerCase();
              const hits = members
                .filter((m) => m.userId !== user?.id)
                .filter(
                  (m) =>
                    !q ||
                    (m.user.username?.toLowerCase().includes(q) ?? false) ||
                    m.user.name.toLowerCase().includes(q)
                )
                .slice(0, 6);
              if (hits.length === 0) return null;
              return (
                <div className="absolute bottom-full left-3 z-30 mb-1 w-64 overflow-hidden rounded-[12px] border border-[#e5e7eb] bg-white p-1 dark:border-[#27272c] dark:bg-[#141418]">
                  {hits.map((m) => {
                    const token =
                      m.user.username || m.user.name.trim().split(/\s+/)[0].toLowerCase();
                    return (
                      <button
                        key={m.userId}
                        type="button"
                        onClick={() => {
                          const replaced = draft.replace(
                            /@([a-z0-9_]*)$/i,
                            `@${token} `
                          );
                          setDraft(replaced);
                        }}
                        className="flex w-full items-center gap-2 rounded-[8px] px-2 py-1.5 text-left text-[12px] transition hover:bg-[#f2f3f5] dark:hover:bg-[#1f1f26]"
                      >
                        <UserAvatar user={m.user} size="xs" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium text-[#0f172a] dark:text-white">
                            {m.user.name}
                          </p>
                          <p className="truncate font-mono text-[10.5px] text-[#8b8f98]">
                            @{token}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              );
            })()}
            {typingNames.length > 0 && (
              <p className="mb-1 px-1 text-[11px] text-[#8b8f98]">
                {typingNames.join(", ")} {typingNames.length === 1 ? "is" : "are"} typing...
              </p>
            )}
          </ChatComposer>
          ))}
        </div>
      </div>

      {/* Mobile Backdrop for Slide-Over Drawers */}
      {(rightPanel || (activeChannel.type !== "DM" && threadParent)) && (
        <div
          className="fixed inset-0 z-30 bg-black/25 md:hidden"
          onClick={() => {
            setRightPanel(null);
            setThreadParentId(null);
          }}
        />
      )}

      {/* Right-Side Shared Links Drawer */}
      {!threadParent && rightPanel === "links" && (
        <div className="fixed inset-y-0 right-0 z-40 flex w-[min(320px,92vw)] shrink-0 flex-col border-l border-[#eceef1] bg-[#fafafa] md:static md:w-[320px] dark:border-[#232327] dark:bg-[#0f0f13]">
          <div className="flex h-[52px] shrink-0 items-center justify-between border-b border-[#eceef1] px-4 dark:border-[#232327]">
            <div className="flex items-center gap-1.5">
              <HIcon icon={Link01Icon} size={14} className="text-[#71717a]" />
              <span className="text-[13.5px] font-semibold text-[#0f172a] dark:text-white">
                Shared links
              </span>
              <span className="text-[11px] tabular-nums text-[#8b8f98]">
                {sharedLinks.length}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setRightPanel(null)}
              className="flex h-6 w-6 items-center justify-center rounded-[6px] text-[#71717a] hover:bg-[#eceef1]"
            >
              <HIcon icon={Cancel01Icon} size={14} />
            </button>
          </div>
          <div className="min-h-0 flex-1 divide-y divide-[#eceef1] overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden dark:divide-[#232327]">
            {sharedLinks.length === 0 ? (
              <p className="px-4 py-10 text-center text-[12px] text-[#8b8f98]">
                No links shared yet.
              </p>
            ) : (
              sharedLinks.map((lnk) => (
                <a
                  key={lnk.url}
                  href={lnk.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block px-4 py-2.5 transition hover:bg-[#f2f3f5]/70 dark:hover:bg-[#17171d]"
                >
                  <p className="truncate text-[12px] font-semibold text-[#0b6ef6]">
                    {lnk.host}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-[#52525b] dark:text-[#a1a1aa]">
                    {lnk.url}
                  </p>
                  <p className="mt-1 text-[10px] text-[#8b8f98]">
                    {lnk.author.name} · {timeAgo(lnk.createdAt)}
                  </p>
                </a>
              ))
            )}
          </div>
        </div>
      )}

      {/* Right-Side Pinned Messages Drawer */}
      {!threadParent && rightPanel === "pins" && (
        <div className="fixed inset-y-0 right-0 z-40 flex w-[min(340px,92vw)] shrink-0 flex-col border-l border-[#eceef1] bg-[#fafafa] md:static md:w-[340px] dark:border-[#232327] dark:bg-[#0f0f13]">
          <div className="flex h-[52px] shrink-0 items-center justify-between border-b border-[#eceef1] px-4 dark:border-[#232327]">
            <div className="flex items-center gap-1.5">
              <HIcon icon={PinIcon} size={14} className="text-[#71717a]" />
              <span className="text-[13.5px] font-semibold text-[#0f172a] dark:text-white">
                Pinned messages
              </span>
              <span className="text-[11px] tabular-nums text-[#8b8f98]">
                {pinnedMessages.length}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setRightPanel(null)}
              className="flex h-6 w-6 items-center justify-center rounded-[6px] text-[#71717a] hover:bg-[#eceef1]"
            >
              <HIcon icon={Cancel01Icon} size={14} />
            </button>
          </div>
          <div className="min-h-0 flex-1 divide-y divide-[#eceef1] overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden dark:divide-[#232327]">
            {pinnedMessages.length === 0 ? (
              <p className="px-4 py-10 text-center text-[12px] text-[#8b8f98]">
                No pinned messages yet.
              </p>
            ) : (
              pinnedMessages.map((pm) => (
                <div
                  key={pm.id}
                  onClick={() => jumpToMessage(pm)}
                  className="cursor-pointer px-4 py-2.5 transition hover:bg-[#f2f3f5]/70 dark:hover:bg-[#17171d]"
                >
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <UserAvatar user={pm.author} size="xs" />
                      <span className="truncate text-[12px] font-semibold text-[#0f172a] dark:text-white">
                        {pm.author.name}
                      </span>
                    </div>
                    {can("projects:manage") && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          pinMutation.mutate(pm.id);
                        }}
                        title="Unpin"
                        className="text-[#8b8f98] hover:text-rose-600"
                      >
                        <HIcon icon={PinOffIcon} size={12} />
                      </button>
                    )}
                  </div>
                  <MessageText body={pm.body} className="text-[12.5px] text-[#27272a] dark:text-[#e4e4e7]" />
                  <p className="mt-1 text-[10px] text-[#8b8f98]">{timeAgo(pm.createdAt)}</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Right-Side Discord-Style Members Drawer (with history visibility picker!) */}
      {!threadParent && rightPanel === "members" && !isPersonal && activeChannel.type !== "DM" && (() => {
        const notInChannel = members.filter(
          (m) => !channelMembers.some((cm) => cm.userId === m.userId)
        );
        const canRemoveOthers = can("projects:manage");
        const roleGroups: { key: string; label: string; rows: typeof channelMembers }[] = [
          { key: "OWNER", label: "Owner", rows: [] },
          { key: "ADMIN", label: "Admins", rows: [] },
          { key: "TEAM_LEAD", label: "Team leads", rows: [] },
          { key: "MEMBER", label: "Members", rows: [] },
          { key: "VIEWER", label: "Viewers", rows: [] },
        ];
        const byKey = new Map(roleGroups.map((g) => [g.key, g]));
        const sortedMembers = [...channelMembers].sort(
          (a, b) =>
            Number(onlineUserIds.includes(b.userId)) -
            Number(onlineUserIds.includes(a.userId))
        );
        for (const cm of sortedMembers) {
          (byKey.get(cm.role || "MEMBER") ?? byKey.get("MEMBER")!).rows.push(cm);
        }

        const renderMemberRow = (cm: (typeof channelMembers)[number]) => {
          const isSelf = cm.userId === user?.id;
          const isOnline = onlineUserIds.includes(cm.userId);
          return (
            <div
              key={cm.id}
              className="group flex items-center justify-between gap-2 rounded-[8px] px-2 py-1.5 hover:bg-[#efeeec] dark:hover:bg-[#1a1a22]"
            >
              <div className="flex min-w-0 items-center gap-2">
                <UserAvatar user={cm.user} size="xs" online={isOnline} />
                <div className="min-w-0">
                  <p className="truncate text-[12px] font-medium text-[#0f172a] dark:text-white">
                    {cm.user.name}
                    {isSelf && (
                      <span className="ml-1 text-[10.5px] font-normal text-[#8b8f98]">(you)</span>
                    )}
                  </p>
                  <p className="truncate text-[10px] text-[#8b8f98]">
                    {(cm.role || "MEMBER").replace("_", " ").toLowerCase()}
                    {cm.historyVisibleFrom
                      ? ` · from ${new Date(cm.historyVisibleFrom).toLocaleDateString()}`
                      : ""}
                  </p>
                </div>
              </div>
              {(isSelf || canRemoveOthers) && (
                <button
                  type="button"
                  disabled={removeChannelMemberMutation.isPending}
                  onClick={() => removeChannelMemberMutation.mutate(cm.userId)}
                  title={isSelf ? "Leave channel" : "Remove member"}
                  className="hidden h-6 items-center rounded px-1.5 text-[10.5px] text-[#71717a] hover:bg-white hover:text-rose-600 group-hover:inline-flex"
                >
                  {isSelf ? "Leave" : <HIcon icon={UserRemove01Icon} size={12} />}
                </button>
              )}
            </div>
          );
        };

        return (
          <div className="fixed inset-y-0 right-0 z-40 flex w-[min(300px,92vw)] shrink-0 flex-col border-l border-[#eceef1] bg-[#fafafa] md:static md:w-[300px] dark:border-[#232327] dark:bg-[#0f0f13]">
            <div className="flex h-[52px] shrink-0 items-center justify-between border-b border-[#eceef1] px-4 dark:border-[#232327]">
              <div className="flex items-center gap-1.5">
                <HIcon icon={UserGroupIcon} size={14} className="text-[#71717a]" />
                <span className="text-[13.5px] font-semibold text-[#0f172a] dark:text-white">
                  Members
                </span>
                <span className="text-[11px] tabular-nums text-[#8b8f98]">
                  {channelMembers.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setRightPanel(null)}
                className="flex h-6 w-6 items-center justify-center rounded-[6px] text-[#71717a] hover:bg-[#eceef1]"
              >
                <HIcon icon={Cancel01Icon} size={14} />
              </button>
            </div>

            {can("chat:send") && notInChannel.length > 0 && (
              <div className="shrink-0 space-y-2 border-b border-[#eceef1] p-3 dark:border-[#232327]">
                <p className="text-[11px] font-medium text-[#52525b] dark:text-[#a1a1aa]">
                  Add member
                </p>
                <Select value={addMemberUid} onValueChange={setAddMemberUid}>
                  <SelectTrigger className="h-8 text-[12px] shadow-none">
                    <SelectValue placeholder="Choose teammate..." />
                  </SelectTrigger>
                  <SelectContent>
                    {notInChannel.map((m) => (
                      <SelectItem key={m.userId} value={m.userId} className="text-[12px]">
                        {m.user.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select
                  value={addHistoryMode}
                  onValueChange={(v) => setAddHistoryMode(v as HistoryMode)}
                >
                  <SelectTrigger className="h-8 text-[11.5px] shadow-none">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE" className="text-[12px]">
                      New messages only (no history)
                    </SelectItem>
                    <SelectItem value="7D" className="text-[12px]">
                      Include last 7 days
                    </SelectItem>
                    <SelectItem value="30D" className="text-[12px]">
                      Include last 30 days
                    </SelectItem>
                    <SelectItem value="ALL" className="text-[12px]">
                      Include all history
                    </SelectItem>
                  </SelectContent>
                </Select>
                <button
                  type="button"
                  disabled={!addMemberUid || addChannelMemberMutation.isPending}
                  onClick={() =>
                    addChannelMemberMutation.mutate({
                      userId: addMemberUid,
                      historyMode: addHistoryMode,
                    })
                  }
                  className="h-8 w-full rounded-[8px] bg-[#0b6ef6] text-[12px] font-medium text-white hover:bg-[#095bd1] disabled:opacity-50"
                >
                  Add to channel
                </button>
              </div>
            )}

            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {roleGroups
                .filter((g) => g.rows.length > 0)
                .map((g) => (
                  <div key={g.key} className="space-y-0.5">
                    <p className="px-2 pb-1 text-[10.5px] font-medium text-[#8b8f98]">
                      {g.label} — {g.rows.length}
                    </p>
                    {g.rows.map(renderMemberRow)}
                  </div>
                ))}
              {channelMembers.length === 0 && (
                <p className="py-6 text-center text-[12px] text-[#8b8f98]">
                  No explicit members yet.
                </p>
              )}
            </div>
          </div>
        );
      })()}

      {/* Right-Side Reddit-Style Hierarchical Thread Panel (Channels only — never DMs) */}
      {activeChannel.type !== "DM" && threadParent && (() => {
        const toggleBranch = (id: string) =>
          setCollapsedBranchIds((prev) => ({ ...prev, [id]: !prev[id] }));

        const renderThreadNode = (node: MessageDTO, depth: number) => {
          const children = childrenByParent.get(node.id) ?? [];
          const hiddenCount = countDescendants(node.id);
          const collapsed = Boolean(collapsedBranchIds[node.id]);
          const indentClass = depth > 0 && depth <= 5 ? "ml-3 pl-2.5" : depth > 5 ? "pl-1.5" : "";

          return (
            <div key={node.id} className={cn("relative", indentClass)}>
              {depth > 0 && (
                <button
                  type="button"
                  onClick={() => toggleBranch(node.id)}
                  title={collapsed ? "Expand thread" : "Collapse thread"}
                  aria-label={collapsed ? "Expand thread" : "Collapse thread"}
                  className="group/line absolute bottom-1 left-0 top-1 flex w-2 justify-center"
                >
                  <span className="h-full w-[1.5px] rounded-full bg-[#e5e7eb] transition group-hover/line:bg-[#71717a] dark:bg-[#2a2a32] dark:group-hover/line:bg-[#a1a1aa]" />
                </button>
              )}

              {collapsed ? (
                <button
                  type="button"
                  onClick={() => toggleBranch(node.id)}
                  className="my-1 inline-flex items-center gap-1.5 rounded-[7px] px-2 py-1 text-[11px] font-medium text-[#71717a] transition hover:bg-[#eceef1] hover:text-[#0f172a] dark:hover:bg-[#1e1e24] dark:hover:text-white"
                >
                  <span className="font-semibold">{node.author.name}</span>
                  <span>
                    · +{hiddenCount + 1} hidden {hiddenCount === 0 ? "comment" : "comments"}
                  </span>
                </button>
              ) : (
                <>
                  {renderMessageRow(node, true)}

                  {replyingToId === node.id && can("chat:send") && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!nestedReplyDraft.trim()) return;
                        sendMutation.mutate({
                          body: nestedReplyDraft.trim(),
                          parentId: node.id,
                        });
                      }}
                      className="mb-1.5 ml-8 mr-1 flex items-center gap-1.5"
                    >
                      <input
                        autoFocus
                        value={nestedReplyDraft}
                        onChange={(e) => setNestedReplyDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") {
                            setReplyingToId(null);
                            setNestedReplyDraft("");
                          }
                        }}
                        placeholder={`Reply to ${node.author.name}...`}
                        className="h-7 flex-1 rounded-[7px] border border-[#d4d4d8] bg-white px-2 text-[11.5px] outline-none focus:border-[#a1a1aa] focus:ring-1 focus:ring-[#a1a1aa]/30 dark:border-[#3f3f46] dark:bg-[#141418] dark:text-white"
                      />
                      <button
                        type="submit"
                        disabled={!nestedReplyDraft.trim() || sendMutation.isPending}
                        className="h-7 shrink-0 rounded-[7px] bg-[#111113] px-2.5 text-[11px] font-medium text-white disabled:opacity-45 dark:bg-white dark:text-[#0a0a0a]"
                      >
                        Reply
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setReplyingToId(null);
                          setNestedReplyDraft("");
                        }}
                        className="h-7 shrink-0 rounded-[7px] px-1.5 text-[11px] text-[#71717a] hover:bg-[#eceef1] dark:hover:bg-[#232329]"
                      >
                        Cancel
                      </button>
                    </form>
                  )}

                  {children.length > 0 && (
                    <div className="space-y-0.5">
                      {children.map((child) => renderThreadNode(child, depth + 1))}
                    </div>
                  )}
                </>
              )}
            </div>
          );
        };

        return (
          <div className="fixed inset-y-0 right-0 z-40 flex w-[min(400px,92vw)] shrink-0 flex-col border-l border-[#eceef1] bg-[#fafafa] md:static md:w-[400px] md:max-w-[46vw] dark:border-[#232327] dark:bg-[#0f0f13]">
            <div className="flex h-[52px] shrink-0 items-center justify-between border-b border-[#eceef1] px-4 dark:border-[#232327]">
              <div className="flex items-center gap-1.5">
                <HIcon icon={BubbleChatIcon} size={14} className="text-[#71717a]" />
                <span className="text-[13.5px] font-semibold text-[#0f172a] dark:text-white">
                  Thread
                </span>
                <span className="text-[11px] tabular-nums text-[#8b8f98]">
                  {threadTotalCount}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setThreadParentId(null);
                  setReplyingToId(null);
                }}
                className="flex h-6 w-6 items-center justify-center rounded-[6px] text-[#71717a] hover:bg-[#eceef1] dark:hover:bg-[#1e1e24]"
              >
                <HIcon icon={Cancel01Icon} size={14} />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <div className="border-b border-[#eceef1] pb-2.5 dark:border-[#232327]">
                {renderMessageRow(threadParent, true)}
              </div>
              <div className="space-y-1">
                {threadReplies.map((r) => renderThreadNode(r, 1))}
                {threadReplies.length === 0 && (
                  <p className="py-6 text-center text-[12px] text-[#9ca3af]">
                    No replies yet. Start a discussion below.
                  </p>
                )}
              </div>
            </div>

            {can("chat:send") && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!threadDraft.trim()) return;
                  sendMutation.mutate({ body: threadDraft.trim(), parentId: threadParent.id });
                }}
                className="flex shrink-0 items-center gap-1.5 border-t border-[#eceef1] p-2.5 dark:border-[#232327]"
              >
                <input
                  value={threadDraft}
                  onChange={(e) => setThreadDraft(e.target.value)}
                  placeholder="Reply to thread..."
                  className="h-8 flex-1 rounded-[8px] border border-[#e2e5ea] bg-white px-2.5 text-[12px] outline-none placeholder:text-[#9ca3af] focus:border-[#a1a1aa] focus:ring-1 focus:ring-[#a1a1aa]/30 dark:border-[#27272c] dark:bg-[#17171b] dark:text-white"
                />
                <button
                  type="submit"
                  disabled={!threadDraft.trim() || sendMutation.isPending}
                  aria-label="Reply"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-[#111113] text-white disabled:opacity-45 dark:bg-white dark:text-[#0a0a0a]"
                >
                  <HIcon icon={SentIcon} size={13} />
                </button>
              </form>
            )}
          </div>
        );
      })()}

      {/* Edit Channel Modal */}
      <Dialog open={editChOpen} onOpenChange={setEditChOpen}>
        <DialogContent className="max-w-sm border-[#e5e7eb] shadow-none">
          <DialogHeader>
            <DialogTitle>Edit Channel</DialogTitle>
            <DialogDescription>Update channel name or description.</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!editChName.trim()) return;
              updateChannelMutation.mutate();
            }}
            className="space-y-3"
          >
            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#374151] dark:text-[#d4d4d8]">
                Name
              </label>
              <input
                value={editChName}
                onChange={(e) => setEditChName(e.target.value)}
                required
                className="h-9 w-full rounded-[9px] border border-[#e2e5ea] bg-white px-3 text-[13px] outline-none focus:border-[#a1a1aa] dark:border-[#27272c] dark:bg-[#17171b]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#374151] dark:text-[#d4d4d8]">
                Description
              </label>
              <input
                value={editChDesc}
                onChange={(e) => setEditChDesc(e.target.value)}
                maxLength={240}
                placeholder="What is this channel about?"
                className="h-9 w-full rounded-[9px] border border-[#e2e5ea] bg-white px-3 text-[13px] outline-none focus:border-[#a1a1aa] dark:border-[#27272c] dark:bg-[#17171b]"
              />
            </div>
            {!isPersonal && (
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[#374151] dark:text-[#d4d4d8]">
                    Category
                  </label>
                  <Select value={editChCategoryId || "none"} onValueChange={setEditChCategoryId}>
                    <SelectTrigger className="h-9 text-[12.5px]">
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
                {can("projects:manage") && (
                  <div>
                    <label className="mb-1 block text-[12px] font-medium text-[#374151] dark:text-[#d4d4d8]">
                      Channel type
                    </label>
                    <Select value={editChKind} onValueChange={(v) => setEditChKind(v as ChannelKind)}>
                      <SelectTrigger className="h-9 text-[12.5px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="TEXT">Text</SelectItem>
                        <SelectItem value="ANNOUNCEMENT">Announcements</SelectItem>
                        <SelectItem value="FORUM">Forum topics</SelectItem>
                        <SelectItem value="VOICE">Voice room</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>
            )}
            <DialogFooter>
              <button
                type="button"
                onClick={() => setEditChOpen(false)}
                className="h-8 rounded-[8px] border border-[#e5e7eb] px-3 text-[12.5px] font-medium text-[#374151]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={updateChannelMutation.isPending}
                className="h-8 rounded-[8px] bg-[#111113] px-3.5 text-[12.5px] font-medium text-white dark:bg-white dark:text-[#0a0a0a]"
              >
                Save
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Convert Message -> Task Modal */}
      <Dialog
        open={Boolean(convertMsg)}
        onOpenChange={(open) => {
          if (!open) setConvertMsg(null);
        }}
      >
        <DialogContent className="max-w-md border-[#e5e7eb] shadow-none">
          <DialogHeader>
            <DialogTitle>Convert message to task</DialogTitle>
            <DialogDescription>
              Creates a task linked directly back to this message.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!cvProjectId) return;
              convertTaskMutation.mutate();
            }}
            className="space-y-3"
          >
            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#374151] dark:text-[#d4d4d8]">
                Task title
              </label>
              <input
                value={cvTitle}
                onChange={(e) => setCvTitle(e.target.value)}
                required
                className="h-9 w-full rounded-[9px] border border-[#e2e5ea] bg-white px-3 text-[13px] outline-none focus:border-[#a1a1aa] dark:border-[#27272c] dark:bg-[#17171b]"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-[12px] font-medium text-[#374151] dark:text-[#d4d4d8]">
                  Work Space
                </label>
                <Select value={cvProjectId} onValueChange={setCvProjectId}>
                  <SelectTrigger className="h-9 text-[12.5px]">
                    <SelectValue placeholder="Choose space" />
                  </SelectTrigger>
                  <SelectContent>
                    {projects.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-[12px] font-medium text-[#374151] dark:text-[#d4d4d8]">
                  Priority
                </label>
                <Select value={cvPriority} onValueChange={(v) => setCvPriority(v as TaskPriority)}>
                  <SelectTrigger className="h-9 text-[12.5px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TASK_PRIORITIES.map((p) => (
                      <SelectItem key={p} value={p}>
                        {p === "LOW"
                          ? "Normal"
                          : p === "MEDIUM"
                          ? "Medium"
                          : p === "HIGH"
                          ? "High"
                          : "Urgent"}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {!isPersonal && (
              <div>
                <label className="mb-1 block text-[12px] font-medium text-[#374151] dark:text-[#d4d4d8]">
                  Assigned for
                </label>
                <Select value={cvAssigneeId} onValueChange={setCvAssigneeId}>
                  <SelectTrigger className="h-9 text-[12.5px]">
                    <SelectValue placeholder="Unassigned" />
                  </SelectTrigger>
                  <SelectContent>
                    {members.map((m) => (
                      <SelectItem key={m.userId} value={m.userId}>
                        {m.user.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <DialogFooter>
              <button
                type="button"
                onClick={() => setConvertMsg(null)}
                className="h-8 rounded-[8px] border border-[#e5e7eb] px-3 text-[12.5px] font-medium text-[#374151]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!cvProjectId || convertTaskMutation.isPending}
                className="h-8 rounded-[8px] bg-[#0b6ef6] px-3.5 text-[12.5px] font-medium text-white hover:bg-[#095bd1] disabled:opacity-50"
              >
                Create task
              </button>
            </DialogFooter>
          </form>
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
