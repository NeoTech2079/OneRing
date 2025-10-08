import { LogViewer } from '@/components/LogViewer';

export function LogsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Request Logs</h1>
        <p className="text-muted-foreground mt-2">
          View and analyze request logs from your MCP servers
        </p>
      </div>

      <LogViewer />
    </div>
  );
}
