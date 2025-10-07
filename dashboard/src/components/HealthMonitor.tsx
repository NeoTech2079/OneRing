import { Activity, AlertCircle, CheckCircle, XCircle } from 'lucide-react';
import { useHealthSummary, useAllServerHealth } from '@/hooks/useHealth';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/Card';
import { Badge } from './ui/Badge';
import { LoadingSpinner } from './ui/Spinner';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './ui/Table';
import { formatRelativeTime, getStatusColor, getStatusBgColor } from '@/lib/utils';

export function HealthMonitor() {
  const { data: summary, isLoading: summaryLoading } = useHealthSummary();
  const { data: serverHealth, isLoading: healthLoading } = useAllServerHealth();

  if (summaryLoading || healthLoading) {
    return (
      <Card>
        <LoadingSpinner message="Loading health status..." />
      </Card>
    );
  }

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'online':
        return <CheckCircle className="h-4 w-4 text-green-600" />;
      case 'offline':
        return <AlertCircle className="h-4 w-4 text-yellow-600" />;
      case 'error':
        return <XCircle className="h-4 w-4 text-red-600" />;
      default:
        return <Activity className="h-4 w-4 text-gray-600" />;
    }
  };

  return (
    <div className="space-y-6">
      {summary && (
        <div className="grid gap-4 md:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Servers</CardTitle>
              <Activity className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{summary.totalServers}</div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Online</CardTitle>
              <CheckCircle className="h-4 w-4 text-green-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-green-600">
                {summary.onlineServers}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Offline</CardTitle>
              <AlertCircle className="h-4 w-4 text-yellow-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-yellow-600">
                {summary.offlineServers}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Errors</CardTitle>
              <XCircle className="h-4 w-4 text-red-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-red-600">
                {summary.errorServers}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Server Health Status</CardTitle>
          <CardDescription>Real-time health monitoring (auto-refresh every 30s)</CardDescription>
        </CardHeader>
        <CardContent>
          {!serverHealth || serverHealth.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              No health data available
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Server</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Last Check</TableHead>
                  <TableHead>Uptime</TableHead>
                  <TableHead>Failures</TableHead>
                  <TableHead>Error</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {serverHealth.map((health) => (
                  <TableRow key={health.name}>
                    <TableCell className="font-medium">{health.name}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        {getStatusIcon(health.status)}
                        <Badge
                          variant={
                            health.status === 'online'
                              ? 'success'
                              : health.status === 'offline'
                              ? 'warning'
                              : 'destructive'
                          }
                        >
                          {health.status}
                        </Badge>
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {formatRelativeTime(health.lastCheck)}
                    </TableCell>
                    <TableCell>
                      {health.uptime !== undefined
                        ? `${Math.floor(health.uptime / 1000 / 60)}m`
                        : 'N/A'}
                    </TableCell>
                    <TableCell>
                      {health.consecutiveFailures > 0 ? (
                        <Badge variant="destructive">
                          {health.consecutiveFailures}
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground">0</span>
                      )}
                    </TableCell>
                    <TableCell className="max-w-xs truncate text-muted-foreground">
                      {health.lastError || '-'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
