import { useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  HiOutlineArrowRightCircle,
  HiOutlineCalendarDays,
  HiOutlineCheckCircle,
  HiOutlinePlus,
  HiOutlineVideoCamera,
} from "react-icons/hi2";
import { toast } from "sonner";
import type { MeetingDTO, ProjectDTO, WorkspaceMemberDTO } from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { getSocket } from "@/lib/socket";
import { formatDateTime } from "@/lib/utils";
import type { OutletContextValue } from "@/components/layout/AppShell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label, Textarea } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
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
} from "@/components/ui/primitives";
import { AvatarStack, EmptyState, UserAvatar } from "@/components/shared";

export function MeetingsPage() {
  const { activeWorkspace, can } = useAuth();
  const { openTask } = useOutletContext<OutletContextValue>();
  const qc = useQueryClient();
  const wid = activeWorkspace?.workspaceId;

  const [createOpen, setCreateOpen] = useState(false);
  const [activeRoom, setActiveRoom] = useState<MeetingDTO | null>(null);
  const [roomPeers, setRoomPeers] = useState<{ socketId: string; name: string; avatarColor: string }[]>([]);
  const [notesDraft, setNotesDraft] = useState("");
  const [actionTitle, setActionTitle] = useState("");
  const [actionAssignee, setActionAssignee] = useState("");
  const [targetProjectId, setTargetProjectId] = useState("");

  // Create form
  const [title, setTitle] = useState("");
  const [agenda, setAgenda] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [time, setTime] = useState("15:00");
  const [projectId, setProjectId] = useState("");

  const { data: meetings = [] } = useQuery({
    queryKey: ["meetings", wid],
    queryFn: () => api.get<MeetingDTO[]>(`/workspaces/${wid}/meetings`),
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
    enabled: Boolean(wid),
  });

  useEffect(() => {
    if (!targetProjectId && projects[0]) setTargetProjectId(projects[0].id);
  }, [projects, targetProjectId]);

  useEffect(() => {
    const sock = getSocket();
    if (!sock || !activeRoom) return;
    sock.emit("meeting:join", activeRoom.roomCode);

    const onParts = (d: {
      roomCode: string;
      participants: { socketId: string; name: string; avatarColor: string }[];
    }) => {
      if (d.roomCode === activeRoom.roomCode) setRoomPeers(d.participants);
    };
    const onNotes = (d: { roomCode: string; notes: string }) => {
      if (d.roomCode === activeRoom.roomCode) setNotesDraft(d.notes);
    };

    sock.on("meeting:participants", onParts);
    sock.on("meeting:notes:update", onNotes);

    return () => {
      sock.emit("meeting:leave", activeRoom.roomCode);
      sock.off("meeting:participants", onParts);
      sock.off("meeting:notes:update", onNotes);
    };
  }, [activeRoom]);

  const createMutation = useMutation({
    mutationFn: () => {
      const start = new Date(`${date}T${time}:00`);
      const end = new Date(start.getTime() + 45 * 60 * 1000);
      return api.post<MeetingDTO>(`/workspaces/${wid}/meetings`, {
        title: title.trim(),
        agenda: agenda.trim() || undefined,
        startTime: start.toISOString(),
        endTime: end.toISOString(),
        projectId: projectId || null,
        participantIds: members.map((m) => m.userId),
      });
    },
    onSuccess: () => {
      toast.success("Meeting scheduled & invites sent to Inbox!");
      setTitle("");
      setAgenda("");
      setCreateOpen(false);
      qc.invalidateQueries({ queryKey: ["meetings", wid] });
      qc.invalidateQueries({ queryKey: ["calendar", wid] });
      qc.invalidateQueries({ queryKey: ["dashboard", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const saveNotesMutation = useMutation({
    mutationFn: () =>
      api.patch<MeetingDTO>(`/workspaces/${wid}/meetings/${activeRoom!.id}`, {
        notes: notesDraft,
      }),
    onSuccess: (updated) => {
      setActiveRoom(updated);
      toast.success("Meeting notes saved");
      qc.invalidateQueries({ queryKey: ["meetings", wid] });
    },
  });

  const addActionMutation = useMutation({
    mutationFn: () =>
      api.post(`/workspaces/${wid}/meetings/${activeRoom!.id}/action-items`, {
        title: actionTitle.trim(),
        assigneeId: actionAssignee || null,
      }),
    onSuccess: async () => {
      setActionTitle("");
      const fresh = await api.get<MeetingDTO>(`/workspaces/${wid}/meetings/${activeRoom!.id}`);
      setActiveRoom(fresh);
      qc.invalidateQueries({ queryKey: ["meetings", wid] });
    },
  });

  const convertActionMutation = useMutation({
    mutationFn: (aid: string) =>
      api.post(`/workspaces/${wid}/meetings/${activeRoom!.id}/action-items/${aid}/convert-task`, {
        projectId: activeRoom?.project?.id || targetProjectId || projects[0]?.id,
        priority: "MEDIUM",
      }),
    onSuccess: async () => {
      toast.success("Action item converted to task & assigned!");
      const fresh = await api.get<MeetingDTO>(`/workspaces/${wid}/meetings/${activeRoom!.id}`);
      setActiveRoom(fresh);
      qc.invalidateQueries({ queryKey: ["meetings", wid] });
      qc.invalidateQueries({ queryKey: ["tasks", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Meetings & Sync Rooms</h1>
          <p className="text-sm text-muted-foreground">
            WebRTC signaling rooms with live collaborative notes and 1-click action-item-to-task conversion.
          </p>
        </div>
        {can("meetings:create") && (
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <HiOutlinePlus className="h-4 w-4" />
            Schedule Meeting
          </Button>
        )}
      </div>

      {/* Active Meeting Room */}
      {activeRoom && (
        <Card className="border-primary/40 p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
            <div>
              <div className="flex items-center gap-2">
                <Badge variant="success">LIVE ROOM</Badge>
                <h2 className="text-lg font-bold">{activeRoom.title}</h2>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Room Code: <span className="font-mono">{activeRoom.roomCode}</span> ·{" "}
                {roomPeers.length || 1} connected (Socket.IO WebRTC signaling active)
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={() => setActiveRoom(null)}>
              Leave Room
            </Button>
          </div>

          <div className="grid gap-5 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              {/* Peer tiles */}
              <div className="grid grid-cols-2 gap-3 rounded-2xl bg-brand-900 p-4 text-white sm:grid-cols-3">
                {(roomPeers.length ? roomPeers : [{ socketId: "self", name: "You", avatarColor: "#1D63ED" }]).map(
                  (p) => (
                    <div
                      key={p.socketId}
                      className="flex flex-col items-center justify-center rounded-xl bg-white/10 py-6"
                    >
                      <UserAvatar user={{ name: p.name, avatarColor: p.avatarColor }} size="lg" />
                      <span className="mt-2 text-xs font-medium">{p.name}</span>
                    </div>
                  )
                )}
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <Label>Live Collaborative Notes</Label>
                  <Button size="sm" variant="secondary" onClick={() => saveNotesMutation.mutate()}>
                    Save Notes
                  </Button>
                </div>
                <Textarea
                  value={notesDraft}
                  onChange={(e) => {
                    setNotesDraft(e.target.value);
                    getSocket()?.emit("meeting:notes:update", {
                      roomCode: activeRoom.roomCode,
                      notes: e.target.value,
                    });
                  }}
                  placeholder="Decisions, key takeaways, open questions..."
                  className="min-h-[140px]"
                />
              </div>
            </div>

            {/* Action Items -> Tasks */}
            <div className="space-y-3 lg:col-span-5">
              <h3 className="text-sm font-bold">Action Items → Tasks</h3>
              <div className="space-y-2">
                {activeRoom.actionItems.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-start justify-between gap-2 rounded-xl border bg-canvas/60 p-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold">{a.title}</p>
                      <p className="text-muted-foreground">
                        Owner: {a.assignee?.name || "Unassigned"}
                      </p>
                    </div>
                    {a.taskId ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-emerald-600"
                        onClick={() => openTask(a.taskId!)}
                      >
                        <HiOutlineCheckCircle className="h-4 w-4" />
                        {a.taskCode || "Task"}
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => convertActionMutation.mutate(a.id)}
                        disabled={!projects.length}
                      >
                        <HiOutlineArrowRightCircle className="h-3.5 w-3.5" />
                        To Task
                      </Button>
                    )}
                  </div>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (actionTitle.trim()) addActionMutation.mutate();
                }}
                className="space-y-2 border-t pt-3"
              >
                <Input
                  value={actionTitle}
                  onChange={(e) => setActionTitle(e.target.value)}
                  placeholder="Add action item..."
                />
                <div className="flex gap-2">
                  <Select value={actionAssignee} onValueChange={setActionAssignee}>
                    <SelectTrigger className="h-9">
                      <SelectValue placeholder="Assign owner..." />
                    </SelectTrigger>
                    <SelectContent>
                      {members.map((m) => (
                        <SelectItem key={m.userId} value={m.userId}>
                          {m.user.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button type="submit" size="sm" className="h-9">Add</Button>
                </div>
              </form>
            </div>
          </div>
        </Card>
      )}

      {/* Meetings Grid */}
      {meetings.length === 0 ? (
        <EmptyState
          icon={<HiOutlineVideoCamera />}
          title="No meetings scheduled"
          description="Schedule a sprint sync, design critique, or 1:1 with agenda and live notes."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {meetings.map((m) => (
            <Card key={m.id} className="p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <Badge variant={m.status === "LIVE" ? "success" : "indigo"}>
                    {m.status}
                  </Badge>
                  <h3 className="mt-2 text-base font-bold">{m.title}</h3>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <HiOutlineCalendarDays className="h-3.5 w-3.5" />
                    {formatDateTime(m.startTime)}
                  </p>
                </div>
                <Button
                  size="sm"
                  onClick={() => {
                    setActiveRoom(m);
                    setNotesDraft(m.notes || "");
                  }}
                >
                  <HiOutlineVideoCamera className="h-4 w-4" />
                  Join Room
                </Button>
              </div>
              {m.agenda && (
                <p className="whitespace-pre-line rounded-xl bg-canvas p-3 text-xs text-muted-foreground">
                  {m.agenda}
                </p>
              )}
              <div className="flex items-center justify-between pt-2">
                <AvatarStack users={m.participants.map((p) => p.user)} max={5} />
                <span className="text-xs text-muted-foreground">
                  {m.actionItems.length} action item(s)
                </span>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Schedule Meeting</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (title.trim()) createMutation.mutate();
            }}
            className="space-y-3.5"
          >
            <div>
              <Label>Meeting Title</Label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Weekly Sprint Planning"
                className="mt-1.5"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Date</Label>
                <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1.5" />
              </div>
              <div>
                <Label>Time</Label>
                <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="mt-1.5" />
              </div>
            </div>
            <div>
              <Label>Linked Project</Label>
              <Select value={projectId} onValueChange={setProjectId}>
                <SelectTrigger className="mt-1.5">
                  <SelectValue placeholder="Optional" />
                </SelectTrigger>
                <SelectContent>
                  {projects.map((p) => (
                    <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Agenda</Label>
              <Textarea
                value={agenda}
                onChange={(e) => setAgenda(e.target.value)}
                placeholder="1. Review blockers..."
                className="mt-1.5"
              />
            </div>
            <DialogFooter>
              <Button type="submit" disabled={createMutation.isPending}>Schedule & Invite</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
