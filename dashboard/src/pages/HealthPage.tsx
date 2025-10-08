import { HealthMonitor } from '@/components/HealthMonitor';

export function HealthPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Health Monitoring</h1>
        <p className="text-muted-foreground mt-2">
          Monitor the health and status of your MCP servers
        </p>
      </div>

      <HealthMonitor />
    </div>
  );
}
