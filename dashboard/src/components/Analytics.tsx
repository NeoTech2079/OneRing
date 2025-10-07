import { BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { TrendingUp, Activity, AlertTriangle, Clock } from 'lucide-react';
import { useAnalyticsSummary, usePerformanceMetrics, useServerAnalytics } from '@/hooks/useAnalytics';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/Card';
import { LoadingSpinner } from './ui/Spinner';
import { formatLatency } from '@/lib/utils';

export function Analytics() {
  const { data: summary, isLoading: summaryLoading } = useAnalyticsSummary();
  const { data: performance, isLoading: performanceLoading } = usePerformanceMetrics(24);
  const { data: serverStats, isLoading: serverLoading } = useServerAnalytics();

  if (summaryLoading || performanceLoading || serverLoading) {
    return (
      <Card>
        <LoadingSpinner message="Loading analytics..." />
      </Card>
    );
  }

  const performanceData = performance?.map(p => ({
    time: new Date(p.timestamp).toLocaleTimeString(),
    requests: p.requestCount,
    latency: p.averageLatency,
    errorRate: (p.errorRate * 100).toFixed(1),
  })) || [];

  const serverData = serverStats?.map(s => ({
    name: s.serverName,
    requests: s.totalRequests,
    success: s.successCount,
    errors: s.errorCount,
    avgLatency: Math.round(s.averageLatency),
  })) || [];

  return (
    <div className="space-y-6">
      {summary && (
        <div className="grid gap-4 md:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Requests</CardTitle>
              <Activity className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{summary.totalRequests.toLocaleString()}</div>
              <p className="text-xs text-muted-foreground mt-1">
                {summary.requestsLast24h.toLocaleString()} in last 24h
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Success Rate</CardTitle>
              <TrendingUp className="h-4 w-4 text-green-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-green-600">
                {((summary.successfulRequests / summary.totalRequests) * 100).toFixed(1)}%
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                {summary.successfulRequests.toLocaleString()} successful
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Error Rate</CardTitle>
              <AlertTriangle className="h-4 w-4 text-red-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-red-600">
                {(summary.errorRate * 100).toFixed(2)}%
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                {summary.failedRequests.toLocaleString()} failed
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Avg Latency</CardTitle>
              <Clock className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {formatLatency(summary.averageLatency)}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Average response time
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Performance Metrics (24h)</CardTitle>
          <CardDescription>Request volume and latency over time</CardDescription>
        </CardHeader>
        <CardContent>
          {performanceData.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              No performance data available
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={300}>
              <LineChart data={performanceData}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis dataKey="time" className="text-xs" />
                <YAxis yAxisId="left" className="text-xs" />
                <YAxis yAxisId="right" orientation="right" className="text-xs" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'hsl(var(--card))',
                    border: '1px solid hsl(var(--border))',
                    borderRadius: '0.5rem',
                  }}
                />
                <Legend />
                <Line
                  yAxisId="left"
                  type="monotone"
                  dataKey="requests"
                  stroke="hsl(var(--primary))"
                  name="Requests"
                  strokeWidth={2}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="latency"
                  stroke="#10b981"
                  name="Latency (ms)"
                  strokeWidth={2}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Server Statistics</CardTitle>
          <CardDescription>Request distribution and performance by server</CardDescription>
        </CardHeader>
        <CardContent>
          {serverData.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              No server statistics available
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={serverData}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis dataKey="name" className="text-xs" />
                <YAxis className="text-xs" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'hsl(var(--card))',
                    border: '1px solid hsl(var(--border))',
                    borderRadius: '0.5rem',
                  }}
                />
                <Legend />
                <Bar dataKey="success" fill="#10b981" name="Success" />
                <Bar dataKey="errors" fill="#ef4444" name="Errors" />
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
