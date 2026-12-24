import { useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/primitives";
import { RoleBadge, UserAvatar } from "@/components/shared";

export function SettingsPage() {
  const { user, activeWorkspace, role, darkMode, toggleDarkMode, refreshSession } = useAuth();
  const [name, setName] = useState(user?.name || "");
  const [jobTitle, setJobTitle] = useState(user?.jobTitle || "");
  const [bio, setBio] = useState(user?.bio || "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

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

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings & Security</h1>
        <p className="text-sm text-muted-foreground">
          Manage your profile, theme preferences, and JWT session credentials.
        </p>
      </div>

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
            <Button type="submit" size="sm">Save Profile</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Appearance & Workspace</CardTitle>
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
          <CardTitle>Change Password</CardTitle>
        </CardHeader>
        <CardContent>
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
              Update Password & Rotate Sessions
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
