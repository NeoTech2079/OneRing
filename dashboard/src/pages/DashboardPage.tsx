import { useHealthSummary } from '@/hooks/useHealth';
import { useServers } from '@/hooks/useServers';
import { useAnalyticsSummary } from '@/hooks/useAnalytics';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { LoadingSpinner } from '@/components/ui/Spinner';
import { Badge } from '@/components/ui/Badge';
import { Server, Activity, Wrench, TrendingUp, AlertCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';

export function DashboardPage() {
  const { data: healthSummary, isLoading: healthLoading } = useHealthSummary();
  const { data: servers, isLoading: serversLoading } = useServers();
  const { data: analytics, isLoading: analyticsLoading } = useAnalyticsSummary();

  const isLoading = healthLoading || serversLoading || analyticsLoading;

  if (isLoading) {
    return <LoadingSpinner message="Loading dashboard..." />;
  }

  const stats = [
    {
      name: 'Total Servers',
      value: servers?.length || 0,
      icon: Server,
      color: 'text-blue-500',
      bgColor: 'bg-blue-50 dark:bg-blue-900/20',
      href: '/servers',
    },
    {
      name: 'Online Servers',
      value: healthSummary?.onlineServers || 0,
      icon: Activity,
      color: 'text-green-500',
      bgColor: 'bg-green-50 dark:bg-green-900/20',
      href: '/health',
    },
    {
      name: 'Total Requests (24h)',
      value: analytics?.requestsLast24h || 0,
      icon: TrendingUp,
      color: 'text-purple-500',
      bgColor: 'bg-purple-50 dark:bg-purple-900/20',
      href: '/analytics',
    },
    {
      name: 'Error Rate',
      value: `${((analytics?.errorRate || 0) * 100).toFixed(1)}%`,
      icon: AlertCircle,
      color: analytics && analytics.errorRate > 0.1 ? 'text-red-500' : 'text-gray-500',
      bgColor:
        analytics && analytics.errorRate > 0.1
          ? 'bg-red-50 dark:bg-red-900/20'
          : 'bg-gray-50 dark:bg-gray-900/20',
      href: '/logs',
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
        <p className="text-muted-foreground mt-2">
          Monitor and manage your MCP servers from one place
        </p>
      </div>

      {/* Stats Grid */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <Link key={stat.name} to={stat.href}>
              <Card className="hover:shadow-lg transition-shadow cursor-pointer">
                <CardContent className="pt-6">
                  <div className="flex items-center justify-between">
                    <div className="flex-1">
                      <p className="text-sm font-medium text-muted-foreground">
                        {stat.name}
                      </p>
                      <p className="text-2xl font-bold mt-2">{stat.value}</p>
                    </div>
                    <div className={`p-3 rounded-lg ${stat.bgColor}`}>
                      <Icon className={`h-6 w-6 ${stat.color}`} />
                    </div>
                  </div>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>

      {/* Recent Servers & Health Status */}
      <div className="grid gap-6 md:grid-cols-2">
        {/* Active Servers */}
        <Card>
          <CardHeader>
            <CardTitle>Active Servers</CardTitle>
            <CardDescription>Currently running MCP servers</CardDescription>
          </CardHeader>
          <CardContent>
            {servers && servers.length > 0 ? (
              <div className="space-y-3">
                {servers
                  .filter((s) => s.enabled)
                  .slice(0, 5)
                  .map((server) => (
                    <div
                      key={server.name}
                      className="flex items-center justify-between p-3 rounded-lg border border-border"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-2 h-2 rounded-full bg-green-500" />
                        <div>
                          <p className="font-medium">{server.name}</p>
                          <p className="text-sm text-muted-foreground">
                            {server.type.toUpperCase()}
                          </p>
                        </div>
                      </div>
                      <Badge variant="success">Enabled</Badge>
                    </div>
                  ))}
                {servers.filter((s) => s.enabled).length === 0 && (
                  <p className="text-center text-muted-foreground py-4">
                    No active servers
                  </p>
                )}
              </div>
            ) : (
              <p className="text-center text-muted-foreground py-8">
                No servers configured
              </p>
            )}
            <Link to="/servers">
              <Button variant="outline" className="w-full mt-4">
                View All Servers
              </Button>
            </Link>
          </CardContent>
        </Card>

        {/* System Health */}
        <Card>
          <CardHeader>
            <CardTitle>System Health</CardTitle>
            <CardDescription>Overall system status</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Total Servers</span>
                <Badge variant="outline">{healthSummary?.totalServers || 0}</Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Online</span>
                <Badge variant="success">{healthSummary?.onlineServers || 0}</Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Offline</span>
                <Badge variant="secondary">
                  {healthSummary?.offlineServers || 0}
                </Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Errors</span>
                <Badge
                  variant={
                    healthSummary && healthSummary.errorServers > 0
                      ? 'destructive'
                      : 'secondary'
                  }
                >
                  {healthSummary?.errorServers || 0}
                </Badge>
              </div>
              <div className="pt-4 border-t border-border">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">Avg Latency</span>
                  <span className="text-sm text-muted-foreground">
                    {analytics?.averageLatency
                      ? `${analytics.averageLatency.toFixed(0)}ms`
                      : 'N/A'}
                  </span>
                </div>
              </div>
            </div>
            <Link to="/health">
              <Button variant="outline" className="w-full mt-4">
                View Health Details
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>

      {/* Quick Actions */}
      <Card>
        <CardHeader>
          <CardTitle>Quick Actions</CardTitle>
          <CardDescription>Common management tasks</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Link to="/servers">
              <Button variant="outline" className="w-full">
                <Server className="h-4 w-4 mr-2" />
                Add Server
              </Button>
            </Link>
            <Link to="/tools">
              <Button variant="outline" className="w-full">
                <Wrench className="h-4 w-4 mr-2" />
                Browse Tools
              </Button>
            </Link>
            <Link to="/logs">
              <Button variant="outline" className="w-full">
                <AlertCircle className="h-4 w-4 mr-2" />
                View Logs
              </Button>
            </Link>
            <Link to="/analytics">
              <Button variant="outline" className="w-full">
                <TrendingUp className="h-4 w-4 mr-2" />
                Analytics
              </Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
