import { ToolBrowser } from '@/components/ToolBrowser';

export function ToolsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Tool Browser</h1>
        <p className="text-muted-foreground mt-2">
          Explore available tools from all connected MCP servers
        </p>
      </div>

      <ToolBrowser />
    </div>
  );
}
