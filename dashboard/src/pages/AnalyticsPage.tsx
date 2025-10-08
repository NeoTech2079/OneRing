import { Analytics } from '@/components/Analytics';

export function AnalyticsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Analytics</h1>
        <p className="text-muted-foreground mt-2">
          Analyze performance metrics and usage statistics
        </p>
      </div>

      <Analytics />
    </div>
  );
}
