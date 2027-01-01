import { useState } from "react";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  Calendar03Icon,
  CloudIcon,
  FigmaIcon,
  Folder01Icon,
  GitBranchIcon,
  GithubIcon,
  Layers01Icon,
  Mail01Icon,
  MessageMultiple01Icon,
  Rocket01Icon,
  SlackIcon,
  Video01Icon,
} from "@hugeicons/core-free-icons";
import { cn } from "@/lib/utils";

type PluginCategory = "ALL" | "CODE" | "MAIL" | "CHAT" | "DESIGN";

interface PluginEntry {
  id: string;
  name: string;
  category: Exclude<PluginCategory, "ALL">;
  categoryLabel: string;
  desc: string;
  icon: IconSvgElement;
}

const PLUGINS: PluginEntry[] = [
  {
    id: "github",
    name: "GitHub",
    category: "CODE",
    categoryLabel: "Code",
    desc: "Sync issues, PR reviews, commits, and automated status updates into spaces.",
    icon: GithubIcon,
  },
  {
    id: "ci-alerts",
    name: "CI / Deploy Alerts",
    category: "CODE",
    categoryLabel: "Code",
    desc: "Stream Vercel, Railway, and GitHub Actions build checks into channels.",
    icon: Rocket01Icon,
  },
  {
    id: "linear",
    name: "Linear",
    category: "CODE",
    categoryLabel: "Code",
    desc: "Import issues and mirror sprint cycles and statuses across boards.",
    icon: Layers01Icon,
  },
  {
    id: "jira",
    name: "Jira",
    category: "CODE",
    categoryLabel: "Code",
    desc: "Sync epics, tickets, and workflow transitions with Docket Work Spaces.",
    icon: GitBranchIcon,
  },
  {
    id: "gmail",
    name: "Gmail",
    category: "MAIL",
    categoryLabel: "Email & Calendar",
    desc: "Turn emails into tasks and sync invites, threads, and reminders.",
    icon: Mail01Icon,
  },
  {
    id: "outlook",
    name: "Outlook",
    category: "MAIL",
    categoryLabel: "Email & Calendar",
    desc: "Connect Microsoft 365 email for tasks, invites, and daily reminders.",
    icon: CloudIcon,
  },
  {
    id: "google-calendar",
    name: "Google Calendar",
    category: "MAIL",
    categoryLabel: "Email & Calendar",
    desc: "Two-way sync for events, task deadlines, and meeting availability.",
    icon: Calendar03Icon,
  },
  {
    id: "slack",
    name: "Slack",
    category: "CHAT",
    categoryLabel: "Messaging",
    desc: "Mirror channel updates, @mentions, and task alerts directly in Slack.",
    icon: SlackIcon,
  },
  {
    id: "ms-teams",
    name: "Microsoft Teams",
    category: "CHAT",
    categoryLabel: "Messaging",
    desc: "Link meetings, workspace notifications, and channel updates with Teams.",
    icon: MessageMultiple01Icon,
  },
  {
    id: "zoom",
    name: "Zoom",
    category: "CHAT",
    categoryLabel: "Messaging",
    desc: "Schedule and launch Zoom calls directly from Calendar and Meetings.",
    icon: Video01Icon,
  },
  {
    id: "figma",
    name: "Figma",
    category: "DESIGN",
    categoryLabel: "Design & Files",
    desc: "Preview live design frames and review status inside Docs and Tasks.",
    icon: FigmaIcon,
  },
  {
    id: "google-drive",
    name: "Google Drive",
    category: "DESIGN",
    categoryLabel: "Design & Files",
    desc: "Attach live Docs, Sheets, and Slides directly as supporting files.",
    icon: Folder01Icon,
  },
];

const CATEGORIES: { id: PluginCategory; label: string }[] = [
  { id: "ALL", label: "All" },
  { id: "CODE", label: "Code" },
  { id: "MAIL", label: "Email & Calendar" },
  { id: "CHAT", label: "Messaging" },
  { id: "DESIGN", label: "Design & Files" },
];

function HIcon({
  icon,
  size = 16,
  className,
}: {
  icon: IconSvgElement;
  size?: number;
  className?: string;
}) {
  return <HugeiconsIcon icon={icon} size={size} strokeWidth={1.65} className={className} />;
}

export function PluginsCatalog({ subtitle }: { subtitle?: string }) {
  const [category, setCategory] = useState<PluginCategory>("ALL");

  const visible =
    category === "ALL" ? PLUGINS : PLUGINS.filter((p) => p.category === category);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-[#0f172a] dark:text-white">
            Plugins
          </h2>
          <p className="mt-0.5 text-[12px] text-[#71717a] dark:text-[#a1a1aa]">
            {subtitle ||
              "Native connectors for your team’s stack are coming soon."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {CATEGORIES.map((c) => {
            const active = category === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategory(c.id)}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition",
                  active
                    ? "border-[#0f172a] bg-[#0f172a] text-white dark:border-white dark:bg-white dark:text-[#0f172a]"
                    : "border-[#e5e7eb] bg-white text-[#52525b] hover:bg-[#f5f6f8] dark:border-[#27272c] dark:bg-[#141418] dark:text-[#a1a1aa] dark:hover:bg-[#1d1d22]"
                )}
              >
                {c.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {visible.map((p) => (
          <div
            key={p.id}
            className="flex flex-col rounded-[14px] border border-[#e5e7eb] bg-white p-4 dark:border-[#232327] dark:bg-[#141418]"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[#eceef1] bg-[#f9f9f8] text-[#0f172a] dark:border-[#27272c] dark:bg-[#1b1b20] dark:text-zinc-100">
                  <HIcon icon={p.icon} size={17} />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold text-[#0f172a] dark:text-white">
                    {p.name}
                  </p>
                  <p className="text-[11px] text-[#8b8f98]">{p.categoryLabel}</p>
                </div>
              </div>
              <span className="shrink-0 rounded-full border border-[#e5e7eb] bg-[#f9f9f8] px-2 py-0.5 text-[10.5px] font-medium text-[#71717a] dark:border-[#27272c] dark:bg-[#1b1b20] dark:text-[#a1a1aa]">
                Coming soon
              </span>
            </div>
            <p className="mt-3 text-[12px] leading-[1.45] text-[#71717a] dark:text-[#9ca3af]">
              {p.desc}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
