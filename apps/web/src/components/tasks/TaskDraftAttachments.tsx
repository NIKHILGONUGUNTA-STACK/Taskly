import { useRef, useState } from "react";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  Attachment01Icon,
  Cancel01Icon,
  Copy01Icon,
  File01Icon,
  Image01Icon,
  Link01Icon,
  Pdf01Icon,
  Tick02Icon,
  Upload01Icon,
  Video01Icon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { ActionTooltip } from "@/components/ui/tooltip";

export interface DraftLink {
  id: string;
  url: string;
  label: string;
}

const MAX_FILE_BYTES = 10 * 1024 * 1024; // Matches API MAX_UPLOAD_MB default (10 MB)

function HIcon({
  icon,
  size = 13,
  className,
}: {
  icon: IconSvgElement;
  size?: number;
  className?: string;
}) {
  return <HugeiconsIcon icon={icon} size={size} strokeWidth={1.7} className={className} />;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getFileIcon(file: File): IconSvgElement {
  const type = file.type.toLowerCase();
  const name = file.name.toLowerCase();
  if (type === "application/pdf" || name.endsWith(".pdf")) return Pdf01Icon;
  if (type.startsWith("image/")) return Image01Icon;
  if (type.startsWith("video/")) return Video01Icon;
  return File01Icon;
}

export function normalizeUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate =
    trimmed.startsWith("http://") || trimmed.startsWith("https://")
      ? trimmed
      : `https://${trimmed}`;
  try {
    const u = new URL(candidate);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (!u.hostname.includes(".")) return null;
    return u.toString();
  } catch {
    return null;
  }
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
}

/** Uploads queued files and saves supporting links right after a task is created. */
export async function uploadTaskDrafts(
  wid: string,
  taskId: string,
  files: File[],
  links: DraftLink[]
): Promise<{ failedFiles: number; failedLinks: number }> {
  let failedFiles = 0;
  let failedLinks = 0;

  for (const file of files) {
    try {
      const fd = new FormData();
      fd.append("file", file);
      await api.post(`/workspaces/${wid}/tasks/${taskId}/attachments`, fd);
    } catch {
      failedFiles += 1;
    }
  }

  for (const link of links) {
    try {
      await api.post(`/workspaces/${wid}/tasks/${taskId}/links`, {
        url: link.url,
        title: link.label,
      });
    } catch {
      failedLinks += 1;
    }
  }

  return { failedFiles, failedLinks };
}

/**
 * Compact reusable uploader for documents, PDFs, images, videos, any media, and supporting links.
 */
export function TaskDraftAttachments({
  files,
  onFilesChange,
  links,
  onLinksChange,
}: {
  files: File[];
  onFilesChange: (next: File[]) => void;
  links: DraftLink[];
  onLinksChange: (next: DraftLink[]) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [linkDraft, setLinkDraft] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const appendFiles = (list: FileList | File[]) => {
    const incoming = Array.from(list);
    if (!incoming.length) return;
    const accepted: File[] = [];
    for (const f of incoming) {
      if (f.size > MAX_FILE_BYTES) {
        toast.error(`"${f.name}" exceeds 10 MB limit`);
        continue;
      }
      const dup = files.some(
        (existing) =>
          existing.name === f.name &&
          existing.size === f.size &&
          existing.lastModified === f.lastModified
      );
      if (!dup) accepted.push(f);
    }
    if (accepted.length) onFilesChange([...files, ...accepted]);
  };

  const addLink = () => {
    const url = normalizeUrl(linkDraft);
    if (!url) {
      if (linkDraft.trim()) toast.error("Enter a valid URL (e.g. docs.google.com/...)");
      return;
    }
    if (links.some((l) => l.url === url)) {
      setLinkDraft("");
      return;
    }
    let label = url;
    try {
      const parsed = new URL(url);
      label = parsed.hostname.replace(/^www\./, "") + (parsed.pathname !== "/" ? parsed.pathname.slice(0, 22) : "");
    } catch {
      // keep url
    }
    onLinksChange([
      ...links,
      { id: `${Date.now()}-${Math.random()}`, url, label },
    ]);
    setLinkDraft("");
  };

  const handleCopy = async (l: DraftLink) => {
    const ok = await copyToClipboard(l.url);
    if (!ok) {
      toast.error("Could not copy link");
      return;
    }
    setCopiedId(l.id);
    toast.success("Link copied");
    window.setTimeout(() => setCopiedId((prev) => (prev === l.id ? null : prev)), 1600);
  };

  const totalCount = files.length + links.length;

  return (
    <div className="rounded-[10px] border border-[#eceef1] bg-[#fafafa] p-2.5 dark:border-[#232327] dark:bg-[#15151a]">
      <div className="mb-2 flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[#374151] dark:text-[#e4e4e7]">
          <HIcon icon={Attachment01Icon} size={13} />
          Files &amp; supporting docs
        </span>
        {totalCount > 0 && (
          <span className="rounded-full bg-[#e5e7eb]/70 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-[#52525b] dark:bg-white/10 dark:text-zinc-300">
            {totalCount}
          </span>
        )}
      </div>

      {/* Compact drag & drop / browse row */}
      <input
        ref={inputRef}
        type="file"
        multiple
        accept="*/*"
        className="hidden"
        onChange={(e) => {
          if (e.target.files) appendFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (e.dataTransfer.files?.length) appendFiles(e.dataTransfer.files);
        }}
        className={cn(
          "flex h-9 w-full items-center justify-center gap-1.5 rounded-[8px] border border-dashed text-[11.5px] font-medium transition",
          dragging
            ? "border-[#0b6ef6] bg-[#eff6ff] text-[#0b6ef6] dark:bg-sky-950/35 dark:text-sky-300"
            : "border-[#cbd2dc] bg-white text-[#52525b] hover:border-[#9ca3af] hover:text-[#0f172a] dark:border-[#32323a] dark:bg-[#111114] dark:text-[#a1a1aa] dark:hover:border-[#52525b] dark:hover:text-white"
        )}
      >
        <HIcon icon={Upload01Icon} size={13} />
        <span className="truncate">Drop or browse files · max 10 MB</span>
      </button>

      {/* Inline supporting link input */}
      <div className="mt-2 flex gap-1.5">
        <div className="relative flex-1">
          <HIcon
            icon={Link01Icon}
            size={12.5}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#9ca3af]"
          />
          <input
            value={linkDraft}
            onChange={(e) => setLinkDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addLink();
              }
            }}
            placeholder="Paste doc or resource URL..."
            className="h-7 w-full rounded-[7px] border border-[#e2e5ea] bg-white pl-7 pr-2.5 text-[11.5px] text-[#0f172a] outline-none placeholder:text-[#a3aab5] focus:border-[#a1a1aa] dark:border-[#27272c] dark:bg-[#111114] dark:text-white dark:focus:border-[#52525b]"
          />
        </div>
        <button
          type="button"
          onClick={addLink}
          className="h-7 shrink-0 rounded-[7px] border border-[#e2e5ea] bg-white px-2.5 text-[11px] font-medium text-[#374151] transition hover:bg-[#f2f3f5] dark:border-[#2f2f37] dark:bg-[#111114] dark:text-zinc-200 dark:hover:bg-[#1c1c22]"
        >
          Add link
        </button>
      </div>

      {/* Compact scrollable list only when items exist */}
      {totalCount > 0 && (
        <div className="mt-2 max-h-[104px] space-y-1 overflow-y-auto pr-0.5">
          {files.map((file, idx) => (
            <div
              key={`${file.name}-${file.size}-${idx}`}
              className="flex items-center justify-between gap-2 rounded-[7px] border border-[#eceef1] bg-white px-2 py-1 text-[11.5px] dark:border-[#26262c] dark:bg-[#111114]"
            >
              <div className="flex min-w-0 items-center gap-1.5">
                <HIcon
                  icon={getFileIcon(file)}
                  size={13}
                  className="shrink-0 text-[#0b6ef6] dark:text-sky-400"
                />
                <span className="truncate font-medium text-[#0f172a] dark:text-zinc-100">
                  {file.name}
                </span>
                <span className="shrink-0 text-[10px] tabular-nums text-[#8b8f98]">
                  {formatBytes(file.size)}
                </span>
              </div>
              <ActionTooltip label="Remove file" side="left">
                <button
                  type="button"
                  aria-label={`Remove ${file.name}`}
                  onClick={() => onFilesChange(files.filter((_, i) => i !== idx))}
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-[#9ca3af] hover:bg-[#f2f3f5] hover:text-rose-500 dark:hover:bg-white/10"
                >
                  <HIcon icon={Cancel01Icon} size={11.5} />
                </button>
              </ActionTooltip>
            </div>
          ))}
          {links.map((l) => (
            <div
              key={l.id}
              className="flex items-center justify-between gap-2 rounded-[7px] border border-[#eceef1] bg-white px-2 py-1 text-[11.5px] dark:border-[#26262c] dark:bg-[#111114]"
            >
              <a
                href={l.url}
                target="_blank"
                rel="noreferrer"
                className="flex min-w-0 items-center gap-1.5 text-[#0b6ef6] hover:underline dark:text-sky-400"
              >
                <HIcon icon={Link01Icon} size={12.5} className="shrink-0" />
                <span className="truncate">{l.label}</span>
              </a>
              <div className="flex shrink-0 items-center gap-0.5">
                <ActionTooltip label={copiedId === l.id ? "Copied" : "Copy link"} side="top">
                  <button
                    type="button"
                    aria-label="Copy link"
                    onClick={() => void handleCopy(l)}
                    className="flex h-5 w-5 items-center justify-center rounded text-[#71717a] hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:hover:bg-white/10 dark:hover:text-white"
                  >
                    <HIcon icon={copiedId === l.id ? Tick02Icon : Copy01Icon} size={11.5} />
                  </button>
                </ActionTooltip>
                <ActionTooltip label="Remove link" side="left">
                  <button
                    type="button"
                    aria-label="Remove link"
                    onClick={() => onLinksChange(links.filter((x) => x.id !== l.id))}
                    className="flex h-5 w-5 items-center justify-center rounded text-[#9ca3af] hover:bg-[#f2f3f5] hover:text-rose-500 dark:hover:bg-white/10"
                  >
                    <HIcon icon={Cancel01Icon} size={11.5} />
                  </button>
                </ActionTooltip>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
