import type { ProjectDTO } from "@taskly/shared";
import { PluginsCatalog } from "@/components/integrations/PluginsCatalog";

export function SpacePluginsView({ project }: { project: ProjectDTO }) {
  return (
    <div className="rounded-[14px] border border-[#e5e7eb] bg-white p-5 dark:border-[#232327] dark:bg-[#141418]">
      <PluginsCatalog
        subtitle={`Connect external tools directly to ${project.name} — native plugins are coming soon.`}
      />
    </div>
  );
}
