import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, formatDistanceToNow } from "date-fns";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  Activity01Icon,
  AlertCircleIcon,
  ArrowRight01Icon,
  CheckmarkCircle02Icon,
  Copy01Icon,
  Delete01Icon,
  GitBranchIcon,
  GitCommitIcon,
  GithubIcon,
  GitPullRequestIcon,
  Key01Icon,
  Plug01Icon,
  PlusSignIcon,
  RefreshIcon,
  SentIcon,
  WebhookIcon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import {
  WEBHOOK_EVENTS,
  type ApiKeyDTO,
  type WebhookDTO,
  type WebhookEvent,
} from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/utils";
import { Input, Label } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from "@/components/ui/primitives";

type IntegrationsTab = "github" | "webhooks" | "keys";

interface GithubStatusDTO {
  enabled: boolean;
  lastSyncAt: string | null;
  webhookUrl: string;
  webhookSecret: string | null;
  mappedSpaces: {
    id: string;
    name: string;
    key: string;
    color: string;
    githubRepo: string | null;
    githubAutoComplete: boolean;
    githubPostToChannel: boolean;
  }[];
  recentEvents: {
    id: string;
    action: string;
    summary: string;
    createdAt: string;
  }[];
}

const OTHER_CONNECTORS = [
  {
    name: "Slack",
    desc: "Mirror channel updates and task alerts into Slack channels.",
    status: "Planned",
  },
  {
    name: "Google Calendar",
    desc: "Two-way sync for task deadlines and team meetings.",
    status: "Planned",
  },
  {
    name: "Figma",
    desc: "Preview frames and design status directly inside Docs & Links.",
    status: "Planned",
  },
  {
    name: "Linear / Jira",
    desc: "Import issues and mirror status transitions across trackers.",
    status: "Planned",
  },
  {
    name: "CI / Deploy Alerts",
    desc: "Send Vercel, Railway, or GitHub Actions build events via webhooks.",
    status: "Via webhook",
  },
];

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

export function IntegrationsPage() {
  const { activeWorkspace, can } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const wid = activeWorkspace?.workspaceId;
  const canManage = can("integrations:manage");
  const [tab, setTab] = useState<IntegrationsTab>("github");
  const [revealSecret, setRevealSecret] = useState(false);

  // Webhook creation state
  const [whName, setWhName] = useState("");
  const [whUrl, setWhUrl] = useState("");
  const [whEvents, setWhEvents] = useState<WebhookEvent[]>([
    "task.created",
    "task.status_changed",
  ]);
  const [newWhSecret, setNewWhSecret] = useState<string | null>(null);
  const [expandedWhId, setExpandedWhId] = useState<string | null>(null);

  // API key creation state
  const [keyName, setKeyName] = useState("");
  const [keyExpiry, setKeyExpiry] = useState("never");
  const [newApiKey, setNewApiKey] = useState<string | null>(null);

  const { data: ghStatus } = useQuery({
    queryKey: ["github-status", wid],
    queryFn: () =>
      api.get<GithubStatusDTO>(`/workspaces/${wid}/integrations/github/status`),
    enabled: Boolean(wid),
  });

  const { data: webhooks = [] } = useQuery({
    queryKey: ["webhooks", wid],
    queryFn: () => api.get<WebhookDTO[]>(`/workspaces/${wid}/webhooks`),
    enabled: Boolean(wid && canManage && tab === "webhooks"),
  });

  const { data: apiKeys = [] } = useQuery({
    queryKey: ["api-keys", wid],
    queryFn: () => api.get<ApiKeyDTO[]>(`/workspaces/${wid}/api-keys`),
    enabled: Boolean(wid && canManage && tab === "keys"),
  });

  const toggleGithubMutation = useMutation({
    mutationFn: (enabled: boolean) =>
      api.post(`/workspaces/${wid}/integrations`, {
        provider: "GITHUB",
        enabled,
        config: {},
      }),
    onSuccess: (_res, enabled) => {
      toast.success(
        enabled ? "GitHub automation enabled" : "GitHub automation paused"
      );
      qc.invalidateQueries({ queryKey: ["github-status", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const rotateSecretMutation = useMutation({
    mutationFn: () =>
      api.post<{ ok: boolean; webhookSecret: string }>(
        `/workspaces/${wid}/integrations/GITHUB/rotate-secret`
      ),
    onSuccess: () => {
      setRevealSecret(true);
      toast.success("Webhook secret rotated — update it in GitHub");
      qc.invalidateQueries({ queryKey: ["github-status", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const createWebhookMutation = useMutation({
    mutationFn: () =>
      api.post<WebhookDTO & { secret?: string }>(`/workspaces/${wid}/webhooks`, {
        name: whName.trim(),
        url: whUrl.trim(),
        events: whEvents,
        active: true,
      }),
    onSuccess: (created) => {
      setWhName("");
      setWhUrl("");
      setNewWhSecret(created.secret ?? null);
      toast.success("Webhook endpoint created");
      qc.invalidateQueries({ queryKey: ["webhooks", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const testWebhookMutation = useMutation({
    mutationFn: (id: string) =>
      api.post(`/workspaces/${wid}/webhooks/${id}/test`),
    onSuccess: () => {
      toast.success("Test ping dispatched");
      qc.invalidateQueries({ queryKey: ["webhooks", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteWebhookMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/workspaces/${wid}/webhooks/${id}`),
    onSuccess: () => {
      toast.success("Webhook deleted");
      qc.invalidateQueries({ queryKey: ["webhooks", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const createKeyMutation = useMutation({
    mutationFn: () =>
      api.post<ApiKeyDTO & { key?: string }>(`/workspaces/${wid}/api-keys`, {
        name: keyName.trim(),
        expiresInDays: keyExpiry === "never" ? undefined : Number(keyExpiry),
      }),
    onSuccess: (created) => {
      setKeyName("");
      setNewApiKey(created.key ?? null);
      toast.success("API key generated");
      qc.invalidateQueries({ queryKey: ["api-keys", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteKeyMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/workspaces/${wid}/api-keys/${id}`),
    onSuccess: () => {
      toast.success("API key revoked");
      qc.invalidateQueries({ queryKey: ["api-keys", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const copyText = async (val: string, label: string) => {
    try {
      await navigator.clipboard.writeText(val);
      toast.success(`${label} copied`);
    } catch {
      toast.error(`Could not copy ${label.toLowerCase()}`);
    }
  };

  const toggleEvent = (ev: WebhookEvent) => {
    setWhEvents((prev) =>
      prev.includes(ev) ? prev.filter((x) => x !== ev) : [...prev, ev]
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div>
        <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#0f172a] dark:text-white">
          Integrations &amp; Plugins
        </h1>
        <p className="mt-1 text-[13px] text-[#71717a] dark:text-[#a1a1aa]">
          Connect GitHub for automated dev updates, configure outgoing webhooks, and manage workspace API keys.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-[#e6e7eb] dark:border-[#232327]">
        {(
          [
            { id: "github", label: "GitHub & plugins", icon: Plug01Icon },
            { id: "webhooks", label: "Webhooks", icon: WebhookIcon },
            { id: "keys", label: "API keys", icon: Key01Icon },
          ] as const
        ).map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={cn(
                "relative flex shrink-0 items-center gap-1.5 px-3 py-2.5 text-[12.5px] font-medium transition-colors",
                active
                  ? "text-[#0f172a] dark:text-white"
                  : "text-[#71717a] hover:text-[#0f172a] dark:text-[#8e8e96] dark:hover:text-white"
              )}
            >
              <HIcon icon={t.icon} size={14} />
              {t.label}
              {active && (
                <span className="absolute bottom-[-1px] left-0 right-0 h-[2px] rounded-full bg-[#0f172a] dark:bg-white" />
              )}
            </button>
          );
        })}
      </div>

      {/* ---- GitHub & Plugins Tab ---- */}
      {tab === "github" && (
        <div className="space-y-4">
          {/* GitHub Automation Card */}
          <div className="rounded-[14px] border border-[#e5e7eb] bg-white p-5 dark:border-[#232327] dark:bg-[#141418]">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#eceef1] pb-4 dark:border-[#232327]">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-[#e5e7eb] bg-[#f9f9f8] text-[#0f172a] dark:border-[#27272c] dark:bg-[#1b1b20] dark:text-white">
                  <HIcon icon={GithubIcon} size={20} />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-[15px] font-semibold text-[#0f172a] dark:text-white">
                      GitHub Automation
                    </h2>
                    {ghStatus?.enabled ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10.5px] font-medium text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        Active
                      </span>
                    ) : (
                      <span className="rounded-full border border-[#e5e7eb] bg-[#f9f9f8] px-2 py-0.5 text-[10.5px] font-medium text-[#71717a] dark:border-[#27272c] dark:bg-[#1b1b20] dark:text-[#a1a1aa]">
                        Off
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[12.5px] text-[#71717a] dark:text-[#a1a1aa]">
                    Auto-create tasks from Issues, move cards on PRs/commits, attach links, and post real-time updates to linked channels.
                  </p>
                </div>
              </div>

              {canManage && (
                <div className="flex items-center gap-2">
                  <span className="text-[12px] text-[#71717a]">
                    {ghStatus?.enabled ? "Enabled" : "Disabled"}
                  </span>
                  <Switch
                    checked={Boolean(ghStatus?.enabled)}
                    disabled={toggleGithubMutation.isPending}
                    onCheckedChange={(checked) => toggleGithubMutation.mutate(checked)}
                  />
                </div>
              )}
            </div>

            {/* Workflow steps */}
            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div className="rounded-[10px] border border-[#eceef1] bg-[#fafafa] p-3 dark:border-[#232327] dark:bg-[#18181d]">
                <div className="flex items-center gap-1.5 text-[12px] font-medium text-[#0f172a] dark:text-white">
                  <HIcon icon={AlertCircleIcon} size={13} className="text-[#71717a]" />
                  Issues → Tasks
                </div>
                <p className="mt-1 text-[11.5px] text-[#71717a] dark:text-[#8e8e96]">
                  Opened issues auto-create a card in To Do with labels and assignee.
                </p>
              </div>
              <div className="rounded-[10px] border border-[#eceef1] bg-[#fafafa] p-3 dark:border-[#232327] dark:bg-[#18181d]">
                <div className="flex items-center gap-1.5 text-[12px] font-medium text-[#0f172a] dark:text-white">
                  <HIcon icon={GitCommitIcon} size={13} className="text-[#71717a]" />
                  Commits &amp; Draft PRs
                </div>
                <p className="mt-1 text-[11.5px] text-[#71717a] dark:text-[#8e8e96]">
                  Mentioning <code className="font-mono text-[11px]">KEY-42</code> moves cards to In Progress and logs activity.
                </p>
              </div>
              <div className="rounded-[10px] border border-[#eceef1] bg-[#fafafa] p-3 dark:border-[#232327] dark:bg-[#18181d]">
                <div className="flex items-center gap-1.5 text-[12px] font-medium text-[#0f172a] dark:text-white">
                  <HIcon icon={GitPullRequestIcon} size={13} className="text-[#71717a]" />
                  PR Review &amp; Merge
                </div>
                <p className="mt-1 text-[11.5px] text-[#71717a] dark:text-[#8e8e96]">
                  Ready PRs move to Review; merged PRs move to Review or Completed per space.
                </p>
              </div>
            </div>

            {/* Webhook setup details (Admin/Owner) */}
            {canManage && ghStatus ? (
              <div className="mt-4 space-y-3 rounded-[12px] border border-[#eceef1] bg-[#fafafa] p-4 dark:border-[#232327] dark:bg-[#18181d]">
                <p className="text-[12.5px] font-semibold text-[#0f172a] dark:text-white">
                  GitHub repository webhook setup
                </p>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div className="space-y-1">
                    <Label>Payload URL</Label>
                    <div className="flex items-center gap-1.5">
                      <input
                        readOnly
                        value={ghStatus.webhookUrl}
                        className="h-8 flex-1 rounded-[8px] border border-[#e2e5ea] bg-white px-2.5 font-mono text-[11.5px] text-[#374151] outline-none dark:border-[#27272c] dark:bg-[#111114] dark:text-[#d4d4d8]"
                      />
                      <button
                        type="button"
                        onClick={() => copyText(ghStatus.webhookUrl, "Webhook URL")}
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border border-[#e5e7eb] bg-white text-[#52525b] hover:bg-[#f2f3f5] dark:border-[#27272c] dark:bg-[#111114]"
                      >
                        <HIcon icon={Copy01Icon} size={13} />
                      </button>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label>Webhook secret (HMAC-SHA256)</Label>
                    <div className="flex items-center gap-1.5">
                      <input
                        readOnly
                        type={revealSecret ? "text" : "password"}
                        value={ghStatus.webhookSecret || ""}
                        placeholder="Click rotate to generate secret"
                        className="h-8 flex-1 rounded-[8px] border border-[#e2e5ea] bg-white px-2.5 font-mono text-[11.5px] text-[#374151] outline-none dark:border-[#27272c] dark:bg-[#111114] dark:text-[#d4d4d8]"
                      />
                      {ghStatus.webhookSecret && (
                        <>
                          <button
                            type="button"
                            onClick={() => setRevealSecret((v) => !v)}
                            className="h-8 shrink-0 rounded-[8px] border border-[#e5e7eb] bg-white px-2.5 text-[11.5px] font-medium text-[#52525b] hover:bg-[#f2f3f5] dark:border-[#27272c] dark:bg-[#111114]"
                          >
                            {revealSecret ? "Hide" : "Show"}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              copyText(ghStatus.webhookSecret!, "Webhook secret")
                            }
                            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border border-[#e5e7eb] bg-white text-[#52525b] hover:bg-[#f2f3f5] dark:border-[#27272c] dark:bg-[#111114]"
                          >
                            <HIcon icon={Copy01Icon} size={13} />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        disabled={rotateSecretMutation.isPending}
                        onClick={() => rotateSecretMutation.mutate()}
                        title="Generate / rotate secret"
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border border-[#e5e7eb] bg-white text-[#52525b] hover:bg-[#f2f3f5] disabled:opacity-40 dark:border-[#27272c] dark:bg-[#111114]"
                      >
                        <HIcon icon={RefreshIcon} size={13} />
                      </button>
                    </div>
                  </div>
                </div>
                <p className="text-[11.5px] text-[#71717a] dark:text-[#8e8e96]">
                  In GitHub: Repo → Settings → Webhooks → Add webhook → Content type{" "}
                  <code className="font-mono">application/json</code> → Select{" "}
                  <strong>Issues</strong>, <strong>Pull requests</strong>, and{" "}
                  <strong>Pushes</strong>. Last event:{" "}
                  {ghStatus.lastSyncAt
                    ? formatDistanceToNow(new Date(ghStatus.lastSyncAt), { addSuffix: true })
                    : "never received"}
                  .
                </p>
              </div>
            ) : (
              <p className="mt-4 text-[12px] text-[#71717a]">
                Only workspace Owners and Admins can view webhook credentials and toggle workspace integrations.
              </p>
            )}

            {/* Mapped Work Spaces */}
            <div className="mt-4 border-t border-[#eceef1] pt-4 dark:border-[#232327]">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[13px] font-semibold text-[#0f172a] dark:text-white">
                  Mapped Work Spaces ({ghStatus?.mappedSpaces.length ?? 0})
                </h3>
                <button
                  type="button"
                  onClick={() => navigate("/app/projects")}
                  className="inline-flex items-center gap-1 text-[12px] font-medium text-[#52525b] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:text-white"
                >
                  Open a space → Plugins
                  <HIcon icon={ArrowRight01Icon} size={12} />
                </button>
              </div>
              {ghStatus && ghStatus.mappedSpaces.length > 0 ? (
                <div className="mt-2.5 divide-y divide-[#eceef1] rounded-[10px] border border-[#e5e7eb] dark:divide-[#232327] dark:border-[#232327]">
                  {ghStatus.mappedSpaces.map((sp) => (
                    <button
                      key={sp.id}
                      type="button"
                      onClick={() => navigate(`/app/tasks?project=${sp.id}`)}
                      className="flex w-full flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-left transition hover:bg-[#fafafa] dark:hover:bg-[#18181d]"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                          style={{ backgroundColor: sp.color }}
                        />
                        <span className="truncate text-[13px] font-medium text-[#0f172a] dark:text-white">
                          {sp.name}
                        </span>
                        <span className="font-mono text-[11px] text-[#8b8f98]">
                          {sp.key}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-[#52525b] dark:text-[#a1a1aa]">
                        <span className="inline-flex items-center gap-1 font-mono">
                          <HIcon icon={GitBranchIcon} size={11.5} />
                          {sp.githubRepo}
                        </span>
                        <span className="rounded-full border border-[#e5e7eb] bg-[#f9f9f8] px-2 py-0.5 text-[10.5px] dark:border-[#27272c] dark:bg-[#1b1b20]">
                          {sp.githubAutoComplete ? "Auto-complete" : "Review first"}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-[12px] text-[#71717a] dark:text-[#8e8e96]">
                  No Work Space is linked to a GitHub repository yet. Open any space and go to its <strong>Plugins</strong> tab to map <code className="font-mono">owner/repo</code>.
                </p>
              )}
            </div>

            {/* Recent GitHub activity */}
            {ghStatus && ghStatus.recentEvents.length > 0 && (
              <div className="mt-4 border-t border-[#eceef1] pt-4 dark:border-[#232327]">
                <h3 className="flex items-center gap-1.5 text-[13px] font-semibold text-[#0f172a] dark:text-white">
                  <HIcon icon={Activity01Icon} size={13} className="text-[#71717a]" />
                  Recent GitHub events
                </h3>
                <div className="mt-2 space-y-1.5">
                  {ghStatus.recentEvents.slice(0, 8).map((ev) => (
                    <div
                      key={ev.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[#eceef1] bg-[#fafafa] px-3 py-2 text-[12px] dark:border-[#232327] dark:bg-[#18181d]"
                    >
                      <span className="text-[#27272a] dark:text-[#e4e4e7]">
                        {ev.summary}
                      </span>
                      <span className="shrink-0 text-[11px] text-[#8b8f98]">
                        {formatDistanceToNow(new Date(ev.createdAt), { addSuffix: true })}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Honest Additional Connectors */}
          <div className="rounded-[14px] border border-[#e5e7eb] bg-white p-5 dark:border-[#232327] dark:bg-[#141418]">
            <h2 className="text-[14px] font-semibold text-[#0f172a] dark:text-white">
              More connectors
            </h2>
            <p className="mt-0.5 text-[12px] text-[#71717a] dark:text-[#a1a1aa]">
              Additional native plugins on the roadmap. Outgoing webhooks work with any external service today.
            </p>
            <div className="mt-3.5 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {OTHER_CONNECTORS.map((c) => (
                <div
                  key={c.name}
                  className="flex flex-col rounded-[12px] border border-[#eceef1] bg-[#fafafa] p-3.5 dark:border-[#232327] dark:bg-[#18181d]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold text-[#0f172a] dark:text-white">
                      {c.name}
                    </span>
                    <span className="rounded-full border border-[#e5e7eb] bg-white px-2 py-0.5 text-[10.5px] font-medium text-[#71717a] dark:border-[#27272c] dark:bg-[#141418] dark:text-[#a1a1aa]">
                      {c.status}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[12px] text-[#71717a] dark:text-[#8e8e96]">
                    {c.desc}
                  </p>
                  {c.status === "Via webhook" && (
                    <button
                      type="button"
                      onClick={() => setTab("webhooks")}
                      className="mt-auto pt-3 text-left text-[12px] font-medium text-[#0f172a] hover:underline dark:text-white"
                    >
                      Configure webhook →
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ---- Webhooks Tab ---- */}
      {tab === "webhooks" && (
        !canManage ? (
          <div className="rounded-[14px] border border-[#e5e7eb] bg-white px-5 py-10 text-center text-[13px] text-[#71717a] dark:border-[#232327] dark:bg-[#141418]">
            Only workspace Owners and Admins can manage outgoing webhooks.
          </div>
        ) : (
          <div className="space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!whName.trim() || !whUrl.trim() || !whEvents.length) return;
                createWebhookMutation.mutate();
              }}
              className="rounded-[14px] border border-[#e5e7eb] bg-white p-5 dark:border-[#232327] dark:bg-[#141418]"
            >
              <h2 className="text-[14px] font-semibold text-[#0f172a] dark:text-white">
                Add outgoing webhook
              </h2>
              <p className="mt-0.5 text-[12px] text-[#71717a] dark:text-[#a1a1aa]">
                Receive HMAC-signed HTTP POST payloads whenever workspace events occur.
              </p>
              <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="wh-name">Name</Label>
                  <Input
                    id="wh-name"
                    value={whName}
                    onChange={(e) => setWhName(e.target.value)}
                    placeholder="e.g. Deploy notifications"
                    className="h-9 rounded-[9px] text-[13px]"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="wh-url">Endpoint URL</Label>
                  <Input
                    id="wh-url"
                    type="url"
                    value={whUrl}
                    onChange={(e) => setWhUrl(e.target.value)}
                    placeholder="https://example.com/webhooks/taskly"
                    className="h-9 rounded-[9px] font-mono text-[12.5px]"
                  />
                </div>
              </div>
              <div className="mt-3 space-y-1.5">
                <Label>Subscribed events</Label>
                <div className="flex flex-wrap gap-1.5">
                  {WEBHOOK_EVENTS.map((ev) => {
                    const active = whEvents.includes(ev);
                    return (
                      <button
                        key={ev}
                        type="button"
                        onClick={() => toggleEvent(ev)}
                        className={cn(
                          "rounded-[7px] border px-2.5 py-1 font-mono text-[11px] transition-colors",
                          active
                            ? "border-[#111113] bg-[#111113] text-white dark:border-white dark:bg-white dark:text-[#0a0a0a]"
                            : "border-[#e5e7eb] bg-[#fafafa] text-[#52525b] hover:bg-[#f2f3f5] dark:border-[#27272c] dark:bg-[#18181d] dark:text-[#a1a1aa]"
                        )}
                      >
                        {ev}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="mt-4 flex justify-end">
                <button
                  type="submit"
                  disabled={!whName.trim() || !whUrl.trim() || !whEvents.length || createWebhookMutation.isPending}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#0b6ef6] px-4 text-[12.5px] font-medium text-white hover:bg-[#095bd1] disabled:opacity-50"
                >
                  <HIcon icon={PlusSignIcon} size={13} />
                  Create webhook
                </button>
              </div>
              {newWhSecret && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-[12px] text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">
                  <div className="flex min-w-0 items-center gap-2">
                    <HIcon icon={CheckmarkCircle02Icon} size={14} />
                    <span>Signing secret (shown once):</span>
                    <code className="truncate rounded bg-white px-2 py-0.5 font-mono text-[11.5px] text-[#0f172a] dark:bg-[#111114] dark:text-white">
                      {newWhSecret}
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText(newWhSecret, "Signing secret")}
                    className="inline-flex h-7 items-center gap-1 rounded-[7px] border border-emerald-300 bg-white px-2.5 font-medium dark:border-emerald-800 dark:bg-[#111114]"
                  >
                    <HIcon icon={Copy01Icon} size={12} />
                    Copy
                  </button>
                </div>
              )}
            </form>

            <div className="rounded-[14px] border border-[#e5e7eb] bg-white dark:border-[#232327] dark:bg-[#141418]">
              <div className="border-b border-[#eceef1] px-5 py-3 dark:border-[#232327]">
                <h3 className="text-[13.5px] font-semibold text-[#0f172a] dark:text-white">
                  Endpoints ({webhooks.length})
                </h3>
              </div>
              {webhooks.length === 0 ? (
                <p className="px-5 py-8 text-center text-[12.5px] text-[#71717a]">
                  No outgoing webhooks configured yet.
                </p>
              ) : (
                <div className="divide-y divide-[#eceef1] dark:divide-[#232327]">
                  {webhooks.map((wh) => {
                    const expanded = expandedWhId === wh.id;
                    return (
                      <div key={wh.id} className="px-5 py-3.5">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[13.5px] font-semibold text-[#0f172a] dark:text-white">
                                {wh.name}
                              </span>
                              <span className="rounded-full border border-[#e5e7eb] bg-[#f9f9f8] px-2 py-0.5 text-[10.5px] text-[#52525b] dark:border-[#27272c] dark:bg-[#1b1b20] dark:text-[#a1a1aa]">
                                {wh.active ? "Active" : "Paused"}
                              </span>
                            </div>
                            <p className="mt-0.5 truncate font-mono text-[11.5px] text-[#71717a]">
                              {wh.url} · {wh.secretPreview}
                            </p>
                            <div className="mt-2 flex flex-wrap gap-1">
                              {wh.events.map((ev) => (
                                <span
                                  key={ev}
                                  className="rounded border border-[#eceef1] bg-[#fafafa] px-1.5 py-0.5 font-mono text-[10px] text-[#52525b] dark:border-[#232327] dark:bg-[#18181d] dark:text-[#a1a1aa]"
                                >
                                  {ev}
                                </span>
                              ))}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setExpandedWhId(expanded ? null : wh.id)}
                              className="h-7 rounded-[7px] border border-[#e5e7eb] bg-white px-2.5 text-[11.5px] font-medium text-[#374151] hover:bg-[#f2f3f5] dark:border-[#27272c] dark:bg-[#1a1a1f] dark:text-[#d4d4d8]"
                            >
                              Logs ({wh.deliveries.length})
                            </button>
                            <button
                              type="button"
                              disabled={testWebhookMutation.isPending}
                              onClick={() => testWebhookMutation.mutate(wh.id)}
                              className="inline-flex h-7 items-center gap-1 rounded-[7px] border border-[#e5e7eb] bg-white px-2.5 text-[11.5px] font-medium text-[#374151] hover:bg-[#f2f3f5] dark:border-[#27272c] dark:bg-[#1a1a1f] dark:text-[#d4d4d8]"
                            >
                              <HIcon icon={SentIcon} size={11} />
                              Ping
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteWebhookMutation.mutate(wh.id)}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-[7px] border border-[#e5e7eb] text-[#71717a] hover:bg-rose-50 hover:text-rose-600 dark:border-[#27272c]"
                            >
                              <HIcon icon={Delete01Icon} size={13} />
                            </button>
                          </div>
                        </div>
                        {expanded && (
                          <div className="mt-3 space-y-1 rounded-[10px] border border-[#eceef1] bg-[#fafafa] p-2.5 dark:border-[#232327] dark:bg-[#18181d]">
                            {wh.deliveries.length === 0 ? (
                              <p className="px-2 py-2 text-[11.5px] text-[#71717a]">
                                No deliveries yet. Click Ping to test.
                              </p>
                            ) : (
                              wh.deliveries.map((d) => (
                                <div
                                  key={d.id}
                                  className="flex flex-wrap items-center justify-between gap-2 px-2 py-1 text-[11.5px]"
                                >
                                  <span className="font-mono text-[#374151] dark:text-[#d4d4d8]">
                                    {d.event}
                                  </span>
                                  <div className="flex items-center gap-3 text-[#71717a]">
                                    <span
                                      className={
                                        d.success ? "text-emerald-600" : "text-rose-600"
                                      }
                                    >
                                      {d.statusCode ?? "ERR"}
                                    </span>
                                    <span>{d.durationMs ?? 0}ms</span>
                                    <span>
                                      {format(new Date(d.createdAt), "MMM d HH:mm")}
                                    </span>
                                  </div>
                                </div>
                              ))
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )
      )}

      {/* ---- API Keys Tab ---- */}
      {tab === "keys" && (
        !canManage ? (
          <div className="rounded-[14px] border border-[#e5e7eb] bg-white px-5 py-10 text-center text-[13px] text-[#71717a] dark:border-[#232327] dark:bg-[#141418]">
            Only workspace Owners and Admins can manage API keys.
          </div>
        ) : (
          <div className="space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!keyName.trim()) return;
                createKeyMutation.mutate();
              }}
              className="rounded-[14px] border border-[#e5e7eb] bg-white p-5 dark:border-[#232327] dark:bg-[#141418]"
            >
              <h2 className="text-[14px] font-semibold text-[#0f172a] dark:text-white">
                Generate API key
              </h2>
              <p className="mt-0.5 text-[12px] text-[#71717a] dark:text-[#a1a1aa]">
                Use workspace API keys to automate tasks or integrate scripts and CI pipelines.
              </p>
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-12">
                <div className="space-y-1.5 sm:col-span-6">
                  <Label htmlFor="key-name">Key label</Label>
                  <Input
                    id="key-name"
                    value={keyName}
                    onChange={(e) => setKeyName(e.target.value)}
                    placeholder="e.g. GitHub Actions Bot"
                    className="h-9 rounded-[9px] text-[13px]"
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-3">
                  <Label>Expiration</Label>
                  <Select value={keyExpiry} onValueChange={setKeyExpiry}>
                    <SelectTrigger className="h-9 rounded-[9px] text-[12.5px] shadow-none">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="never">Never</SelectItem>
                      <SelectItem value="30">30 days</SelectItem>
                      <SelectItem value="90">90 days</SelectItem>
                      <SelectItem value="365">1 year</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-end sm:col-span-3">
                  <button
                    type="submit"
                    disabled={!keyName.trim() || createKeyMutation.isPending}
                    className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-[9px] bg-[#0b6ef6] px-3 text-[12.5px] font-medium text-white hover:bg-[#095bd1] disabled:opacity-50"
                  >
                    Generate key
                  </button>
                </div>
              </div>
              {newApiKey && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-[12px] text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">
                  <div className="flex min-w-0 items-center gap-2">
                    <HIcon icon={CheckmarkCircle02Icon} size={14} />
                    <span>API key (copy now — shown once):</span>
                    <code className="truncate rounded bg-white px-2 py-0.5 font-mono text-[11.5px] text-[#0f172a] dark:bg-[#111114] dark:text-white">
                      {newApiKey}
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText(newApiKey, "API key")}
                    className="inline-flex h-7 items-center gap-1 rounded-[7px] border border-emerald-300 bg-white px-2.5 font-medium dark:border-emerald-800 dark:bg-[#111114]"
                  >
                    <HIcon icon={Copy01Icon} size={12} />
                    Copy
                  </button>
                </div>
              )}
            </form>

            <div className="rounded-[14px] border border-[#e5e7eb] bg-white dark:border-[#232327] dark:bg-[#141418]">
              <div className="border-b border-[#eceef1] px-5 py-3 dark:border-[#232327]">
                <h3 className="text-[13.5px] font-semibold text-[#0f172a] dark:text-white">
                  Active keys ({apiKeys.length})
                </h3>
              </div>
              {apiKeys.length === 0 ? (
                <p className="px-5 py-8 text-center text-[12.5px] text-[#71717a]">
                  No API keys created yet.
                </p>
              ) : (
                <div className="divide-y divide-[#eceef1] dark:divide-[#232327]">
                  {apiKeys.map((k) => (
                    <div
                      key={k.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
                    >
                      <div>
                        <p className="text-[13px] font-medium text-[#0f172a] dark:text-white">
                          {k.name}
                        </p>
                        <p className="mt-0.5 font-mono text-[11.5px] text-[#71717a]">
                          {k.prefix}•••••• · Created{" "}
                          {format(new Date(k.createdAt), "MMM d, yyyy")}
                          {k.expiresAt
                            ? ` · Expires ${format(new Date(k.expiresAt), "MMM d, yyyy")}`
                            : " · Never expires"}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteKeyMutation.mutate(k.id)}
                        className="inline-flex h-7 items-center gap-1 rounded-[7px] border border-[#e5e7eb] bg-white px-2.5 text-[11.5px] font-medium text-[#71717a] hover:bg-rose-50 hover:text-rose-600 dark:border-[#27272c] dark:bg-[#1a1a1f]"
                      >
                        <HIcon icon={Delete01Icon} size={12} />
                        Revoke
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )
      )}
    </div>
  );
}
