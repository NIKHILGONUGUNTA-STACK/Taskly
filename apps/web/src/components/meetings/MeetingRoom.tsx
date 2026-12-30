import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  CallEnd02Icon,
  CheckmarkCircle02Icon,
  ComputerIcon,
  CopyLinkIcon,
  Delete01Icon,
  File01Icon,
  LockIcon,
  Mail01Icon,
  Maximize01Icon,
  Message01Icon,
  Mic01Icon,
  MicOff01Icon,
  Minimize01Icon,
  MoreHorizontalCircle01Icon,
  PlusSignIcon,
  SentIcon,
  Share08Icon,
  Shield01Icon,
  SmileIcon,
  Tick02Icon,
  UserGroupIcon,
  UserRemove01Icon,
  Video01Icon,
  VideoOffIcon,
  WavingHand01Icon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import type {
  MeetingDTO,
  ProjectDTO,
  TaskPriority,
  WorkspaceMemberDTO,
} from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { connectSocket, getSocket } from "@/lib/socket";
import { cn } from "@/lib/utils";
import type { OutletContextValue } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from "@/components/ui/primitives";

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
};

const REACTIONS = ["👍", "❤️", "👏", "😂", "🎉", "🔥"];

interface RemoteParticipant {
  socketId: string;
  userId: string;
  name: string;
  avatarColor: string;
  isHost?: boolean;
}

interface WaitingGuest {
  socketId: string;
  userId: string;
  name: string;
  avatarColor: string;
  requestedAt: string;
}

interface HostState {
  organizerId: string;
  locked: boolean;
  allowChat: boolean;
  allowScreenShare: boolean;
  allowMic: boolean;
}

interface MediaState {
  micOn: boolean;
  camOn: boolean;
  sharing?: boolean;
}

interface InCallChat {
  id: string;
  userId: string;
  userName: string;
  avatarColor: string;
  text: string;
  createdAt: string;
}

interface FloatingReaction {
  id: string;
  userName: string;
  emoji: string;
}

function HIcon({
  icon,
  size = 16,
  className,
}: {
  icon: IconSvgElement;
  size?: number;
  className?: string;
}) {
  return <HugeiconsIcon icon={icon} size={size} strokeWidth={1.7} className={className} />;
}

function formatTimer(secs: number): string {
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${String(h).padStart(2, "0")}:${mm}:${ss}` : `${mm}:${ss}`;
}

function VideoStream({
  stream,
  muted = false,
  mirror = false,
  className,
}: {
  stream: MediaStream | null;
  muted?: boolean;
  mirror?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
  }, [stream]);

  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted={muted}
      className={cn(
        "h-full w-full object-cover",
        mirror && "scale-x-[-1]",
        className
      )}
    />
  );
}

export function MeetingRoom({
  meeting,
  projects,
  wsMembers = [],
  onLeave,
}: {
  meeting: MeetingDTO;
  projects: ProjectDTO[];
  wsMembers?: WorkspaceMemberDTO[];
  onLeave: () => void;
}) {
  const { activeWorkspace, user, can } = useAuth();
  const { setSidebarOpen, sidebarOpen } = useOutletContext<OutletContextValue>();
  const qc = useQueryClient();
  const wid = activeWorkspace?.workspaceId;
  const roomCode = meeting.roomCode;
  const isHost = meeting.organizer.id === user?.id;
  const sidebarWasOpenRef = useRef(sidebarOpen);

  // Stage: prejoin -> waiting (if uninvited) -> admitted live room
  const [joined, setJoined] = useState(false);
  const [admissionState, setAdmissionState] = useState<"idle" | "waiting" | "admitted">("idle");
  const [waitingList, setWaitingList] = useState<WaitingGuest[]>([]);
  const [hostState, setHostState] = useState<HostState>({
    organizerId: meeting.organizer.id,
    locked: false,
    allowChat: true,
    allowScreenShare: true,
    allowMic: true,
  });
  const [inviteUid, setInviteUid] = useState("");
  const [pinnedSocketId, setPinnedSocketId] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [micDevices, setMicDevices] = useState<MediaDeviceInfo[]>([]);
  const [camDevices, setCamDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedMicId, setSelectedMicId] = useState<string>("");
  const [selectedCamId, setSelectedCamId] = useState<string>("");
  const roomContainerRef = useRef<HTMLDivElement | null>(null);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [sharing, setSharing] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [deviceWarning, setDeviceWarning] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);

  const [participants, setParticipants] = useState<RemoteParticipant[]>([]);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [mediaStates, setMediaStates] = useState<Record<string, MediaState>>({});
  const [raisedHands, setRaisedHands] = useState<Record<string, boolean>>({});
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const [chatList, setChatList] = useState<InCallChat[]>([]);
  const [chatDraft, setChatDraft] = useState("");
  const [sideTab, setSideTab] = useState<"chat" | "people" | "notes" | null>(null);

  const [notes, setNotes] = useState(meeting.notes || "");
  const [notesUpdatedBy, setNotesUpdatedBy] = useState<string | null>(null);
  const [actionTitle, setActionTitle] = useState("");
  const [convertProjectId, setConvertProjectId] = useState(
    meeting.project?.id || projects[0]?.id || ""
  );
  const [convertPriority, setConvertPriority] = useState<TaskPriority>("MEDIUM");

  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const [localPreviewStream, setLocalPreviewStream] = useState<MediaStream | null>(null);
  const [screenPreviewStream, setScreenPreviewStream] = useState<MediaStream | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setNotes(meeting.notes || "");
  }, [meeting.id, meeting.notes]);

  // Initialize local camera/mic gracefully for pre-join & call
  useEffect(() => {
    let cancelled = false;
    async function initMedia() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setDeviceWarning("Camera/mic not supported in this browser.");
        setMicOn(false);
        setCamOn(false);
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: true,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        localStreamRef.current = stream;
        setLocalPreviewStream(stream);
        const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        setMicDevices(devices.filter((d) => d.kind === "audioinput"));
        setCamDevices(devices.filter((d) => d.kind === "videoinput"));
      } catch {
        try {
          const audioOnly = await navigator.mediaDevices.getUserMedia({
            audio: true,
          });
          if (cancelled) {
            audioOnly.getTracks().forEach((t) => t.stop());
            return;
          }
          localStreamRef.current = audioOnly;
          setLocalPreviewStream(audioOnly);
          setCamOn(false);
          setDeviceWarning("Camera unavailable — joining with audio only.");
        } catch {
          setMicOn(false);
          setCamOn(false);
          setDeviceWarning("No mic/camera permission — joining as listener.");
        }
      }
    }
    void initMedia();

    return () => {
      cancelled = true;
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
      screenStreamRef.current = null;
      peersRef.current.forEach((pc) => pc.close());
      peersRef.current.clear();
      audioCtxRef.current?.close().catch(() => {});
    };
  }, []);

  // Live mic level meter
  useEffect(() => {
    if (!localPreviewStream || !micOn) {
      setAudioLevel(0);
      return;
    }
    const audioTrack = localPreviewStream.getAudioTracks()[0];
    if (!audioTrack) return;
    let raf = 0;
    try {
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      const src = ctx.createMediaStreamSource(new MediaStream([audioTrack]));
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteFrequencyData(data);
        const avg = data.reduce((a, b) => a + b, 0) / data.length;
        setAudioLevel(Math.min(1, avg / 65));
        raf = window.requestAnimationFrame(tick);
      };
      raf = window.requestAnimationFrame(tick);
      return () => {
        window.cancelAnimationFrame(raf);
        ctx.close().catch(() => {});
      };
    } catch {
      return;
    }
  }, [localPreviewStream, micOn]);

  // Call elapsed timer
  useEffect(() => {
    if (!joined) return;
    const t = window.setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [joined]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatList.length, sideTab]);

  const broadcastMediaState = useCallback(
    (nextMic: boolean, nextCam: boolean, nextShare: boolean) => {
      const sock = getSocket();
      if (sock && joined) {
        sock.emit("meeting:media-state", {
          roomCode,
          micOn: nextMic,
          camOn: nextCam,
          sharing: nextShare,
        });
      }
    },
    [joined, roomCode]
  );

  const toggleMic = () => {
    const next = !micOn;
    setMicOn(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
    broadcastMediaState(next, camOn, sharing);
  };

  const toggleCam = () => {
    const next = !camOn;
    setCamOn(next);
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = next;
    });
    broadcastMediaState(micOn, next, sharing);
  };

  const replaceOutgoingVideoTrack = async (track: MediaStreamTrack | null) => {
    for (const pc of peersRef.current.values()) {
      const sender = pc.getSenders().find((s) => s.track?.kind === "video");
      if (sender) {
        await sender.replaceTrack(track).catch(() => {});
      } else if (track && localStreamRef.current) {
        pc.addTrack(track, localStreamRef.current);
      }
    }
  };

  const stopScreenShare = useCallback(async () => {
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    setScreenPreviewStream(null);
    setSharing(false);
    const camTrack = localStreamRef.current?.getVideoTracks()[0] ?? null;
    await replaceOutgoingVideoTrack(camTrack);
    broadcastMediaState(micOn, camOn, false);
  }, [micOn, camOn, broadcastMediaState]);

  const toggleScreenShare = async () => {
    if (sharing) {
      await stopScreenShare();
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      toast.error("Screen sharing is not supported in this browser.");
      return;
    }
    try {
      const ds = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      const track = ds.getVideoTracks()[0];
      if (!track) return;
      screenStreamRef.current = ds;
      setScreenPreviewStream(ds);
      setSharing(true);
      await replaceOutgoingVideoTrack(track);
      broadcastMediaState(micOn, camOn, true);
      track.onended = () => {
        void stopScreenShare();
      };
    } catch {
      // User cancelled share picker
    }
  };

  const createPeer = useCallback(
    (peerSocketId: string, sock: NonNullable<ReturnType<typeof getSocket>>) => {
      const existing = peersRef.current.get(peerSocketId);
      if (existing) return existing;

      const pc = new RTCPeerConnection(ICE_SERVERS);
      peersRef.current.set(peerSocketId, pc);

      const stream = localStreamRef.current;
      if (stream) {
        for (const track of stream.getTracks()) {
          if (track.kind === "video" && screenStreamRef.current?.getVideoTracks()[0]) {
            pc.addTrack(screenStreamRef.current.getVideoTracks()[0], stream);
          } else {
            pc.addTrack(track, stream);
          }
        }
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          sock.emit("webrtc:ice", {
            toSocketId: peerSocketId,
            candidate: ev.candidate,
            roomCode,
          });
        }
      };

      pc.ontrack = (ev) => {
        const remoteStream = ev.streams[0];
        if (!remoteStream) return;
        setRemoteStreams((prev) => ({ ...prev, [peerSocketId]: remoteStream }));
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "failed" || pc.connectionState === "closed") {
          setRemoteStreams((prev) => {
            const copy = { ...prev };
            delete copy[peerSocketId];
            return copy;
          });
        }
      };

      return pc;
    },
    [roomCode]
  );

  // Join Socket.IO room & wire WebRTC + live meeting events
  useEffect(() => {
    if (!joined) return;
    const sock = getSocket() || connectSocket();
    if (!sock) return;

    sock.emit("meeting:join", roomCode);
    sock.emit("meeting:media-state", { roomCode, micOn, camOn, sharing });

    const onParticipants = async (payload: {
      roomCode: string;
      participants: RemoteParticipant[];
    }) => {
      if (payload.roomCode !== roomCode) return;
      setParticipants(payload.participants);

      const myId = sock.id;
      const activeIds = new Set(payload.participants.map((p) => p.socketId));
      // Prune disconnected peers
      for (const [sid, pc] of peersRef.current.entries()) {
        if (!activeIds.has(sid)) {
          pc.close();
          peersRef.current.delete(sid);
          setRemoteStreams((prev) => {
            const next = { ...prev };
            delete next[sid];
            return next;
          });
        }
      }

      if (!myId) return;
      for (const p of payload.participants) {
        if (p.socketId === myId) continue;
        if (!peersRef.current.has(p.socketId) && myId < p.socketId) {
          const pc = createPeer(p.socketId, sock);
          try {
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            sock.emit("webrtc:offer", {
              toSocketId: p.socketId,
              sdp: offer,
              roomCode,
            });
          } catch {
            // Non-fatal offer error
          }
        }
      }
    };

    const onOffer = async (payload: {
      fromSocketId: string;
      sdp: RTCSessionDescriptionInit;
      roomCode: string;
    }) => {
      if (payload.roomCode !== roomCode) return;
      const pc = createPeer(payload.fromSocketId, sock);
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        sock.emit("webrtc:answer", {
          toSocketId: payload.fromSocketId,
          sdp: answer,
          roomCode,
        });
      } catch {
        // Ignore stale offer
      }
    };

    const onAnswer = async (payload: {
      fromSocketId: string;
      sdp: RTCSessionDescriptionInit;
      roomCode: string;
    }) => {
      if (payload.roomCode !== roomCode) return;
      const pc = peersRef.current.get(payload.fromSocketId);
      if (!pc) return;
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
      } catch {
        // Ignore stale answer
      }
    };

    const onIce = async (payload: {
      fromSocketId: string;
      candidate: RTCIceCandidateInit;
      roomCode: string;
    }) => {
      if (payload.roomCode !== roomCode) return;
      const pc = peersRef.current.get(payload.fromSocketId);
      if (!pc) return;
      try {
        await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
      } catch {
        // Ignore ICE race
      }
    };

    const onNotesUpdate = (payload: {
      roomCode: string;
      notes: string;
      updatedBy: string;
    }) => {
      if (payload.roomCode !== roomCode) return;
      setNotes(payload.notes);
      setNotesUpdatedBy(payload.updatedBy);
    };

    const onChat = (msg: InCallChat & { roomCode: string }) => {
      if (msg.roomCode !== roomCode) return;
      setChatList((prev) => [...prev, msg]);
    };

    const onHand = (payload: {
      roomCode: string;
      socketId: string;
      raised: boolean;
    }) => {
      if (payload.roomCode !== roomCode) return;
      setRaisedHands((prev) => ({ ...prev, [payload.socketId]: payload.raised }));
    };

    const onReaction = (payload: FloatingReaction & { roomCode: string }) => {
      if (payload.roomCode !== roomCode) return;
      setReactions((prev) => [...prev.slice(-8), payload]);
      window.setTimeout(() => {
        setReactions((prev) => prev.filter((r) => r.id !== payload.id));
      }, 2800);
    };

    const onMediaState = (payload: MediaState & { roomCode: string; socketId: string }) => {
      if (payload.roomCode !== roomCode) return;
      setMediaStates((prev) => ({
        ...prev,
        [payload.socketId]: {
          micOn: payload.micOn,
          camOn: payload.camOn,
          sharing: payload.sharing,
        },
      }));
    };

    const onWaiting = (payload: { roomCode: string }) => {
      if (payload.roomCode !== roomCode) return;
      setAdmissionState("waiting");
    };

    const onAdmitted = (payload: { roomCode: string; hostState: HostState }) => {
      if (payload.roomCode !== roomCode) return;
      setHostState(payload.hostState);
      setAdmissionState("admitted");
      sock.emit("meeting:media-state", { roomCode, micOn, camOn, sharing });
    };

    const onWaitingList = (payload: { roomCode: string; waiting: WaitingGuest[] }) => {
      if (payload.roomCode !== roomCode) return;
      setWaitingList(payload.waiting);
    };

    const onHostControls = (payload: { roomCode: string; hostState: HostState }) => {
      if (payload.roomCode !== roomCode) return;
      setHostState(payload.hostState);
      if (!isHost && !payload.hostState.allowMic) {
        setMicOn(false);
        localStreamRef.current?.getAudioTracks().forEach((t) => (t.enabled = false));
      }
      if (!isHost && !payload.hostState.allowScreenShare && screenStreamRef.current) {
        void stopScreenShare();
      }
    };

    const onForceMute = (payload: { roomCode: string }) => {
      if (payload.roomCode !== roomCode) return;
      setMicOn(false);
      localStreamRef.current?.getAudioTracks().forEach((t) => (t.enabled = false));
      sock.emit("meeting:media-state", { roomCode, micOn: false, camOn, sharing });
      toast.info("The host muted your microphone.");
    };

    const onDenied = (payload: { roomCode: string; reason?: string }) => {
      if (payload.roomCode !== roomCode) return;
      toast.error(payload.reason || "Unable to join this meeting.");
      if (sidebarWasOpenRef.current) setSidebarOpen(true);
      onLeave();
    };

    const onKicked = (payload: { roomCode: string; reason?: string }) => {
      if (payload.roomCode !== roomCode) return;
      toast.error(payload.reason || "You were removed by the host.");
      if (sidebarWasOpenRef.current) setSidebarOpen(true);
      onLeave();
    };

    const onEnded = (payload: { roomCode: string }) => {
      if (payload.roomCode !== roomCode) return;
      toast.info("This meeting has ended.");
      if (sidebarWasOpenRef.current) setSidebarOpen(true);
      onLeave();
    };

    sock.on("meeting:participants", onParticipants);
    sock.on("meeting:waiting", onWaiting);
    sock.on("meeting:admitted", onAdmitted);
    sock.on("meeting:waiting-list", onWaitingList);
    sock.on("meeting:host-controls", onHostControls);
    sock.on("meeting:force-mute", onForceMute);
    sock.on("meeting:denied", onDenied);
    sock.on("meeting:kicked", onKicked);
    sock.on("meeting:ended", onEnded);
    sock.on("webrtc:offer", onOffer);
    sock.on("webrtc:answer", onAnswer);
    sock.on("webrtc:ice", onIce);
    sock.on("meeting:notes:update", onNotesUpdate);
    sock.on("meeting:chat", onChat);
    sock.on("meeting:hand", onHand);
    sock.on("meeting:reaction", onReaction);
    sock.on("meeting:media-state", onMediaState);

    return () => {
      sock.emit("meeting:leave", roomCode);
      sock.off("meeting:participants", onParticipants);
      sock.off("meeting:waiting", onWaiting);
      sock.off("meeting:admitted", onAdmitted);
      sock.off("meeting:waiting-list", onWaitingList);
      sock.off("meeting:host-controls", onHostControls);
      sock.off("meeting:force-mute", onForceMute);
      sock.off("meeting:denied", onDenied);
      sock.off("meeting:kicked", onKicked);
      sock.off("meeting:ended", onEnded);
      sock.off("webrtc:offer", onOffer);
      sock.off("webrtc:answer", onAnswer);
      sock.off("webrtc:ice", onIce);
      sock.off("meeting:notes:update", onNotesUpdate);
      sock.off("meeting:chat", onChat);
      sock.off("meeting:hand", onHand);
      sock.off("meeting:reaction", onReaction);
      sock.off("meeting:media-state", onMediaState);
      peersRef.current.forEach((pc) => pc.close());
      peersRef.current.clear();
    };
  }, [joined, roomCode, createPeer]);

  const handleLeave = () => {
    const sock = getSocket();
    if (sock) sock.emit("meeting:leave", roomCode);
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    peersRef.current.forEach((pc) => pc.close());
    peersRef.current.clear();
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    if (sidebarWasOpenRef.current) setSidebarOpen(true);
    onLeave();
  };

  const inviteMemberMutation = useMutation({
    mutationFn: (userId: string) =>
      api.post(`/workspaces/${wid}/meetings/${meeting.id}/invite`, { userId }),
    onSuccess: () => {
      toast.success("Teammate invited");
      setInviteUid("");
      qc.invalidateQueries({ queryKey: ["meetings", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const updateHostControls = (patch: Partial<Omit<HostState, "organizerId">>) => {
    getSocket()?.emit("meeting:host-controls", { roomCode, ...patch });
  };

  const admitGuest = (targetSocketId?: string, admitAll = false) => {
    getSocket()?.emit("meeting:admit", { roomCode, targetSocketId, admitAll });
  };

  const denyGuest = (targetSocketId: string) => {
    getSocket()?.emit("meeting:deny", { roomCode, targetSocketId });
  };

  const muteAll = () => {
    getSocket()?.emit("meeting:mute-all", { roomCode });
    toast.success("Muted all participants");
  };

  const muteUser = (targetSocketId: string) => {
    getSocket()?.emit("meeting:mute-user", { roomCode, targetSocketId });
  };

  const kickUser = (targetSocketId: string, name: string) => {
    if (!confirm(`Remove ${name} from this meeting?`)) return;
    getSocket()?.emit("meeting:kick", { roomCode, targetSocketId });
  };

  const handleJoinNow = () => {
    sidebarWasOpenRef.current = sidebarOpen;
    setSidebarOpen(false);
    setJoined(true);
  };

  const switchDevice = async (kind: "audioinput" | "videoinput", deviceId: string) => {
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      const nextStream = await navigator.mediaDevices.getUserMedia(
        kind === "audioinput"
          ? { audio: { deviceId: { exact: deviceId } } }
          : { video: { deviceId: { exact: deviceId } } }
      );
      const newTrack = nextStream.getTracks()[0];
      if (!newTrack) return;
      const trackKind = kind === "audioinput" ? "audio" : "video";
      const oldStream = localStreamRef.current;
      if (oldStream) {
        oldStream.getTracks().filter((t) => t.kind === trackKind).forEach((t) => {
          oldStream.removeTrack(t);
          t.stop();
        });
        oldStream.addTrack(newTrack);
        setLocalPreviewStream(new MediaStream(oldStream.getTracks()));
      } else {
        localStreamRef.current = nextStream;
        setLocalPreviewStream(nextStream);
      }
      newTrack.enabled = trackKind === "audio" ? micOn : camOn;
      for (const pc of peersRef.current.values()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === trackKind);
        if (sender) await sender.replaceTrack(newTrack).catch(() => {});
      }
      if (kind === "audioinput") setSelectedMicId(deviceId);
      else setSelectedCamId(deviceId);
      toast.success(kind === "audioinput" ? "Microphone switched" : "Camera switched");
    } catch {
      toast.error("Could not switch device");
    }
  };

  const toggleFullscreen = () => {
    if (!roomContainerRef.current) return;
    if (!document.fullscreenElement) {
      roomContainerRef.current.requestFullscreen().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  const shareRoom = async () => {
    const url = `${window.location.origin}/app/meetings?room=${encodeURIComponent(roomCode)}`;
    const text = `${meeting.title}\nJoin on Taskly: ${url}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: meeting.title, text, url });
        return;
      } catch {
        // fallback
      }
    }
    navigator.clipboard.writeText(text);
    toast.success("Share details copied");
  };

  const endMeetingMutation = useMutation({
    mutationFn: () =>
      api.patch(`/workspaces/${wid}/meetings/${meeting.id}`, { status: "ENDED" }),
    onSuccess: () => {
      toast.success("Meeting ended");
      qc.invalidateQueries({ queryKey: ["meetings", wid] });
      handleLeave();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const toggleHand = () => {
    const next = !handRaised;
    setHandRaised(next);
    getSocket()?.emit("meeting:hand", { roomCode, raised: next });
  };

  const sendReaction = (emoji: string) => {
    getSocket()?.emit("meeting:reaction", { roomCode, emoji });
  };

  const sendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatDraft.trim()) return;
    getSocket()?.emit("meeting:chat", { roomCode, text: chatDraft.trim() });
    setChatDraft("");
  };

  const saveNotesMutation = useMutation({
    mutationFn: () =>
      api.patch(`/workspaces/${wid}/meetings/${meeting.id}`, { notes }),
    onSuccess: () => {
      toast.success("Meeting notes saved");
      qc.invalidateQueries({ queryKey: ["meetings", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const addActionMutation = useMutation({
    mutationFn: () =>
      api.post(`/workspaces/${wid}/meetings/${meeting.id}/action-items`, {
        title: actionTitle.trim(),
      }),
    onSuccess: () => {
      setActionTitle("");
      qc.invalidateQueries({ queryKey: ["meetings", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const toggleActionMutation = useMutation({
    mutationFn: ({ id, isDone }: { id: string; isDone: boolean }) =>
      api.patch(`/workspaces/${wid}/meetings/${meeting.id}/action-items/${id}`, {
        isDone,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["meetings", wid] }),
  });

  const deleteActionMutation = useMutation({
    mutationFn: (id: string) =>
      api.delete(`/workspaces/${wid}/meetings/${meeting.id}/action-items/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["meetings", wid] }),
  });

  const convertActionMutation = useMutation({
    mutationFn: (aid: string) =>
      api.post(`/workspaces/${wid}/meetings/${meeting.id}/action-items/${aid}/convert-task`, {
        projectId: convertProjectId || projects[0]?.id,
        priority: convertPriority,
      }),
    onSuccess: () => {
      toast.success("Action item converted to task");
      qc.invalidateQueries({ queryKey: ["meetings", wid] });
      qc.invalidateQueries({ queryKey: ["tasks", wid] });
      qc.invalidateQueries({ queryKey: ["calendar", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const remindMutation = useMutation({
    mutationFn: () =>
      api.post<{ notified: number }>(`/workspaces/${wid}/meetings/${meeting.id}/remind`, {}),
    onSuccess: (res) => toast.success(`Email reminder sent to ${res.notified} attendee(s)`),
    onError: (err: Error) => toast.error(err.message),
  });

  const mySocketId = getSocket()?.id;
  const remotePeers = useMemo(
    () => participants.filter((p) => p.socketId !== mySocketId),
    [participants, mySocketId]
  );

  const presenterPeer = remotePeers.find((p) => mediaStates[p.socketId]?.sharing);
  const pinnedPeer = pinnedSocketId
    ? remotePeers.find((p) => p.socketId === pinnedSocketId) ?? null
    : null;
  const spotlightPeer = presenterPeer ?? pinnedPeer;
  const hasSpotlight = sharing || Boolean(spotlightPeer);

  const copyLink = () => {
    const url = `${window.location.origin}/app/meetings?room=${encodeURIComponent(roomCode)}`;
    navigator.clipboard.writeText(url);
    toast.success("Meeting link copied");
  };

  // ---------- PRE-JOIN DEVICE CHECK (respects Light & Dark mode!) ----------
  if (!joined) {
    return (
      <div className="flex min-h-[calc(100vh-116px)] flex-col items-center justify-center rounded-[14px] border border-[#e5e7eb] bg-[#f9f9f8] p-6 text-[#0f172a] dark:border-[#232327] dark:bg-[#0d0d10] dark:text-white">
        <div className="grid w-full max-w-4xl grid-cols-1 items-center gap-8 md:grid-cols-5">
          {/* Camera preview */}
          <div className="md:col-span-3">
            <div className="relative aspect-video overflow-hidden rounded-[14px] border border-[#e5e7eb] bg-[#17171c] dark:border-white/10">
              {camOn && localPreviewStream?.getVideoTracks().length ? (
                <VideoStream stream={localPreviewStream} muted mirror />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-3">
                  <div
                    className="flex h-20 w-20 items-center justify-center rounded-full text-[26px] font-semibold text-white"
                    style={{ backgroundColor: user?.avatarColor || "#0b6ef6" }}
                  >
                    {(user?.name || "U").slice(0, 1).toUpperCase()}
                  </div>
                  <p className="text-[13px] text-zinc-400">Camera is off</p>
                </div>
              )}

              {/* Mic / Cam pill overlay */}
              <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full border border-white/10 bg-black/60 px-2 py-1.5 backdrop-blur-md">
                <button
                  type="button"
                  onClick={toggleMic}
                  className={cn(
                    "flex h-10 w-10 items-center justify-center rounded-full transition",
                    micOn
                      ? "bg-white/15 text-white hover:bg-white/25"
                      : "bg-rose-600 text-white hover:bg-rose-700"
                  )}
                  title={micOn ? "Mute microphone" : "Unmute microphone"}
                >
                  <HIcon icon={micOn ? Mic01Icon : MicOff01Icon} size={18} />
                </button>
                <button
                  type="button"
                  onClick={toggleCam}
                  className={cn(
                    "flex h-10 w-10 items-center justify-center rounded-full transition",
                    camOn
                      ? "bg-white/15 text-white hover:bg-white/25"
                      : "bg-rose-600 text-white hover:bg-rose-700"
                  )}
                  title={camOn ? "Turn camera off" : "Turn camera on"}
                >
                  <HIcon icon={camOn ? Video01Icon : VideoOffIcon} size={18} />
                </button>
              </div>

              {/* Audio level bar */}
              {micOn && (
                <div className="absolute bottom-4 left-4 flex items-end gap-0.5">
                  {[0.2, 0.45, 0.7, 0.9].map((threshold, i) => (
                    <span
                      key={i}
                      className={cn(
                        "w-1 rounded-full transition-all",
                        audioLevel >= threshold ? "bg-emerald-400" : "bg-white/25"
                      )}
                      style={{ height: `${6 + i * 4}px` }}
                    />
                  ))}
                </div>
              )}
            </div>
            {(micDevices.length > 0 || camDevices.length > 0) && (
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {micDevices.length > 0 && (
                  <Select
                    value={selectedMicId || micDevices[0]?.deviceId || ""}
                    onValueChange={(id) => void switchDevice("audioinput", id)}
                  >
                    <SelectTrigger className="h-8 bg-white text-[11.5px] dark:bg-[#17171c]">
                      <SelectValue placeholder="Microphone" />
                    </SelectTrigger>
                    <SelectContent>
                      {micDevices.map((d, idx) => (
                        <SelectItem key={d.deviceId || idx} value={d.deviceId || `mic-${idx}`}>
                          {d.label || `Microphone ${idx + 1}`}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
                {camDevices.length > 0 && (
                  <Select
                    value={selectedCamId || camDevices[0]?.deviceId || ""}
                    onValueChange={(id) => void switchDevice("videoinput", id)}
                  >
                    <SelectTrigger className="h-8 bg-white text-[11.5px] dark:bg-[#17171c]">
                      <SelectValue placeholder="Camera" />
                    </SelectTrigger>
                    <SelectContent>
                      {camDevices.map((d, idx) => (
                        <SelectItem key={d.deviceId || idx} value={d.deviceId || `cam-${idx}`}>
                          {d.label || `Camera ${idx + 1}`}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
            )}
            {deviceWarning && (
              <p className="mt-2.5 text-center text-[12px] text-amber-600 dark:text-amber-300/90">
                {deviceWarning}
              </p>
            )}
          </div>

          {/* Join card */}
          <div className="space-y-4 rounded-[14px] border border-[#e5e7eb] bg-white p-5 md:col-span-2 dark:border-white/10 dark:bg-[#141418]">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#e5e7eb] bg-[#f9f9f8] px-2.5 py-0.5 font-mono text-[11px] text-[#52525b] dark:border-white/10 dark:bg-white/5 dark:text-zinc-300">
                {roomCode}
              </span>
              <h1 className="mt-3 text-[21px] font-semibold tracking-[-0.02em] text-[#0f172a] dark:text-white">
                {meeting.title}
              </h1>
              <p className="mt-1 text-[12.5px] text-[#71717a] dark:text-zinc-400">
                {meeting.participants.length} invited · Ready when you are
              </p>
            </div>
            {(meeting.description || meeting.agenda) && (
              <p className="line-clamp-3 rounded-[10px] border border-[#eceef1] bg-[#f9f9f8] px-3 py-2 text-[12px] text-[#374151] dark:border-white/10 dark:bg-white/5 dark:text-zinc-300">
                {meeting.description || meeting.agenda}
              </p>
            )}
            <div className="flex flex-col gap-2 pt-1">
              <Button
                onClick={handleJoinNow}
                className="h-10 w-full rounded-full bg-[#0b6ef6] text-[13px] font-medium text-white hover:bg-[#095bd1]"
              >
                Join now
              </Button>
              <Button
                variant="outline"
                onClick={handleLeave}
                className="h-9 w-full rounded-full text-[12.5px]"
              >
                Back to meetings
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ---------- WAITING FOR HOST ADMISSION ----------
  if (joined && admissionState === "waiting") {
    return (
      <div className="flex min-h-[calc(100vh-116px)] flex-col items-center justify-center rounded-[14px] border border-[#e5e7eb] bg-[#f9f9f8] p-6 text-center dark:border-[#232327] dark:bg-[#0d0d10]">
        <div className="max-w-sm space-y-4 rounded-[14px] border border-[#e5e7eb] bg-white p-6 dark:border-white/10 dark:bg-[#141418]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#e8f4fe] text-[#0b6ef6] dark:bg-sky-950/50 dark:text-sky-300">
            <HIcon icon={Shield01Icon} size={22} />
          </div>
          <div>
            <h2 className="text-[17px] font-semibold text-[#0f172a] dark:text-white">
              Asking to be let in...
            </h2>
            <p className="mt-1.5 text-[12.5px] text-[#71717a] dark:text-zinc-400">
              You weren’t on the invite list for <strong>{meeting.title}</strong>. The host has
              been notified and can admit you shortly.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={handleLeave}
            className="h-9 w-full rounded-full"
          >
            Cancel &amp; leave
          </Button>
        </div>
      </div>
    );
  }

  // ---------- LIVE TEAMS-STYLE MEETING ROOM ----------
  const renderLocalTile = (compact = false) => (
    <div
      className={cn(
        "relative flex items-center justify-center overflow-hidden rounded-[12px] border bg-[#17171c] transition",
        audioLevel > 0.25 && micOn ? "border-[#0b6ef6]" : "border-white/10",
        compact ? "aspect-video w-full shrink-0" : "h-full min-h-[200px] w-full"
      )}
    >
      {sharing && screenPreviewStream ? (
        <VideoStream stream={screenPreviewStream} muted />
      ) : camOn && localPreviewStream?.getVideoTracks().length ? (
        <VideoStream stream={localPreviewStream} muted mirror />
      ) : (
        <div
          className={cn(
            "flex items-center justify-center rounded-full font-semibold text-white",
            compact ? "h-12 w-12 text-[16px]" : "h-20 w-20 text-[26px]"
          )}
          style={{ backgroundColor: user?.avatarColor || "#0b6ef6" }}
        >
          {(user?.name || "Y").slice(0, 1).toUpperCase()}
        </div>
      )}
      <div className="absolute bottom-2.5 left-2.5 flex items-center gap-1.5 rounded-full bg-black/65 px-2.5 py-1 text-[11.5px] font-medium text-white backdrop-blur-sm">
        {!micOn && <HIcon icon={MicOff01Icon} size={12} className="text-rose-400" />}
        <span>{user?.name || "You"} (You)</span>
        {sharing && <span className="text-[10px] text-sky-300">Sharing</span>}
      </div>
      {handRaised && (
        <span className="absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-full bg-amber-500 text-white">
          <HIcon icon={WavingHand01Icon} size={14} />
        </span>
      )}
    </div>
  );

  const renderRemoteTile = (p: RemoteParticipant, compact = false) => {
    const stream = remoteStreams[p.socketId] ?? null;
    const state = mediaStates[p.socketId];
    const hasVideo = Boolean(stream && (state?.camOn !== false || state?.sharing));
    const isPinned = pinnedSocketId === p.socketId;
    return (
      <div
        key={p.socketId}
        onClick={() => setPinnedSocketId((prev) => (prev === p.socketId ? null : p.socketId))}
        title={isPinned ? "Unpin participant" : "Pin to spotlight"}
        className={cn(
          "relative flex cursor-pointer items-center justify-center overflow-hidden rounded-[12px] border bg-[#17171c] transition",
          isPinned ? "border-[#0b6ef6]" : "border-[#e5e7eb] dark:border-white/10",
          compact ? "aspect-video w-full shrink-0" : "h-full min-h-[200px] w-full"
        )}
      >
        {hasVideo && stream ? (
          <VideoStream stream={stream} />
        ) : (
          <div
            className={cn(
              "flex items-center justify-center rounded-full font-semibold text-white",
              compact ? "h-12 w-12 text-[16px]" : "h-20 w-20 text-[26px]"
            )}
            style={{ backgroundColor: p.avatarColor || "#6366f1" }}
          >
            {p.name.slice(0, 1).toUpperCase()}
          </div>
        )}
        <div className="absolute bottom-2.5 left-2.5 flex items-center gap-1.5 rounded-full bg-black/65 px-2.5 py-1 text-[11.5px] font-medium text-white backdrop-blur-sm">
          {state?.micOn === false && (
            <HIcon icon={MicOff01Icon} size={12} className="text-rose-400" />
          )}
          <span className="truncate">{p.name}</span>
          {state?.sharing && <span className="text-[10px] text-sky-300">Sharing</span>}
        </div>
        {raisedHands[p.socketId] && (
          <span className="absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-full bg-amber-500 text-white">
            <HIcon icon={WavingHand01Icon} size={14} />
          </span>
        )}
      </div>
    );
  };

  const totalTiles = 1 + remotePeers.length;
  const gridClass =
    totalTiles === 1
      ? "grid-cols-1"
      : totalTiles === 2
      ? "grid-cols-1 md:grid-cols-2"
      : totalTiles <= 4
      ? "grid-cols-1 sm:grid-cols-2"
      : "grid-cols-2 lg:grid-cols-3";

  return (
    <div
      ref={roomContainerRef}
      className="flex h-[calc(100vh-116px)] min-h-[600px] flex-col overflow-hidden rounded-[14px] border border-[#e5e7eb] bg-[#f9f9f8] text-[#0f172a] dark:border-[#232327] dark:bg-[#0d0d10] dark:text-white"
    >
      {/* Slim top bar */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-[#e5e7eb] bg-white px-4 dark:border-white/10 dark:bg-[#111114]">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/15 px-2 py-0.5 text-[10.5px] font-semibold text-rose-600 dark:bg-rose-500/20 dark:text-rose-300">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-500" />
            LIVE
          </span>
          <h2 className="truncate text-[13.5px] font-semibold">
            {meeting.title}
          </h2>
          {hostState.locked && (
            <span
              title="Meeting locked by host"
              className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10.5px] font-medium text-amber-700 dark:text-amber-300"
            >
              <HIcon icon={LockIcon} size={11} />
              Locked
            </span>
          )}
          <span className="hidden font-mono text-[11px] text-[#71717a] sm:inline dark:text-zinc-400">
            {formatTimer(elapsed)}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={copyLink}
            className="inline-flex h-7 items-center gap-1.5 rounded-full border border-[#e5e7eb] bg-[#f9f9f8] px-2.5 text-[11.5px] text-[#374151] transition hover:bg-[#efeeec] dark:border-white/10 dark:bg-white/5 dark:text-zinc-200 dark:hover:bg-white/10"
          >
            <HIcon icon={CopyLinkIcon} size={13} />
            <span className="hidden sm:inline">{roomCode}</span>
          </button>
          <span className="inline-flex h-7 items-center gap-1 rounded-full bg-[#f2f3f5] px-2.5 text-[11.5px] tabular-nums text-[#374151] dark:bg-white/5 dark:text-zinc-200">
            <HIcon icon={UserGroupIcon} size={13} />
            {totalTiles}
          </span>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="Meeting options"
                className="flex h-7 w-7 items-center justify-center rounded-full border border-[#e5e7eb] text-[#52525b] hover:bg-[#f2f3f5] dark:border-white/10 dark:text-zinc-200 dark:hover:bg-white/10"
              >
                <HIcon icon={MoreHorizontalCircle01Icon} size={15} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48 border-[#e5e7eb] shadow-none dark:border-[#27272c]">
              <DropdownMenuItem onClick={copyLink}>
                <HIcon icon={CopyLinkIcon} size={13} /> Copy meeting link
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => void shareRoom()}>
                <HIcon icon={Share08Icon} size={13} /> Share
              </DropdownMenuItem>
              <DropdownMenuItem onClick={toggleFullscreen}>
                <HIcon icon={isFullscreen ? Minimize01Icon : Maximize01Icon} size={13} />
                {isFullscreen ? "Exit fullscreen" : "Fullscreen"}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => remindMutation.mutate()}>
                <HIcon icon={Mail01Icon} size={13} /> Send email reminder
              </DropdownMenuItem>
              {meeting.organizer.id === user?.id && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => {
                      if (confirm("End this meeting for everyone?")) {
                        endMeetingMutation.mutate();
                      }
                    }}
                    className="text-rose-600 focus:text-rose-600"
                  >
                    <HIcon icon={CallEnd02Icon} size={13} /> End meeting
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      {/* Main stage + optional right panel */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="relative flex min-w-0 flex-1 flex-col p-3">
          {/* Host waiting-room knock banner */}
          {isHost && waitingList.length > 0 && (
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#bfdbfe] bg-[#eff6ff] px-3.5 py-2 text-[12.5px] text-[#1e3a8a] dark:border-sky-900/60 dark:bg-sky-950/50 dark:text-sky-100">
              <div className="flex items-center gap-2">
                <HIcon icon={Shield01Icon} size={15} className="shrink-0 text-[#0b6ef6] dark:text-sky-300" />
                <span>
                  {waitingList.length === 1 ? (
                    <>
                      <strong>{waitingList[0].name}</strong> wants to join this meeting
                    </>
                  ) : (
                    <>
                      <strong>{waitingList.length} people</strong> waiting to join
                    </>
                  )}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {waitingList.length === 1 ? (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => denyGuest(waitingList[0].socketId)}
                      className="h-7 rounded-full px-3 text-[11.5px]"
                    >
                      Deny
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => admitGuest(waitingList[0].socketId)}
                      className="h-7 rounded-full bg-[#0b6ef6] px-3 text-[11.5px] text-white hover:bg-[#095bd1]"
                    >
                      Admit
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setSideTab("people")}
                      className="h-7 rounded-full px-3 text-[11.5px]"
                    >
                      View all
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => admitGuest(undefined, true)}
                      className="h-7 rounded-full bg-[#0b6ef6] px-3 text-[11.5px] text-white hover:bg-[#095bd1]"
                    >
                      Admit all
                    </Button>
                  </>
                )}
              </div>
            </div>
          )}
          {hasSpotlight ? (
            <div className="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row">
              {/* Spotlight */}
              <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-[12px] border border-[#e5e7eb] bg-black dark:border-white/10">
                {sharing && screenPreviewStream ? (
                  <VideoStream
                    stream={screenPreviewStream}
                    muted
                    className="object-contain"
                  />
                ) : spotlightPeer && remoteStreams[spotlightPeer.socketId] ? (
                  <VideoStream
                    stream={remoteStreams[spotlightPeer.socketId]}
                    className="object-contain"
                  />
                ) : spotlightPeer ? (
                  <div
                    className="flex h-24 w-24 items-center justify-center rounded-full text-[32px] font-semibold text-white"
                    style={{ backgroundColor: spotlightPeer.avatarColor || "#6366f1" }}
                  >
                    {spotlightPeer.name.slice(0, 1).toUpperCase()}
                  </div>
                ) : null}
                <div className="absolute left-3 top-3 rounded-full bg-black/70 px-2.5 py-1 text-[11.5px] font-medium text-sky-300 backdrop-blur-sm">
                  {sharing
                    ? "You are presenting"
                    : presenterPeer
                    ? `${presenterPeer.name} is presenting`
                    : `${spotlightPeer?.name || "Participant"} (Pinned)`}
                </div>
              </div>
              {/* Filmstrip */}
              <div className="flex w-full gap-2 overflow-auto lg:w-[220px] lg:flex-col">
                {renderLocalTile(true)}
                {remotePeers.map((p) => renderRemoteTile(p, true))}
              </div>
            </div>
          ) : (
            <div className={cn("grid min-h-0 flex-1 gap-3", gridClass)}>
              {renderLocalTile(false)}
              {remotePeers.map((p) => renderRemoteTile(p, false))}
            </div>
          )}

          {/* Floating emoji reactions */}
          {reactions.length > 0 && (
            <div className="pointer-events-none absolute bottom-20 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2">
              {reactions.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center gap-1.5 rounded-full border border-[#e5e7eb] bg-white/95 px-2.5 py-1 text-[13px] text-[#0f172a] backdrop-blur-md dark:border-white/15 dark:bg-black/75 dark:text-white"
                >
                  <span>{r.emoji}</span>
                  <span className="text-[11px] text-[#71717a] dark:text-zinc-300">
                    {r.userName.split(" ")[0]}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Floating Teams-style control dock */}
          <div className="mx-auto mt-3 flex flex-wrap items-center justify-center gap-1.5 rounded-full border border-[#e5e7eb] bg-white px-3 py-1.5 dark:border-white/10 dark:bg-[#17171c]/95">
            <button
              type="button"
              disabled={!isHost && !hostState.allowMic}
              onClick={toggleMic}
              title={
                !isHost && !hostState.allowMic
                  ? "Microphones disabled by host"
                  : micOn
                  ? "Mute"
                  : "Unmute"
              }
              className={cn(
                "flex h-10 w-10 items-center justify-center rounded-full transition disabled:cursor-not-allowed disabled:opacity-45",
                micOn
                  ? "bg-[#f2f3f5] text-[#0f172a] hover:bg-[#e5e7eb] dark:bg-white/10 dark:text-white dark:hover:bg-white/20"
                  : "bg-rose-600 text-white hover:bg-rose-700"
              )}
            >
              <HIcon icon={micOn ? Mic01Icon : MicOff01Icon} size={18} />
            </button>
            <button
              type="button"
              onClick={toggleCam}
              title={camOn ? "Turn off camera" : "Turn on camera"}
              className={cn(
                "flex h-10 w-10 items-center justify-center rounded-full transition",
                camOn
                  ? "bg-[#f2f3f5] text-[#0f172a] hover:bg-[#e5e7eb] dark:bg-white/10 dark:text-white dark:hover:bg-white/20"
                  : "bg-rose-600 text-white hover:bg-rose-700"
              )}
            >
              <HIcon icon={camOn ? Video01Icon : VideoOffIcon} size={18} />
            </button>
            <button
              type="button"
              disabled={!isHost && !hostState.allowScreenShare}
              onClick={toggleScreenShare}
              title={
                !isHost && !hostState.allowScreenShare
                  ? "Screen sharing disabled by host"
                  : sharing
                  ? "Stop presenting"
                  : "Share screen"
              }
              className={cn(
                "flex h-10 w-10 items-center justify-center rounded-full transition disabled:cursor-not-allowed disabled:opacity-45",
                sharing
                  ? "bg-[#0b6ef6] text-white"
                  : "bg-[#f2f3f5] text-[#0f172a] hover:bg-[#e5e7eb] dark:bg-white/10 dark:text-white dark:hover:bg-white/20"
              )}
            >
              <HIcon icon={ComputerIcon} size={18} />
            </button>
            <button
              type="button"
              onClick={toggleHand}
              title={handRaised ? "Lower hand" : "Raise hand"}
              className={cn(
                "flex h-10 w-10 items-center justify-center rounded-full transition",
                handRaised
                  ? "bg-amber-500 text-white"
                  : "bg-[#f2f3f5] text-[#0f172a] hover:bg-[#e5e7eb] dark:bg-white/10 dark:text-white dark:hover:bg-white/20"
              )}
            >
              <HIcon icon={WavingHand01Icon} size={18} />
            </button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  title="Send reaction"
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-[#f2f3f5] text-[#0f172a] transition hover:bg-[#e5e7eb] dark:bg-white/10 dark:text-white dark:hover:bg-white/20"
                >
                  <HIcon icon={SmileIcon} size={18} />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                side="top"
                className="flex min-w-0 gap-1 rounded-full border-[#e5e7eb] bg-white p-1.5 shadow-none dark:border-white/10 dark:bg-[#1c1c22]"
              >
                {REACTIONS.map((emoji) => (
                  <DropdownMenuItem
                    key={emoji}
                    onClick={() => sendReaction(emoji)}
                    className="flex h-9 w-9 items-center justify-center rounded-full p-0 text-[18px] focus:bg-[#f2f3f5] dark:focus:bg-white/15"
                  >
                    {emoji}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            <span className="mx-1 h-5 w-px bg-[#e5e7eb] dark:bg-white/10" />

            <button
              type="button"
              onClick={() => setSideTab((t) => (t === "chat" ? null : "chat"))}
              title="In-call chat"
              className={cn(
                "flex h-10 w-10 items-center justify-center rounded-full transition",
                sideTab === "chat"
                  ? "bg-[#111113] text-white dark:bg-white dark:text-[#0d0d10]"
                  : "bg-[#f2f3f5] text-[#0f172a] hover:bg-[#e5e7eb] dark:bg-white/10 dark:text-white dark:hover:bg-white/20"
              )}
            >
              <HIcon icon={Message01Icon} size={18} />
            </button>
            <button
              type="button"
              onClick={() => setSideTab((t) => (t === "people" ? null : "people"))}
              title="Participants"
              className={cn(
                "flex h-10 w-10 items-center justify-center rounded-full transition",
                sideTab === "people"
                  ? "bg-[#111113] text-white dark:bg-white dark:text-[#0d0d10]"
                  : "bg-[#f2f3f5] text-[#0f172a] hover:bg-[#e5e7eb] dark:bg-white/10 dark:text-white dark:hover:bg-white/20"
              )}
            >
              <HIcon icon={UserGroupIcon} size={18} />
            </button>
            <button
              type="button"
              onClick={() => setSideTab((t) => (t === "notes" ? null : "notes"))}
              title="Notes & action items"
              className={cn(
                "flex h-10 w-10 items-center justify-center rounded-full transition",
                sideTab === "notes"
                  ? "bg-[#111113] text-white dark:bg-white dark:text-[#0d0d10]"
                  : "bg-[#f2f3f5] text-[#0f172a] hover:bg-[#e5e7eb] dark:bg-white/10 dark:text-white dark:hover:bg-white/20"
              )}
            >
              <HIcon icon={File01Icon} size={18} />
            </button>

            <button
              type="button"
              onClick={handleLeave}
              title="Leave meeting"
              className="ml-1 inline-flex h-10 items-center gap-1.5 rounded-full bg-rose-600 px-4 text-[12.5px] font-medium text-white transition hover:bg-rose-700"
            >
              <HIcon icon={CallEnd02Icon} size={17} />
              <span className="hidden sm:inline">Leave</span>
            </button>
          </div>
        </div>

        {/* Side Drawer (Chat / People / Notes & Action Items) */}
        {sideTab && (
          <aside className="flex w-[320px] shrink-0 flex-col border-l border-[#e5e7eb] bg-white dark:border-white/10 dark:bg-[#141418]">
            <div className="flex h-11 shrink-0 items-center border-b border-[#e5e7eb] px-3 text-[12.5px] font-semibold dark:border-white/10">
              {sideTab === "chat"
                ? "Meeting chat"
                : sideTab === "people"
                ? `Participants (${totalTiles})`
                : "Notes & action items"}
            </div>

            {sideTab === "chat" && (
              <>
                <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
                  {chatList.length === 0 ? (
                    <p className="py-10 text-center text-[12px] text-zinc-500">
                      Messages sent here are visible to everyone in this call.
                    </p>
                  ) : (
                    chatList.map((m) => (
                      <div key={m.id} className="space-y-0.5 text-[12.5px]">
                        <div className="flex items-baseline gap-2">
                          <span className="font-semibold text-white">{m.userName}</span>
                          <span className="text-[10px] text-zinc-500">
                            {new Date(m.createdAt).toLocaleTimeString([], {
                              hour: "numeric",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                        <p className="break-words text-[#374151] dark:text-zinc-300">{m.text}</p>
                      </div>
                    ))
                  )}
                  <div ref={chatEndRef} />
                </div>
                <form
                  onSubmit={sendChat}
                  className="flex shrink-0 items-center gap-2 border-t border-[#e5e7eb] p-2.5 dark:border-white/10"
                >
                  <Input
                    value={chatDraft}
                    disabled={!isHost && !hostState.allowChat}
                    onChange={(e) => setChatDraft(e.target.value)}
                    placeholder={
                      !isHost && !hostState.allowChat
                        ? "Chat disabled by host"
                        : "Send a message..."
                    }
                    className="h-9 text-[12.5px] dark:border-white/10 dark:bg-[#1c1c22] dark:text-white dark:placeholder:text-zinc-500"
                  />
                  <button
                    type="submit"
                    disabled={!isHost && !hostState.allowChat}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0b6ef6] text-white hover:bg-[#095bd1] disabled:opacity-45"
                  >
                    <HIcon icon={SentIcon} size={15} />
                  </button>
                </form>
              </>
            )}

            {sideTab === "people" && (
              <div className="flex-1 space-y-3 overflow-y-auto p-3">
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={copyLink}
                    className="h-8 flex-1 gap-1.5 text-[11.5px] dark:border-white/15 dark:bg-transparent dark:text-zinc-200 dark:hover:bg-white/10"
                  >
                    <HIcon icon={CopyLinkIcon} size={13} /> Copy link
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={remindMutation.isPending}
                    onClick={() => remindMutation.mutate()}
                    className="h-8 flex-1 gap-1.5 text-[11.5px] dark:border-white/15 dark:bg-transparent dark:text-zinc-200 dark:hover:bg-white/10"
                  >
                    <HIcon icon={Mail01Icon} size={13} /> Remind
                  </Button>
                </div>

                {isHost && waitingList.length > 0 && (
                  <div className="space-y-1.5 rounded-[10px] border border-[#bfdbfe] bg-[#eff6ff] p-2.5 dark:border-sky-900/60 dark:bg-sky-950/35">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-[#1e3a8a] dark:text-sky-200">
                        Waiting room ({waitingList.length})
                      </span>
                      {waitingList.length > 1 && (
                        <button
                          type="button"
                          onClick={() => admitGuest(undefined, true)}
                          className="text-[11px] font-medium text-[#0b6ef6] hover:underline"
                        >
                          Admit all
                        </button>
                      )}
                    </div>
                    {waitingList.map((g) => (
                      <div
                        key={g.socketId}
                        className="flex items-center justify-between gap-2 rounded-[7px] bg-white px-2 py-1.5 text-[12px] dark:bg-[#141418]"
                      >
                        <span className="truncate font-medium">{g.name}</span>
                        <div className="flex shrink-0 gap-1">
                          <button
                            type="button"
                            onClick={() => denyGuest(g.socketId)}
                            className="rounded px-2 py-0.5 text-[10.5px] font-medium text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          >
                            Deny
                          </button>
                          <button
                            type="button"
                            onClick={() => admitGuest(g.socketId)}
                            className="rounded bg-[#0b6ef6] px-2 py-0.5 text-[10.5px] font-medium text-white hover:bg-[#095bd1]"
                          >
                            Admit
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {isHost && (
                  <div className="space-y-2 rounded-[10px] border border-[#e5e7eb] bg-[#fafafa] p-2.5 dark:border-white/10 dark:bg-white/5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-[#374151] dark:text-zinc-200">
                        Host controls
                      </span>
                      {remotePeers.length > 0 && (
                        <button
                          type="button"
                          onClick={muteAll}
                          className="text-[11px] font-medium text-rose-600 hover:underline dark:text-rose-400"
                        >
                          Mute all
                        </button>
                      )}
                    </div>
                    {(
                      [
                        {
                          label: "Lock meeting",
                          checked: hostState.locked,
                          onChange: (v: boolean) => updateHostControls({ locked: v }),
                        },
                        {
                          label: "Allow chat",
                          checked: hostState.allowChat,
                          onChange: (v: boolean) => updateHostControls({ allowChat: v }),
                        },
                        {
                          label: "Allow screen sharing",
                          checked: hostState.allowScreenShare,
                          onChange: (v: boolean) =>
                            updateHostControls({ allowScreenShare: v }),
                        },
                        {
                          label: "Allow microphones",
                          checked: hostState.allowMic,
                          onChange: (v: boolean) => updateHostControls({ allowMic: v }),
                        },
                      ] as const
                    ).map((ctrl) => (
                      <div
                        key={ctrl.label}
                        className="flex items-center justify-between text-[12px] text-[#374151] dark:text-zinc-300"
                      >
                        <span>{ctrl.label}</span>
                        <Switch checked={ctrl.checked} onCheckedChange={ctrl.onChange} />
                      </div>
                    ))}

                    {wsMembers.filter(
                      (m) =>
                        m.userId !== user?.id &&
                        !meeting.participants.some((p) => p.user.id === m.userId)
                    ).length > 0 && (
                      <div className="flex gap-1.5 border-t border-[#e5e7eb] pt-2 dark:border-white/10">
                        <Select value={inviteUid} onValueChange={setInviteUid}>
                          <SelectTrigger className="h-7 flex-1 bg-white text-[11px] dark:bg-[#17171c]">
                            <SelectValue placeholder="Invite teammate..." />
                          </SelectTrigger>
                          <SelectContent>
                            {wsMembers
                              .filter(
                                (m) =>
                                  m.userId !== user?.id &&
                                  !meeting.participants.some((p) => p.user.id === m.userId)
                              )
                              .map((m) => (
                                <SelectItem key={m.userId} value={m.userId}>
                                  {m.user.name}
                                </SelectItem>
                              ))}
                          </SelectContent>
                        </Select>
                        <Button
                          size="sm"
                          disabled={!inviteUid || inviteMemberMutation.isPending}
                          onClick={() => inviteMemberMutation.mutate(inviteUid)}
                          className="h-7 bg-[#0b6ef6] px-2.5 text-[11px] text-white hover:bg-[#095bd1]"
                        >
                          Invite
                        </Button>
                      </div>
                    )}
                  </div>
                )}

                <div className="space-y-1">
                  {/* Self */}
                  <div className="flex items-center justify-between rounded-[8px] bg-[#f5f6f8] px-2.5 py-2 text-[12.5px] dark:bg-white/5">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-white"
                        style={{ backgroundColor: user?.avatarColor || "#0b6ef6" }}
                      >
                        {(user?.name || "Y").slice(0, 1).toUpperCase()}
                      </span>
                      <span className="truncate">
                        {user?.name} (You){isHost ? " · Host" : ""}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {handRaised && (
                        <HIcon icon={WavingHand01Icon} size={13} className="text-amber-500 dark:text-amber-400" />
                      )}
                      <HIcon
                        icon={micOn ? Mic01Icon : MicOff01Icon}
                        size={13}
                        className={micOn ? "text-emerald-600 dark:text-emerald-400" : "text-rose-500 dark:text-rose-400"}
                      />
                    </div>
                  </div>
                  {/* Remote */}
                  {remotePeers.map((p) => {
                    const st = mediaStates[p.socketId];
                    return (
                      <div
                        key={p.socketId}
                        className="flex items-center justify-between rounded-[8px] px-2.5 py-2 text-[12.5px] hover:bg-[#f5f6f8] dark:hover:bg-white/5"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-white"
                            style={{ backgroundColor: p.avatarColor || "#6366f1" }}
                          >
                            {p.name.slice(0, 1).toUpperCase()}
                          </span>
                          <span className="truncate">
                            {p.name}
                            {p.isHost ? " · Host" : ""}
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          {raisedHands[p.socketId] && (
                            <HIcon
                              icon={WavingHand01Icon}
                              size={13}
                              className="text-amber-500 dark:text-amber-400"
                            />
                          )}
                          {isHost && (
                            <>
                              <button
                                type="button"
                                title={`Mute ${p.name}`}
                                onClick={() => muteUser(p.socketId)}
                                className="flex h-6 w-6 items-center justify-center rounded text-[#71717a] hover:bg-[#e5e7eb] hover:text-[#0f172a] dark:hover:bg-white/10"
                              >
                                <HIcon icon={MicOff01Icon} size={12.5} />
                              </button>
                              <button
                                type="button"
                                title={`Remove ${p.name}`}
                                onClick={() => kickUser(p.socketId, p.name)}
                                className="flex h-6 w-6 items-center justify-center rounded text-[#71717a] hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                              >
                                <HIcon icon={UserRemove01Icon} size={12.5} />
                              </button>
                            </>
                          )}
                          <HIcon
                            icon={st?.micOn === false ? MicOff01Icon : Mic01Icon}
                            size={13}
                            className={
                              st?.micOn === false ? "text-rose-500 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"
                            }
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {sideTab === "notes" && (
              <div className="flex-1 space-y-4 overflow-y-auto p-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-[#71717a] dark:text-zinc-400">
                      Shared notes
                    </span>
                    {notesUpdatedBy && (
                      <span className="text-[10px] text-[#8b8f98] dark:text-zinc-500">
                        {notesUpdatedBy} editing
                      </span>
                    )}
                  </div>
                  <Textarea
                    value={notes}
                    onChange={(e) => {
                      setNotes(e.target.value);
                      getSocket()?.emit("meeting:notes:update", {
                        roomCode,
                        notes: e.target.value,
                      });
                    }}
                    rows={5}
                    placeholder="Capture decisions, blockers, and follow-ups..."
                    className="resize-none text-[12px] dark:border-white/10 dark:bg-[#1c1c22] dark:text-white dark:placeholder:text-zinc-500"
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={saveNotesMutation.isPending}
                    onClick={() => saveNotesMutation.mutate()}
                    className="h-7 w-full text-[11.5px] dark:border-white/10 dark:bg-white/10 dark:text-white dark:hover:bg-white/20"
                  >
                    {saveNotesMutation.isPending ? "Saving..." : "Save notes"}
                  </Button>
                </div>

                <div className="space-y-2 border-t border-[#e5e7eb] pt-3 dark:border-white/10">
                  <span className="text-[11px] font-medium text-[#71717a] dark:text-zinc-400">
                    Action items ({meeting.actionItems.length})
                  </span>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (actionTitle.trim()) addActionMutation.mutate();
                    }}
                    className="flex gap-1.5"
                  >
                    <Input
                      value={actionTitle}
                      onChange={(e) => setActionTitle(e.target.value)}
                      placeholder="Add action item..."
                      className="h-8 text-[12px] dark:border-white/10 dark:bg-[#1c1c22] dark:text-white dark:placeholder:text-zinc-500"
                    />
                    <button
                      type="submit"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-[#0b6ef6] text-white"
                    >
                      <HIcon icon={PlusSignIcon} size={14} />
                    </button>
                  </form>

                  {can("tasks:create") && projects.length > 0 && meeting.actionItems.length > 0 && (
                    <div className="grid grid-cols-2 gap-1.5">
                      <Select value={convertProjectId} onValueChange={setConvertProjectId}>
                        <SelectTrigger className="h-7 text-[11px] dark:border-white/10 dark:bg-[#1c1c22] dark:text-zinc-200">
                          <SelectValue placeholder="Space" />
                        </SelectTrigger>
                        <SelectContent>
                          {projects.map((p) => (
                            <SelectItem key={p.id} value={p.id}>
                              {p.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Select
                        value={convertPriority}
                        onValueChange={(v) => setConvertPriority(v as TaskPriority)}
                      >
                        <SelectTrigger className="h-7 text-[11px] dark:border-white/10 dark:bg-[#1c1c22] dark:text-zinc-200">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="LOW">Low</SelectItem>
                          <SelectItem value="MEDIUM">Medium</SelectItem>
                          <SelectItem value="HIGH">High</SelectItem>
                          <SelectItem value="URGENT">Urgent</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    {meeting.actionItems.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-[8px] border border-[#e5e7eb] bg-[#fafafa] p-2 text-[12px] dark:border-white/10 dark:bg-white/5"
                      >
                        <div className="flex items-start gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              toggleActionMutation.mutate({
                                id: item.id,
                                isDone: !item.isDone,
                              })
                            }
                            className="mt-0.5 shrink-0 text-[#71717a] hover:text-emerald-600 dark:text-zinc-400 dark:hover:text-emerald-400"
                          >
                            <HIcon
                              icon={item.isDone ? CheckmarkCircle02Icon : Tick02Icon}
                              size={14}
                              className={item.isDone ? "text-emerald-600 dark:text-emerald-400" : ""}
                            />
                          </button>
                          <span
                            className={cn(
                              "flex-1 break-words",
                              item.isDone && "line-through text-[#8b8f98] dark:text-zinc-500"
                            )}
                          >
                            {item.title}
                          </span>
                          <button
                            type="button"
                            onClick={() => deleteActionMutation.mutate(item.id)}
                            className="text-[#8b8f98] hover:text-rose-500 dark:text-zinc-500 dark:hover:text-rose-400"
                          >
                            <HIcon icon={Delete01Icon} size={12} />
                          </button>
                        </div>
                        <div className="mt-1.5 flex items-center justify-between">
                          {item.taskCode ? (
                            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                              {item.taskCode}
                            </span>
                          ) : can("tasks:create") && projects.length > 0 ? (
                            <button
                              type="button"
                              onClick={() => convertActionMutation.mutate(item.id)}
                              className="text-[11px] font-medium text-[#0b6ef6] hover:underline dark:text-sky-400"
                            >
                              Convert to task
                            </button>
                          ) : (
                            <span />
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
