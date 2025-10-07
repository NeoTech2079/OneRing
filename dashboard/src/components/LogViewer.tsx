import { useState } from 'react';
import { Download, Filter, RefreshCw } from 'lucide-react';
import { useLogs } from '@/hooks/useLogs';
import { apiClient } from '@/lib/api';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/Card';
import { Button } from './ui/Button';
import { Input } from './ui/Input';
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
import { formatDate, formatLatency, exportToCsv } from '@/lib/utils';
import type { LogFilters } from '@/lib/types';

export function LogViewer() {
  const [filters, setFilters] = useState<LogFilters>({ page: 1, limit: 50 });
  const [isExporting, setIsExporting] = useState(false);
  const { data: logsData, isLoading, refetch } = useLogs(filters);

  const handleFilterChange = (key: keyof LogFilters, value: string) => {
    setFilters((prev) => ({
      ...prev,
      [key]: value || undefined,
      page: 1, // Reset to first page on filter change
    }));
  };

  const handlePageChange = (newPage: number) => {
    setFilters((prev) => ({ ...prev, page: newPage }));
  };

  const handleExport = async () => {
    setIsExporting(true);
    try {
      const blob = await apiClient.exportLogs(filters);
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `logs-${new Date().toISOString().split('T')[0]}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Failed to export logs:', error);
    } finally {
      setIsExporting(false);
    }
  };

  if (isLoading && !logsData) {
    return (
      <Card>
        <LoadingSpinner message="Loading logs..." />
      </Card>
    );
  }

  const logs = logsData?.logs || [];
  const currentPage = logsData?.page || 1;
  const hasMore = logsData?.hasMore || false;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Request Logs</CardTitle>
              <CardDescription>
                View and filter MCP request logs
              </CardDescription>
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => refetch()}
                disabled={isLoading}
              >
                <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handleExport}
                disabled={isExporting}
              >
                <Download className="h-4 w-4" />
                Export CSV
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-4 mb-6">
            <div>
              <label className="text-sm font-medium mb-2 block">Server</label>
              <Input
                placeholder="Filter by server..."
                value={filters.server || ''}
                onChange={(e) => handleFilterChange('server', e.target.value)}
              />
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">Method</label>
              <Input
                placeholder="Filter by method..."
                value={filters.method || ''}
                onChange={(e) => handleFilterChange('method', e.target.value)}
              />
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">Status</label>
              <select
                value={filters.status || ''}
                onChange={(e) => handleFilterChange('status', e.target.value)}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="">All</option>
                <option value="success">Success</option>
                <option value="error">Error</option>
              </select>
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">Limit</label>
              <select
                value={filters.limit || 50}
                onChange={(e) => handleFilterChange('limit', e.target.value)}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="25">25</option>
                <option value="50">50</option>
                <option value="100">100</option>
              </select>
            </div>
          </div>

          {logs.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              No logs found matching the current filters
            </div>
          ) : (
            <>
              <div className="rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Timestamp</TableHead>
                      <TableHead>Server</TableHead>
                      <TableHead>Method</TableHead>
                      <TableHead>Tool</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Latency</TableHead>
                      <TableHead>Error</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {logs.map((log) => (
                      <TableRow key={log.id}>
                        <TableCell className="text-muted-foreground whitespace-nowrap">
                          {formatDate(log.timestamp)}
                        </TableCell>
                        <TableCell className="font-medium">{log.server_name}</TableCell>
                        <TableCell>
                          <code className="text-xs bg-muted px-2 py-1 rounded">
                            {log.method}
                          </code>
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {log.tool_name || '-'}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={log.status === 'success' ? 'success' : 'destructive'}
                          >
                            {log.status}
                          </Badge>
                        </TableCell>
                        <TableCell>{formatLatency(log.latency_ms)}</TableCell>
                        <TableCell className="max-w-xs truncate text-muted-foreground">
                          {log.error_message || '-'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <div className="flex items-center justify-between mt-4">
                <div className="text-sm text-muted-foreground">
                  Page {currentPage} {hasMore && '(more available)'}
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handlePageChange(currentPage - 1)}
                    disabled={currentPage === 1}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handlePageChange(currentPage + 1)}
                    disabled={!hasMore}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
