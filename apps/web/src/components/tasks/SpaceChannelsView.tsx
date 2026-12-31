import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  ArrowUpRight01Icon,
  HashtagIcon,
  LockIcon,
  Megaphone01Icon,
  MessageMultiple01Icon,
  PlusSignIcon,
  VolumeHighIcon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import type { ChannelDTO, ChannelKind, MessageDTO, ProjectDTO } from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useE2EE } from "@/hooks/useE2EE";
import { useChannelE2EE } from "@/hooks/useChannelE2EE";
import { getSocket } from "@/lib/socket";
import { cn } from "@/lib/utils";
import { UserAvatar } from "@/components/shared";
import { ChatComposer } from "@/components/chat/ChatComposer";
import { E2EESetupDialog, type E2EEDialogMode } from "@/components/chat/E2EESetupDialog";
import { MessageText } from "@/components/chat/MessageText";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from "@/components/ui/primitives";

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

function channelIcon(ch: ChannelDTO): IconSvgElement {
  if (ch.isPrivate) return LockIcon;
  if (ch.kind === "ANNOUNCEMENT") return Megaphone01Icon;
  if (ch.kind === "FORUM") return MessageMultiple01Icon;
  if (ch.kind === "VOICE") return VolumeHighIcon;
  return HashtagIcon;
}

function formatStamp(iso: string): string {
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

function shortAuthor(author: { username?: string | null; name: string }): string {
  return author.username || author.name.trim().split(/\s+/)[0] || author.name;
}

export function SpaceChannelsView({ project }: { project: ProjectDTO }) {
  const { activeWorkspace, can } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const wid = activeWorkspace?.workspaceId;
  const isPersonal = activeWorkspace?.type === "PERSONAL";

  const [selectedId, setSelectedId] = useState<string>("");
  const [draft, setDraft] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newKind, setNewKind] = useState<ChannelKind>("TEXT");
  const [newPrivate, setNewPrivate] = useState(false);
  const [decryptedMap, setDecryptedMap] = useState<Record<string, string>>({});
  const [e2eeDialog, setE2EEDialog] = useState<E2EEDialogMode>(null);
  const e2ee = useE2EE();
  const endRef = useRef<HTMLDivElement | null>(null);

  const { data: allChannels = [], isLoading: channelsLoading } = useQuery({
    queryKey: ["channels", wid],
    queryFn: () => api.get<ChannelDTO[]>(`/workspaces/${wid}/channels`),
    enabled: Boolean(wid),
  });

  const projectChannels = useMemo(
    () => allChannels.filter((c) => c.type !== "DM" && c.projectId === project.id),
    [allChannels, project.id]
  );

  useEffect(() => {
    if (projectChannels.length === 0) {
      setSelectedId("");
      return;
    }
    if (!projectChannels.some((c) => c.id === selectedId)) {
      setSelectedId(projectChannels[0].id);
    }
  }, [projectChannels, selectedId]);

  const activeChannel =
    projectChannels.find((c) => c.id === selectedId) ?? projectChannels[0] ?? null;

  const channelE2EE = useChannelE2EE(
    activeChannel?.id,
    Boolean(activeChannel),
    e2ee
  );

  const { data: messages = [], isLoading: messagesLoading } = useQuery({
    queryKey: ["messages", wid, activeChannel?.id],
    queryFn: () =>
      api.get<MessageDTO[]>(
        `/workspaces/${wid}/channels/${activeChannel!.id}/messages?limit=100`
      ),
    enabled: Boolean(wid && activeChannel?.id),
  });

  useEffect(() => {
    let active = true;
    if (!activeChannel?.id || e2ee.status !== "ready") {
      setDecryptedMap({});
      return;
    }
    const encRows = messages.filter((m) => m.isEncrypted && m.encryptionIv);
    if (!encRows.length) return;
    (async () => {
      const updates: Record<string, string> = {};
      await Promise.all(
        encRows.map(async (m) => {
          try {
            updates[m.id] = await channelE2EE.decrypt(m);
          } catch {
            updates[m.id] = "Encrypted message (awaiting channel key)";
          }
        })
      );
      if (active) setDecryptedMap((prev) => ({ ...prev, ...updates }));
    })();
    return () => {
      active = false;
    };
  }, [messages, activeChannel?.id, e2ee.status, channelE2EE.epochKeysSize, channelE2EE.decrypt]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "auto" });
  }, [activeChannel?.id, messages.length]);

  useEffect(() => {
    const sock = getSocket();
    if (!sock || !wid || !activeChannel?.id) return;
    const chId = activeChannel.id;
    sock.emit("channel:join", chId);

    const onMessage = (msg: MessageDTO) => {
      if (msg.channelId !== chId) return;
      qc.invalidateQueries({ queryKey: ["messages", wid, chId] });
      qc.invalidateQueries({ queryKey: ["channels", wid] });
    };
    sock.on("chat:message", onMessage);
    sock.on("chat:updated", onMessage);
    sock.on("chat:deleted", onMessage);
    return () => {
      sock.emit("channel:leave", chId);
      sock.off("chat:message", onMessage);
      sock.off("chat:updated", onMessage);
      sock.off("chat:deleted", onMessage);
    };
  }, [wid, activeChannel?.id, qc]);

  const sendMutation = useMutation({
    mutationFn: async (body: string) => {
      if (e2ee.status === "locked") {
        throw new Error("Unlock your encryption key to send messages.");
      }
      if (e2ee.status !== "ready") {
        throw new Error("Initializing end-to-end encryption — try again in a second.");
      }
      const enc = await channelE2EE.encrypt(body);
      return api.post<MessageDTO>(
        `/workspaces/${wid}/channels/${activeChannel!.id}/messages`,
        enc
      );
    },
    onSuccess: () => {
      setDraft("");
      qc.invalidateQueries({ queryKey: ["messages", wid, activeChannel?.id] });
      qc.invalidateQueries({ queryKey: ["channels", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const createChannelMutation = useMutation({
    mutationFn: () =>
      api.post<ChannelDTO>(`/workspaces/${wid}/channels`, {
        name: newName.trim(),
        description: newDesc.trim() || undefined,
        type: "PROJECT",
        kind: isPersonal ? "TEXT" : newKind,
        isPrivate: isPersonal ? false : newPrivate,
        projectId: project.id,
      }),
    onSuccess: (created) => {
      toast.success(`#${created.name} created`);
      setNewName("");
      setNewDesc("");
      setNewKind("TEXT");
      setNewPrivate(false);
      setCreateOpen(false);
      setSelectedId(created.id);
      qc.invalidateQueries({ queryKey: ["channels", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const handleSend = () => {
    const trimmed = draft.trim();
    if (!trimmed || !activeChannel || sendMutation.isPending) return;
    sendMutation.mutate(trimmed);
  };

  return (
    <div className="flex min-h-[520px] flex-col overflow-hidden rounded-[14px] border border-[#e5e7eb] bg-white dark:border-[#232327] dark:bg-[#141418] md:flex-row">
      {/* Slim channel list */}
      <aside className="flex w-full shrink-0 flex-col border-b border-[#eceef1] bg-[#fafafa] dark:border-[#232327] dark:bg-[#111114] md:w-52 md:border-b-0 md:border-r">
        <div className="flex h-11 items-center justify-between border-b border-[#eceef1] px-3 dark:border-[#232327]">
          <span className="text-[12px] font-medium text-[#52525b] dark:text-[#a1a1aa]">
            Space channels
          </span>
          {can("chat:send") && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              title="New space channel"
              className="flex h-6 w-6 items-center justify-center rounded-md text-[#71717a] transition hover:bg-[#efeeec] hover:text-[#0f172a] dark:hover:bg-[#1f1f26] dark:hover:text-white"
            >
              <HIcon icon={PlusSignIcon} size={13} />
            </button>
          )}
        </div>
        <div className="flex-1 space-y-0.5 overflow-y-auto p-2">
          {channelsLoading ? (
            <div className="space-y-1.5 p-1">
              <div className="h-7 animate-pulse rounded-md bg-[#eceef1] dark:bg-[#1c1c22]" />
              <div className="h-7 animate-pulse rounded-md bg-[#eceef1] dark:bg-[#1c1c22]" />
            </div>
          ) : projectChannels.length === 0 ? (
            <div className="px-2 py-4 text-center">
              <p className="text-[11.5px] text-[#8b8f98]">No channels yet</p>
              {can("chat:send") && (
                <button
                  type="button"
                  onClick={() => setCreateOpen(true)}
                  className="mt-2 inline-flex h-7 items-center gap-1 rounded-[7px] border border-[#e5e7eb] bg-white px-2.5 text-[11.5px] font-medium text-[#374151] hover:bg-[#f5f6f8] dark:border-[#27272c] dark:bg-[#17171b] dark:text-[#d4d4d8]"
                >
                  <HIcon icon={PlusSignIcon} size={11} /> Create
                </button>
              )}
            </div>
          ) : (
            projectChannels.map((ch) => {
              const active = ch.id === activeChannel?.id;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setSelectedId(ch.id)}
                  className={cn(
                    "flex h-8 w-full items-center justify-between gap-1.5 rounded-[8px] px-2 text-left text-[12.5px] transition",
                    active
                      ? "bg-[#eae9e7] font-medium text-[#0f172a] dark:bg-[#1d1d21] dark:text-white"
                      : "text-[#52525b] hover:bg-[#efeeec] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:bg-[#17171a]"
                  )}
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <HIcon
                      icon={channelIcon(ch)}
                      size={13}
                      className="shrink-0 text-[#9ca3af]"
                    />
                    <span className="truncate">{ch.name}</span>
                  </span>
                  {Boolean(ch.unreadCount && ch.unreadCount > 0) && !active && (
                    <span className="shrink-0 rounded-full bg-[#111113] px-1.5 py-0.5 text-[9.5px] font-semibold leading-none tabular-nums text-white dark:bg-white dark:text-[#0a0a0a]">
                      {ch.unreadCount}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Live message feed */}
      <div className="flex min-w-0 flex-1 flex-col">
        {activeChannel ? (
          <>
            <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-[#eceef1] px-4 dark:border-[#232327]">
              <div className="flex min-w-0 items-center gap-2">
                <HIcon
                  icon={channelIcon(activeChannel)}
                  size={14}
                  className="shrink-0 text-[#71717a]"
                />
                <span className="truncate text-[13px] font-semibold text-[#0f172a] dark:text-white">
                  {activeChannel.name}
                </span>
                {activeChannel.description && (
                  <span className="hidden truncate text-[12px] text-[#8b8f98] lg:inline">
                    {activeChannel.description}
                  </span>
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
                ) : channelE2EE.ready ? (
                  <span className="hidden items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10.5px] font-medium text-emerald-700 sm:inline-flex dark:bg-emerald-950/40 dark:text-emerald-300">
                    <HIcon icon={LockIcon} size={10.5} />
                    Encrypted
                  </span>
                ) : null}
                <button
                  type="button"
                  onClick={() => navigate(`/app/chat?channel=${activeChannel.id}`)}
                  className="inline-flex h-7 shrink-0 items-center gap-1 rounded-[7px] border border-[#e5e7eb] bg-white px-2.5 text-[11.5px] font-medium text-[#374151] transition hover:bg-[#f5f6f8] dark:border-[#27272c] dark:bg-[#17171b] dark:text-[#e4e4e7]"
                >
                  Open in Channels
                  <HIcon icon={ArrowUpRight01Icon} size={12} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto py-3">
              {messagesLoading ? (
                <div className="space-y-3 px-4 py-4">
                  <div className="h-10 w-2/3 animate-pulse rounded-md bg-[#f1f3f5] dark:bg-[#1d1d22]" />
                  <div className="h-10 w-1/2 animate-pulse rounded-md bg-[#f1f3f5] dark:bg-[#1d1d22]" />
                </div>
              ) : messages.length === 0 ? (
                <div className="flex h-full min-h-[260px] flex-col items-center justify-center px-6 text-center">
                  <p className="text-[13px] font-medium text-[#0f172a] dark:text-white">
                    No messages in #{activeChannel.name} yet
                  </p>
                  <p className="mt-1 text-[12px] text-[#8b8f98]">
                    Start discussing specs, updates, or blockers for {project.name}.
                  </p>
                </div>
              ) : (
                <div className="space-y-0.5">
                  {messages.map((m) =>
                    m.isSystem ? (
                      <div
                        key={m.id}
                        className="px-4 py-1.5 text-[11.5px] text-[#8b8f98]"
                      >
                        {m.body}
                      </div>
                    ) : (
                      <div
                        key={m.id}
                        className="flex items-start gap-2.5 px-4 py-1.5 transition-colors hover:bg-[#f7f7f6] dark:hover:bg-[#1b1b20]"
                      >
                        <div className="mt-0.5 shrink-0">
                          <UserAvatar user={m.author} size="sm" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline gap-2">
                            <span className="text-[12.5px] font-semibold text-[#0f172a] dark:text-white">
                              {shortAuthor(m.author)}
                            </span>
                            <span className="text-[10.5px] text-[#8b8f98]">
                              {formatStamp(m.createdAt)}
                            </span>
                          </div>
                          <div className="mt-0.5 break-words text-[13px] leading-[1.45] text-[#27272a] dark:text-[#e4e4e7]">
                            {m.isEncrypted ? (
                              decryptedMap[m.id] ? (
                                <MessageText body={decryptedMap[m.id]} />
                              ) : (
                                <span className="italic text-[#8b8f98]">
                                  {e2ee.status === "locked"
                                    ? "Unlock encryption to view this message"
                                    : e2ee.status === "loading" || e2ee.status === "missing"
                                    ? "Initializing encryption..."
                                    : "Decrypting..."}
                                </span>
                              )
                            ) : (
                              <MessageText body={m.body} />
                            )}
                            {m.editedAt && (
                              <span className="ml-1.5 text-[10px] text-[#8b8f98]">
                                (edited)
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    )
                  )}
                  <div ref={endRef} />
                </div>
              )}
            </div>

            {can("chat:send") && (
              <div className="shrink-0 border-t border-[#eceef1] px-3 py-2.5 dark:border-[#232327]">
                <ChatComposer
                  value={draft}
                  onChange={setDraft}
                  onSubmit={handleSend}
                  placeholder={`Message #${activeChannel.name}`}
                  disabled={sendMutation.isPending}
                />
              </div>
            )}
          </>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-[10px] border border-[#e5e7eb] bg-[#fafafa] text-[#71717a] dark:border-[#27272c] dark:bg-[#17171b]">
              <HIcon icon={HashtagIcon} size={18} />
            </div>
            <p className="text-[13.5px] font-semibold text-[#0f172a] dark:text-white">
              No channels linked to this space
            </p>
            <p className="mt-1 max-w-sm text-[12px] text-[#8b8f98]">
              Create a channel to keep updates, decisions, and discussions inside {project.name}.
            </p>
            {can("chat:send") && (
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="mt-4 inline-flex h-8 items-center gap-1.5 rounded-full bg-[#0b6ef6] px-4 text-[12px] font-medium text-white hover:bg-[#095bd1]"
              >
                <HIcon icon={PlusSignIcon} size={13} /> New channel
              </button>
            )}
          </div>
        )}
      </div>

      {/* Create Space Channel Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="border-[#e5e7eb] shadow-none">
          <DialogHeader>
            <DialogTitle>New channel in {project.name}</DialogTitle>
            <DialogDescription>
              Linked directly to this space and visible under its Channels tab.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (newName.trim()) createChannelMutation.mutate();
            }}
            className="space-y-3"
          >
            <div>
              <Label>Channel name</Label>
              <Input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="design-critique"
                className="mt-1.5"
                required
              />
            </div>
            <div>
              <Label>Description (optional)</Label>
              <Input
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Specs, reviews, and feedback."
                className="mt-1.5"
              />
            </div>
            {!isPersonal && (
              <>
                <div>
                  <Label>Channel type</Label>
                  <Select value={newKind} onValueChange={(v) => setNewKind(v as ChannelKind)}>
                    <SelectTrigger className="mt-1.5">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="TEXT">Text</SelectItem>
                      <SelectItem value="ANNOUNCEMENT">Announcement</SelectItem>
                      <SelectItem value="FORUM">Forum</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center justify-between rounded-[10px] border border-[#eceef1] bg-[#f9f9f8] px-3 py-2 dark:border-[#232327] dark:bg-[#16161b]">
                  <div className="flex items-center gap-2">
                    <HIcon icon={LockIcon} size={14} className="text-[#71717a]" />
                    <div>
                      <p className="text-[12.5px] font-medium text-[#0f172a] dark:text-white">
                        Private channel
                      </p>
                      <p className="text-[11px] text-[#8b8f98]">
                        Only invited members can view it
                      </p>
                    </div>
                  </div>
                  <Switch checked={newPrivate} onCheckedChange={setNewPrivate} />
                </div>
              </>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={createChannelMutation.isPending}
                className="bg-[#0b6ef6] text-white hover:bg-[#095bd1]"
              >
                {createChannelMutation.isPending ? "Creating..." : "Create channel"}
              </Button>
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
