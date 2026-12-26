import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  Activity01Icon,
  ArrowRight01Icon,
  GitBranchIcon,
  GithubIcon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import type { ProjectDTO } from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { Input, Label } from "@/components/ui/input";
import { Switch } from "@/components/ui/primitives";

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

interface GithubStatusLite {
  enabled: boolean;
  lastSyncAt: string | null;
  recentEvents: {
    id: string;
    action: string;
    summary: string;
    createdAt: string;
  }[];
}

export function SpacePluginsView({ project }: { project: ProjectDTO }) {
  const { activeWorkspace, can } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const wid = activeWorkspace?.workspaceId;
  const canManage = can("projects:manage");

  const [repo, setRepo] = useState(project.githubRepo ?? "");
  const [autoComplete, setAutoComplete] = useState(Boolean(project.githubAutoComplete));
  const [postToChannel, setPostToChannel] = useState(
    project.githubPostToChannel !== undefined ? Boolean(project.githubPostToChannel) : true
  );

  useEffect(() => {
    setRepo(project.githubRepo ?? "");
    setAutoComplete(Boolean(project.githubAutoComplete));
    setPostToChannel(
      project.githubPostToChannel !== undefined ? Boolean(project.githubPostToChannel) : true
    );
  }, [project.id, project.githubRepo, project.githubAutoComplete, project.githubPostToChannel]);

  const { data: ghStatus } = useQuery({
    queryKey: ["github-status", wid],
    queryFn: () =>
      api.get<GithubStatusLite>(`/workspaces/${wid}/integrations/github/status`),
    enabled: Boolean(wid),
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      api.patch(`/workspaces/${wid}/projects/${project.id}`, {
        githubRepo: repo.trim() || null,
        githubAutoComplete: autoComplete,
        githubPostToChannel: postToChannel,
      }),
    onSuccess: () => {
      toast.success("Space plugin settings saved");
      qc.invalidateQueries({ queryKey: ["projects", wid] });
      qc.invalidateQueries({ queryKey: ["github-status", wid] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const repoEvents = (ghStatus?.recentEvents ?? []).filter((e) =>
    repo.trim() ? e.summary.toLowerCase().includes(repo.trim().toLowerCase()) : true
  );

  return (
    <div className="space-y-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!canManage) return;
          saveMutation.mutate();
        }}
        className="rounded-[14px] border border-[#e5e7eb] bg-white p-5 dark:border-[#232327] dark:bg-[#141418]"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#eceef1] pb-4 dark:border-[#232327]">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[#e5e7eb] bg-[#f9f9f8] text-[#0f172a] dark:border-[#27272c] dark:bg-[#1b1b20] dark:text-white">
              <HIcon icon={GithubIcon} size={18} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-[14px] font-semibold text-[#0f172a] dark:text-white">
                  GitHub Repository Sync
                </h3>
                {ghStatus?.enabled && repo.trim() ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10.5px] font-medium text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    Connected
                  </span>
                ) : (
                  <span className="rounded-full border border-[#e5e7eb] bg-[#f9f9f8] px-2 py-0.5 text-[10.5px] font-medium text-[#71717a] dark:border-[#27272c] dark:bg-[#1b1b20] dark:text-[#a1a1aa]">
                    {ghStatus?.enabled ? "Unmapped" : "Workspace integration off"}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-[12px] text-[#71717a] dark:text-[#a1a1aa]">
                Connect a repo to automatically create tasks from issues and move{" "}
                <code className="font-mono">{project.key}-N</code> cards on commits and PRs.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate("/app/integrations")}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-[8px] border border-[#e5e7eb] bg-white px-3 text-[12px] font-medium text-[#374151] transition hover:bg-[#f2f3f5] dark:border-[#27272c] dark:bg-[#1a1a1f] dark:text-[#d4d4d8]"
          >
            Webhook setup
            <HIcon icon={ArrowRight01Icon} size={12} />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <div className="max-w-md space-y-1.5">
            <Label htmlFor="space-gh-repo" className="inline-flex items-center gap-1">
              <HIcon icon={GitBranchIcon} size={12} className="text-[#71717a]" />
              GitHub repository
            </Label>
            <Input
              id="space-gh-repo"
              value={repo}
              onChange={(e) => setRepo(e.target.value)}
              disabled={!canManage}
              placeholder="owner/repo (e.g. nikhil/taskly)"
              className="h-9 rounded-[9px] font-mono text-[12.5px]"
            />
          </div>

          <div className="space-y-3 rounded-[12px] border border-[#eceef1] bg-[#fafafa] p-3.5 dark:border-[#232327] dark:bg-[#18181d]">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-[12.5px] font-medium text-[#0f172a] dark:text-white">
                  Auto-complete on PR merge
                </p>
                <p className="text-[11.5px] text-[#71717a] dark:text-[#8e8e96]">
                  When off (default), merged PRs move tasks to <strong>Review</strong> so a Team Lead approves manually.
                </p>
              </div>
              <Switch
                checked={autoComplete}
                disabled={!canManage}
                onCheckedChange={setAutoComplete}
              />
            </div>
            <div className="flex items-center justify-between gap-4 border-t border-[#e5e7eb] pt-3 dark:border-[#27272c]">
              <div>
                <p className="text-[12.5px] font-medium text-[#0f172a] dark:text-white">
                  Post updates to linked #channel
                </p>
                <p className="text-[11.5px] text-[#71717a] dark:text-[#8e8e96]">
                  Stream issues, PR opens/merges, and referenced commits into this space&apos;s channel automatically.
                </p>
              </div>
              <Switch
                checked={postToChannel}
                disabled={!canManage}
                onCheckedChange={setPostToChannel}
              />
            </div>
          </div>

          {canManage && (
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saveMutation.isPending}
                className="h-8 rounded-full bg-[#0b6ef6] px-4 text-[12.5px] font-medium text-white hover:bg-[#095bd1] disabled:opacity-50"
              >
                {saveMutation.isPending ? "Saving..." : "Save plugin settings"}
              </button>
            </div>
          )}
        </div>
      </form>

      {/* Recent repo activity */}
      <div className="rounded-[14px] border border-[#e5e7eb] bg-white p-5 dark:border-[#232327] dark:bg-[#141418]">
        <h3 className="flex items-center gap-1.5 text-[13.5px] font-semibold text-[#0f172a] dark:text-white">
          <HIcon icon={Activity01Icon} size={14} className="text-[#71717a]" />
          Recent GitHub activity
        </h3>
        {repoEvents.length === 0 ? (
          <p className="mt-2 text-[12px] text-[#71717a] dark:text-[#8e8e96]">
            No GitHub events received for this space yet. Map a repo above and configure your webhook in Integrations.
          </p>
        ) : (
          <div className="mt-2.5 space-y-1.5">
            {repoEvents.slice(0, 6).map((ev) => (
              <div
                key={ev.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[#eceef1] bg-[#fafafa] px-3 py-2 text-[12px] dark:border-[#232327] dark:bg-[#18181d]"
              >
                <span className="text-[#27272a] dark:text-[#e4e4e7]">{ev.summary}</span>
                <span className="shrink-0 text-[11px] text-[#8b8f98]">
                  {formatDistanceToNow(new Date(ev.createdAt), { addSuffix: true })}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Upcoming plugins */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {[
          { name: "CI / Deploy Alerts", desc: "Stream Vercel or GitHub Actions build checks into this space." },
          { name: "Figma Embeds", desc: "Attach live Figma frames inside Docs and Links." },
          { name: "Google Calendar", desc: "Sync space milestones and due dates to your calendar." },
        ].map((p) => (
          <div
            key={p.name}
            className="rounded-[12px] border border-[#eceef1] bg-[#fafafa] p-3.5 dark:border-[#232327] dark:bg-[#18181d]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-semibold text-[#0f172a] dark:text-white">
                {p.name}
              </span>
              <span className="rounded-full border border-[#e5e7eb] bg-white px-2 py-0.5 text-[10px] font-medium text-[#71717a] dark:border-[#27272c] dark:bg-[#141418]">
                Planned
              </span>
            </div>
            <p className="mt-1 text-[11.5px] text-[#71717a] dark:text-[#8e8e96]">{p.desc}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
