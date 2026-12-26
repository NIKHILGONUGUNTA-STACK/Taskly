import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  hasPermission,
  type Permission,
  type UserSummary,
  type WorkspaceMembership,
  type WorkspaceRole,
} from "@taskly/shared";
import {
  api,
  type AuthResponse,
  registerSessionExpiredHandler,
  setAccessToken,
} from "./api";
import { connectSocket, disconnectSocket } from "./socket";

interface AuthContextValue {
  user: UserSummary | null;
  workspaces: WorkspaceMembership[];
  activeWorkspace: WorkspaceMembership | null;
  role: WorkspaceRole | null;
  onlineUserIds: string[];
  loading: boolean;
  darkMode: boolean;
  toggleDarkMode: () => void;
  setActiveWorkspaceId: (id: string) => void;
  refreshSession: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string, jobTitle?: string) => Promise<void>;
  logout: () => Promise<void>;
  can: (permission: Permission) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const ACTIVE_WS_KEY = "taskly_active_workspace_id";
const THEME_KEY = "taskly_theme";

// Deduplicate initial /auth/refresh across React StrictMode double-mounts
let bootRefreshPromise: Promise<AuthResponse> | null = null;
function fetchBootRefresh(): Promise<AuthResponse> {
  if (!bootRefreshPromise) {
    bootRefreshPromise = api.post<AuthResponse>("/auth/refresh").finally(() => {
      bootRefreshPromise = null;
    });
  }
  return bootRefreshPromise;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const qc = useQueryClient();
  const [user, setUser] = useState<UserSummary | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceMembership[]>([]);
  const [activeWsId, setActiveWsIdState] = useState<string | null>(() =>
    localStorage.getItem(ACTIVE_WS_KEY)
  );
  const [onlineUserIds, setOnlineUserIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [darkMode, setDarkMode] = useState<boolean>(
    () => localStorage.getItem(THEME_KEY) === "dark"
  );

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add("dark");
    else root.classList.remove("dark");
    localStorage.setItem(THEME_KEY, darkMode ? "dark" : "light");
  }, [darkMode]);

  const applyAuth = useCallback((data: AuthResponse) => {
    setAccessToken(data.accessToken);
    setUser(data.user);
    setWorkspaces(data.workspaces);

    const saved = localStorage.getItem(ACTIVE_WS_KEY);
    const preferred =
      data.workspaces.find((w) => w.workspaceId === saved) ??
      data.workspaces.find((w) => w.type === "TEAM") ??
      data.workspaces[0] ??
      null;
    if (preferred) {
      setActiveWsIdState(preferred.workspaceId);
      localStorage.setItem(ACTIVE_WS_KEY, preferred.workspaceId);
    }
    connectSocket();
  }, []);

  const clearAuth = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    setWorkspaces([]);
    setActiveWsIdState(null);
    setOnlineUserIds([]);
    localStorage.removeItem(ACTIVE_WS_KEY);
    qc.clear();
    disconnectSocket();
  }, [qc]);

  useEffect(() => {
    registerSessionExpiredHandler(clearAuth);
  }, [clearAuth]);

  const refreshSession = useCallback(async () => {
    try {
      const data = await api.post<AuthResponse>("/auth/refresh");
      applyAuth(data);
    } catch {
      clearAuth();
    }
  }, [applyAuth, clearAuth]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const data = await fetchBootRefresh();
        if (mounted) applyAuth(data);
      } catch {
        if (mounted) clearAuth();
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [applyAuth, clearAuth]);

  useEffect(() => {
    if (!user || !activeWsId) return;
    const sock = connectSocket();
    if (!sock) return;

    const joinRoom = () => sock.emit("workspace:join", activeWsId);
    if (sock.connected) joinRoom();
    sock.on("connect", joinRoom);

    const onPresence = (payload: { workspaceId: string; onlineUserIds: string[] }) => {
      if (payload.workspaceId === activeWsId) {
        setOnlineUserIds(payload.onlineUserIds);
      }
    };
    sock.on("presence:update", onPresence);

    return () => {
      sock.off("connect", joinRoom);
      sock.off("presence:update", onPresence);
    };
  }, [user, activeWsId]);

  const setActiveWorkspaceId = useCallback((id: string) => {
    setActiveWsIdState(id);
    localStorage.setItem(ACTIVE_WS_KEY, id);
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const data = await api.post<AuthResponse>("/auth/login", { email, password });
      applyAuth(data);
    },
    [applyAuth]
  );

  const register = useCallback(
    async (name: string, email: string, password: string, jobTitle?: string) => {
      const data = await api.post<AuthResponse>("/auth/register", {
        name,
        email,
        password,
        jobTitle,
      });
      applyAuth(data);
    },
    [applyAuth]
  );

  const logout = useCallback(async () => {
    try {
      await api.post("/auth/logout");
    } finally {
      clearAuth();
    }
  }, [clearAuth]);

  const activeWorkspace =
    workspaces.find((w) => w.workspaceId === activeWsId) ?? workspaces[0] ?? null;
  const role = activeWorkspace?.role ?? null;

  const can = useCallback(
    (permission: Permission) => (role ? hasPermission(role, permission) : false),
    [role]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        workspaces,
        activeWorkspace,
        role,
        onlineUserIds,
        loading,
        darkMode,
        toggleDarkMode: () => setDarkMode((d) => !d),
        setActiveWorkspaceId,
        refreshSession,
        login,
        register,
        logout,
        can,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
