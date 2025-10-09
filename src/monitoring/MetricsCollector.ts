import { Registry, Counter, Histogram, Gauge, collectDefaultMetrics } from 'prom-client';

/**
 * Prometheus Metrics Collector for OneRing MCP Hub
 * Exports comprehensive metrics for monitoring system health and performance
 */
export class MetricsCollector {
  private registry: Registry;
  private startTime: number;

  // HTTP metrics
  private httpRequestsTotal: Counter;
  private httpRequestDuration: Histogram;

  // MCP metrics
  private mcpRequestsTotal: Counter;
  private mcpRequestDuration: Histogram;
  private mcpToolInvocations: Counter;

  // Health check metrics
  private healthCheckStatus: Gauge;
  private healthCheckConsecutiveFailures: Gauge;
  private healthCheckDuration: Histogram;

  // WebSocket metrics
  private websocketConnectionsActive: Gauge;
  private websocketMessagesTotal: Counter;

  // Plugin metrics
  private pluginExecutionDuration: Histogram;
  private pluginExecutionErrors: Counter;

  // System metrics
  private systemUptime: Gauge;
  private activeServersTotal: Gauge;

  // Error metrics
  private errorsTotal: Counter;

  // Alert metrics
  private alertsTriggered: Counter;
  private alertsResolved: Counter;
  private activeAlertsTotal: Gauge;

  constructor() {
    this.registry = new Registry();
    this.startTime = Date.now();

    // Collect default metrics (CPU, memory, etc.)
    collectDefaultMetrics({ register: this.registry });

    // Initialize HTTP metrics
    this.httpRequestsTotal = new Counter({
      name: 'onering_http_requests_total',
      help: 'Total number of HTTP requests',
      labelNames: ['method', 'path', 'status'],
      registers: [this.registry],
    });

    this.httpRequestDuration = new Histogram({
      name: 'onering_http_request_duration_ms',
      help: 'HTTP request duration in milliseconds',
      labelNames: ['method', 'path', 'status'],
      buckets: [1, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000],
      registers: [this.registry],
    });

    // Initialize MCP metrics
    this.mcpRequestsTotal = new Counter({
      name: 'onering_mcp_requests_total',
      help: 'Total number of MCP JSON-RPC requests',
      labelNames: ['server', 'method', 'success'],
      registers: [this.registry],
    });

    this.mcpRequestDuration = new Histogram({
      name: 'onering_mcp_request_duration_ms',
      help: 'MCP request duration in milliseconds',
      labelNames: ['server', 'method', 'success'],
      buckets: [10, 50, 100, 250, 500, 1000, 2500, 5000, 10000],
      registers: [this.registry],
    });

    this.mcpToolInvocations = new Counter({
      name: 'onering_mcp_tool_invocations_total',
      help: 'Total number of MCP tool invocations',
      labelNames: ['server', 'tool', 'success'],
      registers: [this.registry],
    });

    // Initialize health check metrics
    this.healthCheckStatus = new Gauge({
      name: 'onering_health_check_status',
      help: 'Health check status (1 = healthy, 0 = unhealthy)',
      labelNames: ['server', 'type'],
      registers: [this.registry],
    });

    this.healthCheckConsecutiveFailures = new Gauge({
      name: 'onering_health_check_consecutive_failures',
      help: 'Number of consecutive health check failures',
      labelNames: ['server'],
      registers: [this.registry],
    });

    this.healthCheckDuration = new Histogram({
      name: 'onering_health_check_duration_ms',
      help: 'Health check duration in milliseconds',
      labelNames: ['server', 'success'],
      buckets: [10, 50, 100, 250, 500, 1000, 2500, 5000],
      registers: [this.registry],
    });

    // Initialize WebSocket metrics
    this.websocketConnectionsActive = new Gauge({
      name: 'onering_websocket_connections_active',
      help: 'Number of active WebSocket connections',
      registers: [this.registry],
    });

    this.websocketMessagesTotal = new Counter({
      name: 'onering_websocket_messages_total',
      help: 'Total number of WebSocket messages',
      labelNames: ['direction', 'type'],
      registers: [this.registry],
    });

    // Initialize plugin metrics
    this.pluginExecutionDuration = new Histogram({
      name: 'onering_plugin_execution_duration_ms',
      help: 'Plugin execution duration in milliseconds',
      labelNames: ['plugin', 'hook'],
      buckets: [1, 5, 10, 25, 50, 100, 250, 500, 1000],
      registers: [this.registry],
    });

    this.pluginExecutionErrors = new Counter({
      name: 'onering_plugin_execution_errors_total',
      help: 'Total number of plugin execution errors',
      labelNames: ['plugin', 'hook'],
      registers: [this.registry],
    });

    // Initialize system metrics
    this.systemUptime = new Gauge({
      name: 'onering_system_uptime_seconds',
      help: 'System uptime in seconds',
      registers: [this.registry],
    });

    this.activeServersTotal = new Gauge({
      name: 'onering_active_servers_total',
      help: 'Total number of active MCP servers',
      registers: [this.registry],
    });

    // Initialize error metrics
    this.errorsTotal = new Counter({
      name: 'onering_errors_total',
      help: 'Total number of errors',
      labelNames: ['type', 'server'],
      registers: [this.registry],
    });

    // Initialize alert metrics
    this.alertsTriggered = new Counter({
      name: 'onering_alerts_triggered_total',
      help: 'Total number of alerts triggered',
      labelNames: ['rule', 'severity'],
      registers: [this.registry],
    });

    this.alertsResolved = new Counter({
      name: 'onering_alerts_resolved_total',
      help: 'Total number of alerts resolved',
      labelNames: ['rule', 'severity'],
      registers: [this.registry],
    });

    this.activeAlertsTotal = new Gauge({
      name: 'onering_active_alerts_total',
      help: 'Total number of active alerts',
      labelNames: ['severity'],
      registers: [this.registry],
    });

    // Start uptime tracking
    setInterval(() => {
      this.updateUptime();
    }, 10000); // Update every 10 seconds
  }

  // HTTP Metrics
  public recordHttpRequest(method: string, path: string, status: number, durationMs: number): void {
    this.httpRequestsTotal.inc({ method, path, status: status.toString() });
    this.httpRequestDuration.observe({ method, path, status: status.toString() }, durationMs);
  }

  // MCP Metrics
  public recordMcpRequest(server: string, method: string, success: boolean, durationMs: number): void {
    this.mcpRequestsTotal.inc({ server, method, success: success.toString() });
    this.mcpRequestDuration.observe({ server, method, success: success.toString() }, durationMs);
  }

  public recordToolInvocation(server: string, tool: string, success: boolean): void {
    this.mcpToolInvocations.inc({ server, tool, success: success.toString() });
  }

  // Health Check Metrics
  public recordHealthCheck(server: string, type: string, healthy: boolean, consecutiveFailures: number, durationMs: number): void {
    this.healthCheckStatus.set({ server, type }, healthy ? 1 : 0);
    this.healthCheckConsecutiveFailures.set({ server }, consecutiveFailures);
    this.healthCheckDuration.observe({ server, success: healthy.toString() }, durationMs);
  }

  // WebSocket Metrics
  public setWebSocketConnections(count: number): void {
    this.websocketConnectionsActive.set(count);
  }

  public recordWebSocketMessage(direction: 'inbound' | 'outbound', type: string): void {
    this.websocketMessagesTotal.inc({ direction, type });
  }

  // Plugin Metrics
  public recordPluginExecution(plugin: string, hook: string, durationMs: number): void {
    this.pluginExecutionDuration.observe({ plugin, hook }, durationMs);
  }

  public recordPluginError(plugin: string, hook: string): void {
    this.pluginExecutionErrors.inc({ plugin, hook });
  }

  // System Metrics
  public setActiveServers(count: number): void {
    this.activeServersTotal.set(count);
  }

  private updateUptime(): void {
    const uptimeSeconds = Math.floor((Date.now() - this.startTime) / 1000);
    this.systemUptime.set(uptimeSeconds);
  }

  // Error Metrics
  public recordError(type: string, server?: string): void {
    this.errorsTotal.inc({ type, server: server || 'system' });
  }

  // Alert Metrics
  public recordAlertTriggered(rule: string, severity: string): void {
    this.alertsTriggered.inc({ rule, severity });
  }

  public recordAlertResolved(rule: string, severity: string): void {
    this.alertsResolved.inc({ rule, severity });
  }

  public setActiveAlerts(severity: string, count: number): void {
    this.activeAlertsTotal.set({ severity }, count);
  }

  /**
   * Get metrics in Prometheus format
   */
  public async getMetrics(): Promise<string> {
    return this.registry.metrics();
  }

  /**
   * Get metrics registry
   */
  public getRegistry(): Registry {
    return this.registry;
  }

  /**
   * Reset all metrics (useful for testing)
   */
  public reset(): void {
    this.registry.resetMetrics();
  }
}

// Singleton instance
let metricsCollector: MetricsCollector | null = null;

/**
 * Get or create the global metrics collector
 */
export function getMetricsCollector(): MetricsCollector {
  if (!metricsCollector) {
    metricsCollector = new MetricsCollector();
  }
  return metricsCollector;
}

/**
 * Shutdown the metrics collector
 */
export function shutdownMetricsCollector(): void {
  if (metricsCollector) {
    metricsCollector.reset();
    metricsCollector = null;
    console.log('[MetricsCollector] Shutdown complete');
  }
}
