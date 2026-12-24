import { useEffect, useRef, useState } from "react";
import { useOutletContext, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  HiOutlineArrowTopRightOnSquare,
  HiOutlineHashtag,
  HiOutlinePaperAirplane,
  HiOutlinePlus,
} from "react-icons/hi2";
import { toast } from "sonner";
import type { ChannelDTO, MessageDTO, ProjectDTO } from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { getSocket } from "@/lib/socket";
import { timeAgo } from "@/lib/utils";
import type { OutletContextValue } from "@/components/layout/AppShell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { UserAvatar } from "@/components/shared";

const EMOJIS = ["👍", "🚀", "❤️", "👀", "✅"];

export function ChatPage() {
  const { activeWorkspace, onlineUserIds, can } = useAuth();
  const { openTask } = useOutletContext<OutletContextValue>();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const wid = activeWorkspace?.workspaceId;
  const endRef = useRef<HTMLDivElement | null>(null);

  const [text, setText] = useState("");
  const [typingUser, setTypingUser] = useState<string | null>(null);
  const [newChOpen, setNewChOpen] = useState(false);
  const [chName, setChName] = useState("");

  const { data: channels = [] } = useQuery({
    queryKey: ["channels", wid],
    queryFn: () => api.get<ChannelDTO[]>(`/workspaces/${wid}/channels`),
    enabled: Boolean(wid),
  });

  const { data: projects = [] } = useQuery({
    queryKey: ["projects", wid],
    queryFn: () => api.get<ProjectDTO[]>(`/workspaces/${wid}/projects`),
    enabled: Boolean(wid),
  });

  const activeChannelId = params.get("channel") || channels[0]?.id || "";
  const activeChannel = channels.find((c) => c.id === activeChannelId) ?? null;

  const { data: messages = [] } = useQuery({
    queryKey: ["messages", wid, activeChannelId],
    queryFn: () =>
      api.get<MessageDTO[]>(`/workspaces/${wid}/channels/${activeChannelId}/messages`),
    enabled: Boolean(wid && activeChannelId),
  });

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, activeChannelId]);

  useEffect(() => {
    const sock = getSocket();
    if (!sock || !activeChannelId) return;
    sock.emit("chat:join", activeChannelId);

    const onMsg = (m: MessageDTO) => {
      if (m.channelId === activeChannelId) {
        qc.invalidateQueries({ queryKey: ["messages", wid, activeChannelId] });
      }
      qc.invalidateQueries({ queryKey: ["channels", wid] });
    };
    const onReact = () => {
      qc.invalidateQueries({ queryKey: ["messages", wid, activeChannelId] });
    };
    const onTyping = (d: { channelId: string; userName: string; isTyping: boolean }) => {
      if (d.channelId === activeChannelId) {
        setTypingUser(d.isTyping ? d.userName : null);
      }
    };

    sock.on("chat:message", onMsg);
    sock.on("chat:reaction", onReact);
    sock.on("chat:typing", onTyping);

    return () => {
      sock.emit("chat:leave", activeChannelId);
      sock.off("chat:message", onMsg);
      sock.off("chat:reaction", onReact);
      sock.off("chat:typing", onTyping);
    };
  }, [wid, activeChannelId, qc]);

  const sendMutation = useMutation({
    mutationFn: (body: string) =>
      api.post(`/workspaces/${wid}/channels/${activeChannelId}/messages`, { body }),
    onSuccess: () => {
      setText("");
      qc.invalidateQueries({ queryKey: ["messages", wid, activeChannelId] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const reactMutation = useMutation({
    mutationFn: ({ mid, emoji }: { mid: string; emoji: string }) =>
      api.post(`/workspaces/${wid}/messages/${mid}/react`, { emoji }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["messages", wid, activeChannelId] }),
  });

  const convertTaskMutation = useMutation({
    mutationFn: (mid: string) =>
      api.post(`/workspaces/${wid}/messages/${mid}/convert-task`, {
        projectId: activeChannel?.projectId || projects[0]?.id,
      }),
    onSuccess: () => {
      toast.success("Converted chat message into a tracked task!");
      qc.invalidateQueries({ queryKey: ["messages", wid, activeChannelId] });
      qc.invalidateQueries({ queryKey: ["tasks", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const createChMutation = useMutation({
    mutationFn: () =>
      api.post<ChannelDTO>(`/workspaces/${wid}/channels`, {
        name: chName.trim(),
        type: "PUBLIC",
      }),
    onSuccess: (created) => {
      toast.success(`#${created.name} created`);
      setChName("");
      setNewChOpen(false);
      qc.invalidateQueries({ queryKey: ["channels", wid] });
      setParams({ channel: created.id });
    },
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Team Chat</h1>
          <p className="text-sm text-muted-foreground">
            Real-time Socket.IO channels linked directly to projects and tasks.
          </p>
        </div>
        <Badge variant="success">{onlineUserIds.length} online</Badge>
      </div>

      <div className="grid h-[calc(100vh-220px)] min-h-[500px] gap-4 lg:grid-cols-12">
        {/* Channels Sidebar */}
        <Card className="flex flex-col p-3 lg:col-span-3 overflow-y-auto">
          <div className="mb-2 flex items-center justify-between px-2">
            <span className="text-xs font-semibold uppercase text-muted-foreground">Channels</span>
            {can("chat:send") && (
              <button
                onClick={() => setNewChOpen(true)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-primary"
              >
                <HiOutlinePlus className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="space-y-1">
            {channels.map((ch) => (
              <button
                key={ch.id}
                onClick={() => setParams({ channel: ch.id })}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm transition ${
                  ch.id === activeChannelId
                    ? "bg-primary/10 font-semibold text-primary"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <HiOutlineHashtag className="h-4 w-4 shrink-0" />
                  {ch.name}
                </span>
                <span className="text-[10px]">{ch.messageCount}</span>
              </button>
            ))}
          </div>
        </Card>

        {/* Message Feed */}
        <Card className="flex flex-col overflow-hidden lg:col-span-9">
          <div className="flex items-center justify-between border-b px-5 py-3.5">
            <div>
              <h2 className="flex items-center gap-1.5 text-sm font-bold">
                <HiOutlineHashtag className="h-4 w-4 text-primary" />
                {activeChannel?.name || "Select channel"}
              </h2>
              <p className="text-xs text-muted-foreground">
                {activeChannel?.description || "Workspace discussion"}
              </p>
            </div>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            {messages.map((m) => (
              <div key={m.id} className="group flex items-start gap-3">
                <UserAvatar
                  user={m.author}
                  size="sm"
                  online={onlineUserIds.includes(m.author.id)}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold">{m.author.name}</span>
                    <span className="text-[11px] text-muted-foreground">{timeAgo(m.createdAt)}</span>
                    {m.isSystem && <Badge variant="outline">System</Badge>}
                  </div>
                  <p className="mt-0.5 whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">
                    {m.body}
                  </p>
                  {m.linkedTask && (
                    <button
                      onClick={() => openTask(m.linkedTask!.id)}
                      className="mt-2 inline-flex items-center gap-2 rounded-xl border border-primary/25 bg-primary/5 px-3 py-1.5 text-xs font-medium text-primary hover:bg-primary/10"
                    >
                      <HiOutlineArrowTopRightOnSquare className="h-3.5 w-3.5" />
                      {m.linkedTask.code}: {m.linkedTask.title}
                    </button>
                  )}
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    {Object.entries(m.reactions || {}).map(([emoji, users]) => (
                      <button
                        key={emoji}
                        onClick={() => reactMutation.mutate({ mid: m.id, emoji })}
                        className="rounded-full border bg-canvas px-2 py-0.5 text-xs hover:border-primary"
                      >
                        {emoji} {users.length}
                      </button>
                    ))}
                    <div className="hidden items-center gap-1 group-hover:flex">
                      {EMOJIS.map((emoji) => (
                        <button
                          key={emoji}
                          onClick={() => reactMutation.mutate({ mid: m.id, emoji })}
                          className="rounded px-1 text-xs hover:bg-muted"
                        >
                          {emoji}
                        </button>
                      ))}
                      {can("tasks:create") && !m.linkedTask && projects.length > 0 && (
                        <button
                          onClick={() => convertTaskMutation.mutate(m.id)}
                          className="ml-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold text-primary hover:bg-primary/10"
                        >
                          + Convert to Task
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))}
            <div ref={endRef} />
          </div>

          <div className="border-t p-3">
            {typingUser && (
              <p className="mb-1.5 px-2 text-[11px] italic text-muted-foreground">
                {typingUser} is typing...
              </p>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!text.trim() || !activeChannelId) return;
                sendMutation.mutate(text.trim());
              }}
              className="flex gap-2"
            >
              <Input
                value={text}
                disabled={!can("chat:send") || !activeChannelId}
                onChange={(e) => {
                  setText(e.target.value);
                  getSocket()?.emit("chat:typing", {
                    channelId: activeChannelId,
                    isTyping: e.target.value.length > 0,
                  });
                }}
                placeholder={
                  activeChannel ? `Message #${activeChannel.name}...` : "Pick a channel"
                }
              />
              <Button type="submit" disabled={!can("chat:send") || sendMutation.isPending}>
                <HiOutlinePaperAirplane className="h-4 w-4" />
                Send
              </Button>
            </form>
          </div>
        </Card>
      </div>

      <Dialog open={newChOpen} onOpenChange={setNewChOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Channel</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (chName.trim()) createChMutation.mutate();
            }}
            className="space-y-3"
          >
            <div>
              <Label>Channel name</Label>
              <Input
                value={chName}
                onChange={(e) => setChName(e.target.value)}
                placeholder="e.g. sprint-planning"
                className="mt-1.5"
                required
              />
            </div>
            <DialogFooter>
              <Button type="submit">Create</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
