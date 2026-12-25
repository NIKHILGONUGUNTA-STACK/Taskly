import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  HiOutlineCheckBadge,
  HiOutlineComputerDesktop,
  HiOutlineExclamationTriangle,
  HiOutlineTrash,
} from "react-icons/hi2";
import type { SessionDTO } from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { timeAgo } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/primitives";
import { RoleBadge, UserAvatar } from "@/components/shared";

export function SettingsPage() {
  const { user, activeWorkspace, role, darkMode, toggleDarkMode, refreshSession } = useAuth();
  const qc = useQueryClient();

  const [name, setName] = useState(user?.name || "");
  const [jobTitle, setJobTitle] = useState(user?.jobTitle || "");
  const [bio, setBio] = useState(user?.bio || "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [resending, setResending] = useState(false);

  const { data: sessions = [] } = useQuery({
    queryKey: ["auth-sessions"],
    queryFn: () => api.get<SessionDTO[]>("/auth/sessions"),
  });

  const revokeMutation = useMutation({
    mutationFn: (familyId: string) => api.delete(`/auth/sessions/${familyId}`),
    onSuccess: () => {
      toast.success("Session revoked");
      qc.invalidateQueries({ queryKey: ["auth-sessions"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const revokeOthersMutation = useMutation({
    mutationFn: () => api.post("/auth/sessions/revoke-others"),
    onSuccess: () => {
      toast.success("Signed out all other devices");
      qc.invalidateQueries({ queryKey: ["auth-sessions"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.patch("/auth/me", {
        name: name.trim(),
        jobTitle: jobTitle.trim() || null,
        bio: bio.trim() || null,
      });
      await refreshSession();
      toast.success("Profile saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save profile");
    }
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.post("/auth/change-password", { currentPassword, newPassword });
      toast.success("Password updated! Please sign in again.");
      setCurrentPassword("");
      setNewPassword("");
      await refreshSession();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Password change failed");
    }
  }

  async function resendVerification() {
    setResending(true);
    try {
      await api.post("/auth/resend-verification");
      toast.success("Verification email link dispatched (check server logs in dev mode).");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to send verification link");
    } finally {
      setResending(false);
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings &amp; Security</h1>
        <p className="text-sm text-muted-foreground">
          Manage your profile, email verification, active JWT sessions, and password.
        </p>
      </div>

      {/* Email Verification Banner */}
      {user && !user.emailVerifiedAt ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300/70 bg-amber-50 p-4 text-sm dark:border-amber-500/30 dark:bg-amber-950/20">
          <div className="flex items-center gap-2.5 text-amber-800 dark:text-amber-200">
            <HiOutlineExclamationTriangle className="h-5 w-5 shrink-0" />
            <span>
              Your email <strong>{user.email}</strong> is not verified yet.
            </span>
          </div>
          <Button size="sm" variant="outline" onClick={resendVerification} disabled={resending}>
            {resending ? "Sending..." : "Resend verification link"}
          </Button>
        </div>
      ) : (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs font-medium text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-950/20 dark:text-emerald-300">
          <HiOutlineCheckBadge className="h-4 w-4" />
          Email verified ({user?.email})
        </div>
      )}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <div className="flex items-center gap-3">
            <UserAvatar user={user} size="lg" online />
            <div>
              <CardTitle>{user?.name}</CardTitle>
              <p className="text-xs text-muted-foreground">{user?.email}</p>
            </div>
          </div>
          {role && <RoleBadge role={role} />}
        </CardHeader>
        <CardContent>
          <form onSubmit={saveProfile} className="space-y-3.5">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label>Full Name</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} className="mt-1.5" />
              </div>
              <div>
                <Label>Job Title</Label>
                <Input
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  placeholder="e.g. Engineering Lead"
                  className="mt-1.5"
                />
              </div>
            </div>
            <div>
              <Label>Bio</Label>
              <Textarea value={bio} onChange={(e) => setBio(e.target.value)} className="mt-1.5" />
            </div>
            <Button type="submit" size="sm">
              Save Profile
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle>Active Sessions</CardTitle>
            <p className="mt-1 text-xs text-muted-foreground">
              Each device uses a rotating SHA-256 hashed refresh token family.
            </p>
          </div>
          {sessions.length > 1 && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => revokeOthersMutation.mutate()}
              disabled={revokeOthersMutation.isPending}
            >
              Sign out other devices
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-2.5">
          {sessions.map((s) => (
            <div
              key={s.familyId}
              className="flex items-center justify-between gap-3 rounded-xl border bg-canvas/50 p-3 text-xs"
            >
              <div className="flex min-w-0 items-center gap-3">
                <HiOutlineComputerDesktop className="h-5 w-5 shrink-0 text-primary" />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="truncate font-semibold">{s.userAgent || "Web Browser"}</p>
                    {s.isCurrent && <Badge variant="success">This device</Badge>}
                  </div>
                  <p className="text-muted-foreground">
                    IP: {s.ipAddress || "local"} · Signed in {timeAgo(s.createdAt)}
                  </p>
                </div>
              </div>
              {!s.isCurrent && (
                <Button
                  size="icon"
                  variant="ghost"
                  className="text-rose-500 hover:bg-rose-500/10"
                  onClick={() => revokeMutation.mutate(s.familyId)}
                  title="Revoke session"
                >
                  <HiOutlineTrash className="h-4 w-4" />
                </Button>
              )}
            </div>
          ))}
          {!sessions.length && (
            <p className="text-xs text-muted-foreground">No active refresh sessions found.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Appearance &amp; Workspace</CardTitle>
        </CardHeader>
        <CardContent className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium">Dark Mode</p>
            <p className="text-xs text-muted-foreground">
              Active workspace: {activeWorkspace?.name}
            </p>
          </div>
          <Switch checked={darkMode} onCheckedChange={toggleDarkMode} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Password &amp; Sign-in Method</CardTitle>
        </CardHeader>
        <CardContent>
          {user?.authProvider === "GOOGLE" ? (
            <p className="text-xs text-muted-foreground">
              You signed up with Google OAuth. To add a password for email login, use{" "}
              <strong>Forgot Password?</strong> on the login screen anytime.
            </p>
          ) : (
            <form onSubmit={changePassword} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label>Current Password</Label>
                  <Input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="mt-1.5"
                    required
                  />
                </div>
                <div>
                  <Label>New Password (min 8 chars)</Label>
                  <Input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    minLength={8}
                    className="mt-1.5"
                    required
                  />
                </div>
              </div>
              <Button type="submit" variant="secondary" size="sm">
                Update Password &amp; Rotate Sessions
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
