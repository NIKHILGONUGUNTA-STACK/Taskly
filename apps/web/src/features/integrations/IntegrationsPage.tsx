import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  HiOutlineBolt,
  HiOutlineKey,
  HiOutlineTrash,
} from "react-icons/hi2";
import { FaGithub, FaGoogle, FaJira, FaSlack } from "react-icons/fa6";
import { SiLinear } from "react-icons/si";
import { BsMicrosoftTeams } from "react-icons/bs";
import { toast } from "sonner";
import {
  WEBHOOK_EVENTS,
  type ApiKeyDTO,
  type IntegrationDTO,
  type IntegrationProvider,
  type WebhookDTO,
  type WebhookEvent,
} from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label } from "@/components/ui/input";
import { Switch } from "@/components/ui/primitives";

const PROVIDER_META: Record<
  IntegrationProvider,
  { label: string; desc: string; icon: React.ComponentType<{ className?: string }> }
> = {
  GITHUB: { label: "GitHub", desc: "Auto-sync PRs, issues, and status transitions.", icon: FaGithub },
  SLACK: { label: "Slack", desc: "Push task assignments and standups to channels.", icon: FaSlack },
  GOOGLE_CALENDAR: { label: "Google Calendar", desc: "Two-way sync for meetings and deadlines.", icon: FaGoogle },
  JIRA: { label: "Jira", desc: "Mirror epics and engineering backlog tickets.", icon: FaJira },
  LINEAR: { label: "Linear", desc: "Connect engineering cycles and issues.", icon: SiLinear },
  MS_TEAMS: { label: "Microsoft Teams", desc: "Send meeting invites and reminders to Teams.", icon: BsMicrosoftTeams },
  CUSTOM_WEBHOOK: { label: "Custom Webhook", desc: "Sign and receive JSON events via HMAC-SHA256.", icon: HiOutlineBolt },
};

export function IntegrationsPage() {
  const { activeWorkspace, can } = useAuth();
  const qc = useQueryClient();
  const wid = activeWorkspace?.workspaceId;
  const canManage = can("integrations:manage");

  const [hookName, setHookName] = useState("");
  const [hookUrl, setHookUrl] = useState("");
  const [hookEvents, setHookEvents] = useState<WebhookEvent[]>([
    "task.assigned",
    "task.status_changed",
  ]);
  const [keyName, setKeyName] = useState("");
  const [newRawKey, setNewRawKey] = useState<string | null>(null);

  const { data: integrations = [] } = useQuery({
    queryKey: ["integrations", wid],
    queryFn: () => api.get<IntegrationDTO[]>(`/workspaces/${wid}/integrations`),
    enabled: Boolean(wid),
  });

  const { data: webhooks = [] } = useQuery({
    queryKey: ["webhooks", wid],
    queryFn: () => api.get<WebhookDTO[]>(`/workspaces/${wid}/webhooks`),
    enabled: Boolean(wid && canManage),
  });

  const { data: apiKeys = [] } = useQuery({
    queryKey: ["api-keys", wid],
    queryFn: () => api.get<ApiKeyDTO[]>(`/workspaces/${wid}/api-keys`),
    enabled: Boolean(wid && canManage),
  });

  const toggleIntMutation = useMutation({
    mutationFn: ({ provider, enabled }: { provider: IntegrationProvider; enabled: boolean }) =>
      api.post(`/workspaces/${wid}/integrations`, { provider, enabled, config: {} }),
    onSuccess: () => {
      toast.success("Integration updated");
      qc.invalidateQueries({ queryKey: ["integrations", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const createHookMutation = useMutation({
    mutationFn: () =>
      api.post(`/workspaces/${wid}/webhooks`, {
        name: hookName.trim(),
        url: hookUrl.trim(),
        events: hookEvents,
        active: true,
      }),
    onSuccess: () => {
      toast.success("Outbound webhook endpoint registered");
      setHookName("");
      setHookUrl("");
      qc.invalidateQueries({ queryKey: ["webhooks", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const testHookMutation = useMutation({
    mutationFn: (id: string) => api.post(`/workspaces/${wid}/webhooks/${id}/test`),
    onSuccess: () => {
      toast.success("Test ping dispatched — check delivery logs");
      qc.invalidateQueries({ queryKey: ["webhooks", wid] });
    },
  });

  const createKeyMutation = useMutation({
    mutationFn: () =>
      api.post<{ key: string }>(`/workspaces/${wid}/api-keys`, { name: keyName.trim() }),
    onSuccess: (res) => {
      setNewRawKey(res.key);
      setKeyName("");
      toast.success("API key created (shown once!)");
      qc.invalidateQueries({ queryKey: ["api-keys", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Integrations, Webhooks & API Keys</h1>
        <p className="text-sm text-muted-foreground">
          Connect external tools, dispatch HMAC-SHA256 signed webhooks, and issue hashed API keys.
        </p>
      </div>

      {/* Connectors */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {integrations.map((int) => {
          const meta = PROVIDER_META[int.provider];
          const Icon = meta.icon;
          return (
            <Card key={int.provider} className="p-5 space-y-3">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-canvas text-foreground">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-sm font-bold">{meta.label}</p>
                    <Badge variant={int.enabled ? "success" : "outline"} className="mt-0.5">
                      {int.enabled ? "Connected" : "Available"}
                    </Badge>
                  </div>
                </div>
                <Switch
                  checked={int.enabled}
                  disabled={!canManage}
                  onCheckedChange={(checked) =>
                    toggleIntMutation.mutate({ provider: int.provider, enabled: checked })
                  }
                />
              </div>
              <p className="text-xs text-muted-foreground">{meta.desc}</p>
              <p className="truncate rounded-lg bg-canvas px-2 py-1 font-mono text-[10px] text-muted-foreground">
                POST /api/v1/webhooks/inbound/{int.provider.toLowerCase()}/{wid}
              </p>
            </Card>
          );
        })}
      </div>

      {canManage ? (
        <div className="grid gap-5 lg:grid-cols-2">
          {/* Outbound Webhooks */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <HiOutlineBolt className="h-5 w-5 text-primary" />
                Outbound Webhooks
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (hookName.trim() && hookUrl.trim()) createHookMutation.mutate();
                }}
                className="space-y-3 rounded-xl border bg-canvas/50 p-3.5"
              >
                <Input
                  value={hookName}
                  onChange={(e) => setHookName(e.target.value)}
                  placeholder="Webhook name (e.g. Deploy Bot)"
                  required
                />
                <Input
                  value={hookUrl}
                  onChange={(e) => setHookUrl(e.target.value)}
                  placeholder="https://your-service.com/webhooks/taskly"
                  type="url"
                  required
                />
                <div className="flex flex-wrap gap-1.5">
                  {WEBHOOK_EVENTS.slice(0, 6).map((ev) => {
                    const active = hookEvents.includes(ev);
                    return (
                      <button
                        key={ev}
                        type="button"
                        onClick={() =>
                          setHookEvents((prev) =>
                            prev.includes(ev) ? prev.filter((x) => x !== ev) : [...prev, ev]
                          )
                        }
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold transition ${
                          active
                            ? "bg-primary text-primary-foreground"
                            : "border bg-card text-muted-foreground"
                        }`}
                      >
                        {ev}
                      </button>
                    );
                  })}
                </div>
                <Button type="submit" size="sm">Add Webhook</Button>
              </form>

              <div className="space-y-2.5">
                {webhooks.map((w) => (
                  <div key={w.id} className="rounded-xl border p-3 text-xs space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold">{w.name}</p>
                        <p className="truncate text-muted-foreground">{w.url}</p>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => testHookMutation.mutate(w.id)}
                        >
                          Test Ping
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() =>
                            api
                              .delete(`/workspaces/${wid}/webhooks/${w.id}`)
                              .then(() => qc.invalidateQueries({ queryKey: ["webhooks", wid] }))
                          }
                        >
                          <HiOutlineTrash className="h-4 w-4 text-rose-500" />
                        </Button>
                      </div>
                    </div>
                    <p className="font-mono text-[10px] text-muted-foreground">
                      Secret: {w.secretPreview} · Deliveries: {w.deliveries.length}
                    </p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* API Keys */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <HiOutlineKey className="h-5 w-5 text-primary" />
                Workspace API Keys
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (keyName.trim()) createKeyMutation.mutate();
                }}
                className="flex gap-2"
              >
                <Input
                  value={keyName}
                  onChange={(e) => setKeyName(e.target.value)}
                  placeholder="Key label (e.g. CI Pipeline)"
                  required
                />
                <Button type="submit">Generate</Button>
              </form>

              {newRawKey && (
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs">
                  <Label className="text-emerald-700 dark:text-emerald-300">
                    Copy your key now — it is stored SHA-256 hashed and won't be shown again:
                  </Label>
                  <p className="mt-1 break-all font-mono font-semibold">{newRawKey}</p>
                </div>
              )}

              <div className="space-y-2">
                {apiKeys.map((k) => (
                  <div
                    key={k.id}
                    className="flex items-center justify-between rounded-xl border p-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold">{k.name}</p>
                      <p className="font-mono text-muted-foreground">{k.prefix}••••••</p>
                    </div>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() =>
                        api
                          .delete(`/workspaces/${wid}/api-keys/${k.id}`)
                          .then(() => qc.invalidateQueries({ queryKey: ["api-keys", wid] }))
                      }
                    >
                      <HiOutlineTrash className="h-4 w-4 text-rose-500" />
                    </Button>
                  </div>
                ))}
                {!apiKeys.length && (
                  <p className="text-xs text-muted-foreground">No API keys created yet.</p>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      ) : (
        <Card className="p-5 text-xs text-muted-foreground">
          Only workspace Owners and Admins can manage outbound webhooks and API keys.
        </Card>
      )}
    </div>
  );
}
