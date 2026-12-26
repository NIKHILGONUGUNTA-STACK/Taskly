import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  Delete01Icon,
  File01Icon,
  PinIcon,
  PinOffIcon,
  PlusSignIcon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import type { ProjectDocDTO } from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { cn, timeAgo } from "@/lib/utils";
import { UserAvatar } from "@/components/shared";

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

export function SpaceDocsView({ projectId }: { projectId: string }) {
  const { activeWorkspace, can } = useAuth();
  const qc = useQueryClient();
  const wid = activeWorkspace?.workspaceId;

  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [dirty, setDirty] = useState(false);

  const { data: docs = [], isLoading } = useQuery({
    queryKey: ["project-docs", wid, projectId],
    queryFn: () => api.get<ProjectDocDTO[]>(`/workspaces/${wid}/projects/${projectId}/docs`),
    enabled: Boolean(wid && projectId),
  });

  const activeDoc = docs.find((d) => d.id === activeDocId) ?? docs[0] ?? null;

  useEffect(() => {
    if (activeDoc && activeDoc.id !== activeDocId) {
      setActiveDocId(activeDoc.id);
    }
  }, [activeDoc, activeDocId]);

  useEffect(() => {
    if (activeDoc) {
      setTitle(activeDoc.title);
      setContent(activeDoc.content);
      setDirty(false);
    } else {
      setTitle("");
      setContent("");
      setDirty(false);
    }
  }, [activeDoc?.id, activeDoc?.updatedAt]);

  const createMutation = useMutation({
    mutationFn: () =>
      api.post<ProjectDocDTO>(`/workspaces/${wid}/projects/${projectId}/docs`, {
        title: "Untitled note",
        content: "",
      }),
    onSuccess: (created) => {
      toast.success("Doc created");
      qc.invalidateQueries({ queryKey: ["project-docs", wid, projectId] });
      setActiveDocId(created.id);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const saveMutation = useMutation({
    mutationFn: (payload: { id: string; title?: string; content?: string; isPinned?: boolean }) =>
      api.patch<ProjectDocDTO>(
        `/workspaces/${wid}/projects/${projectId}/docs/${payload.id}`,
        {
          ...(payload.title !== undefined ? { title: payload.title } : {}),
          ...(payload.content !== undefined ? { content: payload.content } : {}),
          ...(payload.isPinned !== undefined ? { isPinned: payload.isPinned } : {}),
        }
      ),
    onSuccess: () => {
      setDirty(false);
      toast.success("Saved");
      qc.invalidateQueries({ queryKey: ["project-docs", wid, projectId] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      api.delete(`/workspaces/${wid}/projects/${projectId}/docs/${id}`),
    onSuccess: (_res, id) => {
      toast.success("Doc deleted");
      if (activeDocId === id) setActiveDocId(null);
      qc.invalidateQueries({ queryKey: ["project-docs", wid, projectId] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  if (isLoading) {
    return (
      <div className="h-[420px] animate-pulse rounded-[14px] border border-[#eceef1] bg-[#fafafa] dark:border-[#232327] dark:bg-[#16161b]" />
    );
  }

  return (
    <div className="flex min-h-[420px] h-[calc(100vh-290px)] overflow-hidden rounded-[14px] border border-[#e6e7eb] bg-white dark:border-[#232327] dark:bg-[#111114]">
      {/* Left Doc List */}
      <div className="flex w-[240px] shrink-0 flex-col border-r border-[#eceef1] bg-[#fafafa] dark:border-[#232327] dark:bg-[#0f0f13]">
        <div className="flex h-[46px] shrink-0 items-center justify-between border-b border-[#eceef1] px-3 dark:border-[#232327]">
          <span className="text-[12px] font-semibold text-[#0f172a] dark:text-white">
            Docs &amp; notes ({docs.length})
          </span>
          {can("tasks:create") && (
            <button
              type="button"
              onClick={() => createMutation.mutate()}
              disabled={createMutation.isPending}
              title="New doc"
              className="flex h-6 w-6 items-center justify-center rounded-[6px] text-[#52525b] hover:bg-[#e7e6e4] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:bg-[#1e1e24]"
            >
              <HIcon icon={PlusSignIcon} size={14} />
            </button>
          )}
        </div>

        <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-2">
          {docs.map((d) => {
            const active = activeDoc?.id === d.id;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => setActiveDocId(d.id)}
                className={cn(
                  "flex w-full flex-col rounded-[8px] px-2.5 py-2 text-left transition",
                  active
                    ? "bg-[#eae9e7] text-[#0f172a] dark:bg-[#1e1e24] dark:text-white"
                    : "text-[#52525b] hover:bg-[#efeeec] dark:text-[#a1a1aa] dark:hover:bg-[#17171d]"
                )}
              >
                <div className="flex items-center gap-1.5">
                  <HIcon icon={File01Icon} size={12} className="shrink-0 text-[#8b8f98]" />
                  <span className="flex-1 truncate text-[12.5px] font-medium">{d.title}</span>
                  {d.isPinned && (
                    <HIcon icon={PinIcon} size={11} className="shrink-0 text-[#8b8f98]" />
                  )}
                </div>
                <span className="mt-0.5 text-[10px] text-[#9ca3af]">
                  Updated {timeAgo(d.updatedAt)}
                </span>
              </button>
            );
          })}
          {docs.length === 0 && (
            <p className="px-2 py-8 text-center text-[11.5px] text-[#9ca3af]">
              No docs yet. Click + to write specs or notes.
            </p>
          )}
        </div>
      </div>

      {/* Right Editor */}
      <div className="flex min-w-0 flex-1 flex-col">
        {!activeDoc ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-[10px] border border-[#e5e7eb] bg-[#fafafa] text-[#71717a] dark:border-[#27272c] dark:bg-[#17171b]">
              <HIcon icon={File01Icon} size={18} />
            </div>
            <p className="text-[13.5px] font-semibold text-[#0f172a] dark:text-white">
              Space docs &amp; meeting notes
            </p>
            <p className="mt-1 max-w-xs text-[12px] text-[#8b8f98]">
              Keep PRDs, design specs, research, and decisions right next to this space’s tasks.
            </p>
            {can("tasks:create") && (
              <button
                type="button"
                onClick={() => createMutation.mutate()}
                className="mt-4 inline-flex h-8 items-center gap-1.5 rounded-[8px] bg-[#111113] px-3.5 text-[12px] font-medium text-white dark:bg-white dark:text-[#0a0a0a]"
              >
                <HIcon icon={PlusSignIcon} size={13} />
                New doc
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="flex h-[46px] shrink-0 items-center justify-between gap-2 border-b border-[#eceef1] px-4 dark:border-[#232327]">
              <div className="flex min-w-0 items-center gap-2 text-[11.5px] text-[#8b8f98]">
                {activeDoc.author && <UserAvatar user={activeDoc.author} size="xs" className="h-5 w-5" />}
                <span className="truncate">
                  {activeDoc.author?.name || "Unknown"} · {timeAgo(activeDoc.updatedAt)}
                </span>
                {dirty && (
                  <span className="rounded-full bg-[#fef4e6] px-2 py-0.5 text-[10px] font-medium text-[#b45309] dark:bg-amber-950/50 dark:text-amber-300">
                    Unsaved
                  </span>
                )}
              </div>

              {can("tasks:edit_own") && (
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      saveMutation.mutate({ id: activeDoc.id, isPinned: !activeDoc.isPinned })
                    }
                    title={activeDoc.isPinned ? "Unpin" : "Pin doc"}
                    className="flex h-7 w-7 items-center justify-center rounded-[7px] text-[#71717a] hover:bg-[#f2f3f5] hover:text-[#0f172a] dark:hover:bg-[#1e1e24]"
                  >
                    <HIcon icon={activeDoc.isPinned ? PinOffIcon : PinIcon} size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (confirm(`Delete "${activeDoc.title}"?`)) {
                        deleteMutation.mutate(activeDoc.id);
                      }
                    }}
                    title="Delete doc"
                    className="flex h-7 w-7 items-center justify-center rounded-[7px] text-[#71717a] hover:bg-[#f2f3f5] hover:text-rose-600 dark:hover:bg-[#1e1e24]"
                  >
                    <HIcon icon={Delete01Icon} size={14} />
                  </button>
                  <button
                    type="button"
                    disabled={!dirty || !title.trim() || saveMutation.isPending}
                    onClick={() =>
                      saveMutation.mutate({
                        id: activeDoc.id,
                        title: title.trim(),
                        content,
                      })
                    }
                    className="h-7 rounded-[7px] bg-[#111113] px-3 text-[12px] font-medium text-white transition hover:bg-[#27272a] disabled:opacity-45 dark:bg-white dark:text-[#0a0a0a]"
                  >
                    {saveMutation.isPending ? "Saving..." : "Save"}
                  </button>
                </div>
              )}
            </div>

            <div className="flex min-h-0 flex-1 flex-col gap-2 px-5 py-4">
              <input
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setDirty(true);
                }}
                placeholder="Doc title"
                disabled={!can("tasks:edit_own")}
                className="w-full bg-transparent text-[19px] font-semibold tracking-[-0.015em] text-[#0f172a] outline-none placeholder:text-[#a3aab5] dark:text-white"
              />
              <textarea
                value={content}
                onChange={(e) => {
                  setContent(e.target.value);
                  setDirty(true);
                }}
                disabled={!can("tasks:edit_own")}
                placeholder="Write specs, meeting notes, links, or decisions..."
                className="min-h-0 w-full flex-1 resize-none bg-transparent text-[13px] leading-[1.65] text-[#374151] outline-none placeholder:text-[#a3aab5] dark:text-[#d4d4d8]"
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
