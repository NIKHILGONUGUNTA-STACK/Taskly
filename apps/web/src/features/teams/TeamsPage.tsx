import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HiOutlineClipboardDocument, HiOutlinePlus, HiOutlineUserPlus } from "react-icons/hi2";
import { toast } from "sonner";
import {
  WORKSPACE_ROLES,
  type TeamDTO,
  type WorkspaceMemberDTO,
  type WorkspaceRole,
} from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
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
import { AvatarStack, RoleBadge, UserAvatar } from "@/components/shared";

export function TeamsPage() {
  const { activeWorkspace, onlineUserIds, can } = useAuth();
  const qc = useQueryClient();
  const wid = activeWorkspace?.workspaceId;

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteRole, setInviteRole] = useState<WorkspaceRole>("MEMBER");
  const [generatedCode, setGeneratedCode] = useState<string | null>(null);
  const [teamOpen, setTeamOpen] = useState(false);
  const [teamName, setTeamName] = useState("");
  const [teamDesc, setTeamDesc] = useState("");

  const { data: members = [] } = useQuery({
    queryKey: ["members", wid],
    queryFn: () => api.get<WorkspaceMemberDTO[]>(`/workspaces/${wid}/members`),
    enabled: Boolean(wid),
  });

  const { data: teams = [] } = useQuery({
    queryKey: ["teams", wid],
    queryFn: () => api.get<TeamDTO[]>(`/workspaces/${wid}/teams`),
    enabled: Boolean(wid),
  });

  const inviteMutation = useMutation({
    mutationFn: () =>
      api.post<{ code: string }>(`/workspaces/${wid}/invites`, { role: inviteRole }),
    onSuccess: (res) => {
      setGeneratedCode(res.code);
      toast.success("Invite code generated!");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const roleMutation = useMutation({
    mutationFn: ({ mid, role }: { mid: string; role: WorkspaceRole }) =>
      api.patch(`/workspaces/${wid}/members/${mid}/role`, { role }),
    onSuccess: () => {
      toast.success("Member role updated");
      qc.invalidateQueries({ queryKey: ["members", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const createTeamMutation = useMutation({
    mutationFn: () =>
      api.post(`/workspaces/${wid}/teams`, {
        name: teamName.trim(),
        description: teamDesc.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success("Team created");
      setTeamName("");
      setTeamDesc("");
      setTeamOpen(false);
      qc.invalidateQueries({ queryKey: ["teams", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Teams & Role-Based Access</h1>
          <p className="text-sm text-muted-foreground">
            Manage Owner, Admin, Team Lead (TL), Member, and Viewer permissions across your workspace.
          </p>
        </div>
        <div className="flex gap-2">
          {can("teams:manage") && (
            <Button variant="outline" size="sm" onClick={() => setTeamOpen(true)}>
              <HiOutlinePlus className="h-4 w-4" />
              New Team
            </Button>
          )}
          {can("members:invite") && (
            <Button
              size="sm"
              onClick={() => {
                setGeneratedCode(null);
                setInviteOpen(true);
              }}
            >
              <HiOutlineUserPlus className="h-4 w-4" />
              Invite Member
            </Button>
          )}
        </div>
      </div>

      {/* Teams Grid */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {teams.map((t) => (
          <Card key={t.id} className="p-5 space-y-3">
            <div className="flex items-center gap-2.5">
              <span className="h-3 w-3 rounded-full" style={{ backgroundColor: t.color }} />
              <h3 className="text-base font-bold">{t.name}</h3>
            </div>
            <p className="text-xs text-muted-foreground">
              {t.description || "Cross-functional workspace team"}
            </p>
            <div className="flex items-center justify-between border-t pt-3">
              <AvatarStack users={t.members} max={5} />
              <span className="text-xs text-muted-foreground">
                Lead: <strong className="text-foreground">{t.lead?.name || "—"}</strong>
              </span>
            </div>
          </Card>
        ))}
      </div>

      {/* Members RBAC Table */}
      <Card>
        <CardHeader>
          <CardTitle>Workspace Members ({members.length})</CardTitle>
        </CardHeader>
        <CardContent className="divide-y p-0">
          {members.map((m) => (
            <div
              key={m.id}
              className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
            >
              <div className="flex items-center gap-3">
                <UserAvatar
                  user={m.user}
                  size="sm"
                  online={onlineUserIds.includes(m.userId)}
                />
                <div>
                  <p className="text-sm font-semibold">{m.user.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {m.user.jobTitle || m.user.email}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                {can("members:manage") && m.role !== "OWNER" ? (
                  <Select
                    value={m.role}
                    onValueChange={(role) =>
                      roleMutation.mutate({ mid: m.id, role: role as WorkspaceRole })
                    }
                  >
                    <SelectTrigger className="h-8 w-40 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {WORKSPACE_ROLES.filter((r) => r !== "OWNER").map((r) => (
                        <SelectItem key={r} value={r}>
                          {r.replace("_", " ")}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <RoleBadge role={m.role} />
                )}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Generate Invite Code</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Role for invited user</Label>
              <Select
                value={inviteRole}
                onValueChange={(v) => setInviteRole(v as WorkspaceRole)}
              >
                <SelectTrigger className="mt-1.5">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {WORKSPACE_ROLES.filter((r) => r !== "OWNER").map((r) => (
                    <SelectItem key={r} value={r}>{r.replace("_", " ")}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {generatedCode && (
              <div className="flex items-center justify-between rounded-xl border bg-canvas p-3">
                <span className="font-mono text-base font-bold tracking-wider">
                  {generatedCode}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    navigator.clipboard.writeText(generatedCode);
                    toast.success("Copied invite code");
                  }}
                >
                  <HiOutlineClipboardDocument className="h-4 w-4" />
                  Copy
                </Button>
              </div>
            )}
            <DialogFooter>
              <Button onClick={() => inviteMutation.mutate()}>Generate Code</Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={teamOpen} onOpenChange={setTeamOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Team</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (teamName.trim()) createTeamMutation.mutate();
            }}
            className="space-y-3"
          >
            <div>
              <Label>Team Name</Label>
              <Input
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                placeholder="e.g. Growth Engineering"
                className="mt-1.5"
                required
              />
            </div>
            <div>
              <Label>Description</Label>
              <Textarea
                value={teamDesc}
                onChange={(e) => setTeamDesc(e.target.value)}
                className="mt-1.5"
              />
            </div>
            <DialogFooter>
              <Button type="submit">Create Team</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
