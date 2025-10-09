import { EventEmitter } from 'events';
import { MCPServer } from './db';
import { getServer, updateServer, listServers } from './registry';
import { JSONRPCRequest, proxyHttpRequest } from './httpProxy';
import { proxyStdioRequest, getServerStatus } from './stdioProxy';
import { getPluginManager } from './plugins/PluginManager';

export interface HealthStatus {
  serverName: string;
  type: 'http' | 'stdio';
  healthy: boolean;
  lastCheck: Date;
  consecutiveFailures: number;
  lastError?: string;
  metadata?: Record<string, any>;
}

export interface HealthCheckConfig {
  checkInterval?: number; // milliseconds, default 60000 (60s)
  timeout?: number; // milliseconds, default 10000 (10s)
  maxConsecutiveFailures?: number; // default 3
  autoDisable?: boolean; // auto-disable after threshold, default true
}

const DEFAULT_CONFIG: Required<HealthCheckConfig> = {
  checkInterval: 60000, // 60 seconds
  timeout: 10000, // 10 seconds
  maxConsecutiveFailures: 3,
  autoDisable: true,
};

export class HealthCheckManager extends EventEmitter {
  private config: Required<HealthCheckConfig>;
  private healthStatuses: Map<string, HealthStatus>;
  private intervalId?: NodeJS.Timeout;
  private isRunning: boolean;
  private disableInProgress: Set<string>;

  constructor(config?: HealthCheckConfig) {
    super();
    this.setMaxListeners(20); // Prevent unbounded listener accumulation
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.healthStatuses = new Map();
    this.isRunning = false;
    this.disableInProgress = new Set();
  }

  /**
   * Start periodic health checks
   */
  public start(): void {
    if (this.isRunning) {
      console.log('[HealthCheck] Already running');
      return;
    }

    // Clear any existing interval first (defensive)
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = undefined;
    }

    console.log(`[HealthCheck] Starting health checks (interval: ${this.config.checkInterval}ms)`);
    this.isRunning = true;

    // Initial check
    this.checkAllServers().catch(error => {
      console.error('[HealthCheck] Error during initial check:', error);
    });

    // Schedule periodic checks
    this.intervalId = setInterval(() => {
      if (this.isRunning) { // Double-check state
        this.checkAllServers().catch(error => {
          console.error('[HealthCheck] Error during scheduled check:', error);
        });
      }
    }, this.config.checkInterval);

    this.safeEmit('started');
  }

  /**
   * Stop periodic health checks
   */
  public stop(): void {
    if (!this.isRunning) {
      console.log('[HealthCheck] Not running');
      return;
    }

    console.log('[HealthCheck] Stopping health checks');
    this.isRunning = false;

    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = undefined;
    }

    this.safeEmit('stopped');
  }

  /**
   * Safe event emission with error handling
   */
  private safeEmit(event: string, ...args: any[]): void {
    try {
      this.emit(event, ...args);
    } catch (error) {
      console.error(`[HealthCheck] Error in event listener for "${event}":`, error);
    }
  }

  /**
   * Check health of all enabled servers
   */
  public async checkAllServers(): Promise<void> {
    const servers = listServers(true); // Only enabled servers
    const activeServerNames = new Set(servers.map(s => s.name));

    // Clean up stale entries from deleted servers
    for (const [name] of this.healthStatuses) {
      if (!activeServerNames.has(name)) {
        this.healthStatuses.delete(name);
        console.log(`[HealthCheck] Cleaned up stale status for deleted server "${name}"`);
      }
    }

    if (servers.length === 0) {
      console.log('[HealthCheck] No enabled servers to check');
      return;
    }

    console.log(`[HealthCheck] Checking health of ${servers.length} server(s)`);

    const checks = servers.map(server =>
      this.checkServer(server.name).catch(error => {
        console.error(`[HealthCheck] Error checking server "${server.name}":`, error);
      })
    );

    await Promise.all(checks);
  }

  /**
   * Check health of a specific server
   */
  public async checkServer(serverName: string): Promise<HealthStatus> {
    const server = getServer(serverName);

    if (!server) {
      throw new Error(`Server "${serverName}" not found`);
    }

    if (!server.enabled) {
      throw new Error(`Server "${serverName}" is disabled`);
    }

    const previousStatus = this.healthStatuses.get(serverName);
    let healthy = false;
    let lastError: string | undefined;
    let metadata: Record<string, any> = {};

    try {
      if (server.type === 'http') {
        const result = await this.checkHttpServer(server);
        healthy = result.healthy;
        lastError = result.error;
        metadata = result.metadata || {};
      } else if (server.type === 'stdio') {
        const result = await this.checkStdioServer(server);
        healthy = result.healthy;
        lastError = result.error;
        metadata = result.metadata || {};
      } else {
        throw new Error(`Unknown server type: ${server.type}`);
      }
    } catch (error: any) {
      healthy = false;
      lastError = error.message;
    }

    // Update health status
    const consecutiveFailures = healthy
      ? 0
      : (previousStatus?.consecutiveFailures || 0) + 1;

    const status: HealthStatus = {
      serverName,
      type: server.type,
      healthy,
      lastCheck: new Date(),
      consecutiveFailures,
      lastError,
      metadata,
    };

    this.healthStatuses.set(serverName, status);

    // Emit status update event
    this.safeEmit('healthCheck', status);

    // Execute plugin onHealthCheck hooks
    const pluginManager = getPluginManager();
    if (pluginManager) {
      await pluginManager.onHealthCheck(server, {
        healthy,
        responseTime: metadata.responseTime,
        error: lastError,
        lastCheck: status.lastCheck,
        consecutiveFailures,
      });
    }

    // Broadcast health update via WebSocket
    try {
      const { broadcastEvent } = require('./websocket');
      broadcastEvent('health:update', status);
    } catch (error) {
      // Silently fail if WebSocket not available
    }

    // Log status change
    if (previousStatus && previousStatus.healthy !== healthy) {
      if (healthy) {
        console.log(`[HealthCheck] Server "${serverName}" recovered`);
        this.safeEmit('serverRecovered', status);
      } else {
        console.warn(`[HealthCheck] Server "${serverName}" became unhealthy: ${lastError}`);
        this.safeEmit('serverUnhealthy', status);
      }
    }

    // Handle consecutive failures
    if (!healthy && consecutiveFailures >= this.config.maxConsecutiveFailures) {
      console.error(
        `[HealthCheck] Server "${serverName}" failed ${consecutiveFailures} consecutive checks`
      );
      this.safeEmit('serverFailureThreshold', status);

      // Auto-disable if configured (with mutex to prevent race conditions)
      if (this.config.autoDisable && server.enabled && !this.disableInProgress.has(serverName)) {
        this.disableInProgress.add(serverName);
        console.warn(`[HealthCheck] Auto-disabling server "${serverName}"`);
        try {
          await updateServer(serverName, { enabled: false });
          this.safeEmit('serverDisabled', status);
        } catch (error) {
          console.error(`[HealthCheck] Failed to disable server "${serverName}":`, error);
        } finally {
          this.disableInProgress.delete(serverName);
        }
      }
    }

    return status;
  }

  /**
   * Check HTTP server health via initialize request
   */
  private async checkHttpServer(server: MCPServer): Promise<{
    healthy: boolean;
    error?: string;
    metadata?: Record<string, any>;
  }> {
    const request: JSONRPCRequest = {
      jsonrpc: '2.0',
      id: 'health-check',
      method: 'initialize',
      params: {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: {
          name: 'OneRing Health Check',
          version: '1.0.0',
        },
      },
    };

    const response = await proxyHttpRequest(server, request, {
      timeout: this.config.timeout,
    });

    if (response.error) {
      return {
        healthy: false,
        error: response.error.message,
        metadata: {
          errorCode: response.error.code,
          errorData: response.error.data,
        },
      };
    }

    return {
      healthy: true,
      metadata: {
        serverInfo: response.result?.serverInfo,
        capabilities: response.result?.capabilities,
      },
    };
  }

  /**
   * Check stdio server health via process status
   */
  private async checkStdioServer(server: MCPServer): Promise<{
    healthy: boolean;
    error?: string;
    metadata?: Record<string, any>;
  }> {
    // First check process status
    const processStatus = getServerStatus(server.name);

    if (processStatus.status === 'not_running') {
      // Try to trigger process startup via initialize request
      try {
        const request: JSONRPCRequest = {
          jsonrpc: '2.0',
          id: 'health-check',
          method: 'initialize',
          params: {
            protocolVersion: '2024-11-05',
            capabilities: {},
            clientInfo: {
              name: 'OneRing Health Check',
              version: '1.0.0',
            },
          },
        };

        const response = await proxyStdioRequest(server, request, this.config.timeout);

        if (response.error) {
          return {
            healthy: false,
            error: response.error.message,
            metadata: {
              errorCode: response.error.code,
              processStatus: 'not_running',
            },
          };
        }

        return {
          healthy: true,
          metadata: {
            serverInfo: response.result?.serverInfo,
            capabilities: response.result?.capabilities,
            processStatus: 'ready',
          },
        };
      } catch (error: any) {
        return {
          healthy: false,
          error: error.message,
          metadata: {
            processStatus: 'not_running',
          },
        };
      }
    }

    // Process is running, verify it's responsive
    if (processStatus.status === 'ready') {
      const request: JSONRPCRequest = {
        jsonrpc: '2.0',
        id: 'health-check',
        method: 'ping',
        params: {},
      };

      try {
        const response = await proxyStdioRequest(server, request, this.config.timeout);

        // Note: Some servers may not support ping, so we accept any response without error
        if (response.error && response.error.code !== -32601) { // -32601 = Method not found
          return {
            healthy: false,
            error: response.error.message,
            metadata: {
              ...processStatus,
              errorCode: response.error.code,
            },
          };
        }

        return {
          healthy: true,
          metadata: processStatus,
        };
      } catch (error: any) {
        return {
          healthy: false,
          error: error.message,
          metadata: processStatus,
        };
      }
    }

    // Process is starting
    return {
      healthy: true, // Don't count starting as unhealthy
      metadata: {
        ...processStatus,
        note: 'Process is starting',
      },
    };
  }

  /**
   * Get current health status for a server
   */
  public getHealthStatus(serverName: string): HealthStatus | undefined {
    return this.healthStatuses.get(serverName);
  }

  /**
   * Get all health statuses
   */
  public getAllHealthStatuses(): Map<string, HealthStatus> {
    return new Map(this.healthStatuses);
  }

  /**
   * Get summary of all server health
   */
  public getHealthSummary(): {
    total: number;
    healthy: number;
    unhealthy: number;
    statuses: HealthStatus[];
  } {
    const statuses = Array.from(this.healthStatuses.values());
    const healthy = statuses.filter(s => s.healthy).length;
    const unhealthy = statuses.filter(s => !s.healthy).length;

    return {
      total: statuses.length,
      healthy,
      unhealthy,
      statuses,
    };
  }

  /**
   * Check if manager is running
   */
  public isActive(): boolean {
    return this.isRunning;
  }

  /**
   * Update configuration
   */
  public updateConfig(config: HealthCheckConfig): void {
    this.config = { ...this.config, ...config };
    console.log('[HealthCheck] Configuration updated:', this.config);

    // Restart if running to apply new interval
    if (this.isRunning && config.checkInterval !== undefined) {
      this.stop();
      this.start();
    }
  }

  /**
   * Clear health status for a specific server
   */
  public clearServerStatus(serverName: string): void {
    this.healthStatuses.delete(serverName);
    console.log(`[HealthCheck] Cleared status for server "${serverName}"`);
  }

  /**
   * Clear all health statuses
   */
  public clearAllStatuses(): void {
    this.healthStatuses.clear();
    console.log('[HealthCheck] Cleared all health statuses');
  }
}

// Singleton instance
let healthCheckManager: HealthCheckManager | null = null;

/**
 * Get or create the global health check manager
 */
export function getHealthCheckManager(config?: HealthCheckConfig): HealthCheckManager {
  if (!healthCheckManager) {
    healthCheckManager = new HealthCheckManager(config);
  }
  return healthCheckManager;
}

/**
 * Shutdown the global health check manager
 */
export function shutdownHealthCheckManager(): void {
  if (healthCheckManager) {
    healthCheckManager.stop();
    healthCheckManager.removeAllListeners();
    healthCheckManager = null;
    console.log('[HealthCheck] Manager shut down');
  }
}
