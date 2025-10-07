/**
 * MCP Integration Example
 *
 * Complete example showing how to integrate the process manager
 * into a real MCP (Model Context Protocol) server application.
 *
 * This demonstrates:
 * - Loading server configuration from JSON
 * - Starting multiple MCP servers
 * - Health monitoring
 * - Graceful shutdown
 * - Error handling and recovery
 * - Logging to file and console
 */

import {
  startProcess,
  stopProcess,
  restartProcess,
  getProcessInfo,
  getAllProcesses,
  cleanupAll,
  processManager,
  ProcessInfo,
} from './processManager';
import * as fs from 'fs';
import * as path from 'path';

// ============================================================================
// Configuration Types
// ============================================================================

interface MCPServerConfig {
  name: string;
  enabled: boolean;
  transport: 'stdio' | 'sse';
  command: string;
  args: string[];
  env?: Record<string, string>;
  healthCheck?: {
    enabled: boolean;
    interval: number; // seconds
  };
}

interface ApplicationConfig {
  servers: MCPServerConfig[];
  logging: {
    level: 'debug' | 'info' | 'warn' | 'error';
    file?: string;
  };
  monitoring: {
    enabled: boolean;
    interval: number; // seconds
  };
}

// ============================================================================
// Configuration Loader
// ============================================================================

class ConfigLoader {
  private configPath: string;

  constructor(configPath: string = './mcp-config.json') {
    this.configPath = configPath;
  }

  load(): ApplicationConfig {
    try {
      const configData = fs.readFileSync(this.configPath, 'utf-8');
      const config = JSON.parse(configData) as ApplicationConfig;

      this.validateConfig(config);
      return this.expandEnvironmentVariables(config);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        console.warn(`Config file not found: ${this.configPath}`);
        return this.getDefaultConfig();
      }
      throw error;
    }
  }

  private validateConfig(config: ApplicationConfig): void {
    if (!config.servers || !Array.isArray(config.servers)) {
      throw new Error('Invalid config: servers must be an array');
    }

    for (const server of config.servers) {
      if (!server.name || !server.command) {
        throw new Error('Invalid server config: name and command are required');
      }
    }
  }

  private expandEnvironmentVariables(config: ApplicationConfig): ApplicationConfig {
    const expandValue = (value: string): string => {
      return value.replace(/\$\{(\w+)\}/g, (_, key) => {
        return process.env[key] || '';
      });
    };

    const expandObject = (obj: any): any => {
      if (typeof obj === 'string') {
        return expandValue(obj);
      }
      if (Array.isArray(obj)) {
        return obj.map(expandObject);
      }
      if (obj && typeof obj === 'object') {
        const result: any = {};
        for (const [key, value] of Object.entries(obj)) {
          result[key] = expandObject(value);
        }
        return result;
      }
      return obj;
    };

    return expandObject(config);
  }

  private getDefaultConfig(): ApplicationConfig {
    return {
      servers: [
        {
          name: 'filesystem',
          enabled: true,
          transport: 'stdio',
          command: 'npx',
          args: ['-y', '@modelcontextprotocol/server-filesystem', process.env.HOME + '/Documents'],
          env: { LOG_LEVEL: 'info' },
        },
      ],
      logging: {
        level: 'info',
      },
      monitoring: {
        enabled: true,
        interval: 30,
      },
    };
  }

  saveExample(outputPath: string = './mcp-config.example.json'): void {
    const exampleConfig: ApplicationConfig = {
      servers: [
        {
          name: 'filesystem',
          enabled: true,
          transport: 'stdio',
          command: 'npx',
          args: ['-y', '@modelcontextprotocol/server-filesystem', '${HOME}/Documents'],
          env: {
            LOG_LEVEL: 'info',
          },
          healthCheck: {
            enabled: true,
            interval: 30,
          },
        },
        {
          name: 'github',
          enabled: false,
          transport: 'stdio',
          command: 'npx',
          args: ['-y', '@modelcontextprotocol/server-github'],
          env: {
            GITHUB_TOKEN: '${GITHUB_TOKEN}',
            LOG_LEVEL: 'info',
          },
          healthCheck: {
            enabled: true,
            interval: 60,
          },
        },
        {
          name: 'postgres',
          enabled: false,
          transport: 'stdio',
          command: 'npx',
          args: ['-y', '@modelcontextprotocol/server-postgres'],
          env: {
            DATABASE_URL: '${DATABASE_URL}',
          },
        },
        {
          name: 'custom-server',
          enabled: false,
          transport: 'stdio',
          command: 'node',
          args: ['${HOME}/my-servers/custom-mcp.js'],
          env: {
            PORT: '3000',
            NODE_ENV: 'production',
          },
        },
      ],
      logging: {
        level: 'info',
        file: '/var/log/mcp-servers.log',
      },
      monitoring: {
        enabled: true,
        interval: 30,
      },
    };

    fs.writeFileSync(outputPath, JSON.stringify(exampleConfig, null, 2));
    console.log(`Example config saved to: ${outputPath}`);
  }
}

// ============================================================================
// Logger
// ============================================================================

class Logger {
  private level: 'debug' | 'info' | 'warn' | 'error';
  private logFile?: fs.WriteStream;

  constructor(level: 'debug' | 'info' | 'warn' | 'error', logFilePath?: string) {
    this.level = level;

    if (logFilePath) {
      const logDir = path.dirname(logFilePath);
      if (!fs.existsSync(logDir)) {
        fs.mkdirSync(logDir, { recursive: true });
      }
      this.logFile = fs.createWriteStream(logFilePath, { flags: 'a' });
    }
  }

  private shouldLog(level: string): boolean {
    const levels = ['debug', 'info', 'warn', 'error'];
    return levels.indexOf(level) >= levels.indexOf(this.level);
  }

  private formatMessage(level: string, message: string): string {
    const timestamp = new Date().toISOString();
    return `[${timestamp}] [${level.toUpperCase()}] ${message}`;
  }

  debug(message: string): void {
    if (this.shouldLog('debug')) {
      const formatted = this.formatMessage('debug', message);
      console.log(formatted);
      this.logFile?.write(formatted + '\n');
    }
  }

  info(message: string): void {
    if (this.shouldLog('info')) {
      const formatted = this.formatMessage('info', message);
      console.log(formatted);
      this.logFile?.write(formatted + '\n');
    }
  }

  warn(message: string): void {
    if (this.shouldLog('warn')) {
      const formatted = this.formatMessage('warn', message);
      console.warn(formatted);
      this.logFile?.write(formatted + '\n');
    }
  }

  error(message: string): void {
    if (this.shouldLog('error')) {
      const formatted = this.formatMessage('error', message);
      console.error(formatted);
      this.logFile?.write(formatted + '\n');
    }
  }

  close(): void {
    this.logFile?.end();
  }
}

// ============================================================================
// MCP Server Manager
// ============================================================================

class MCPServerManager {
  private config: ApplicationConfig;
  private logger: Logger;
  private monitoringInterval?: NodeJS.Timeout;
  private healthCheckIntervals: Map<string, NodeJS.Timeout> = new Map();

  constructor(config: ApplicationConfig) {
    this.config = config;
    this.logger = new Logger(config.logging.level, config.logging.file);

    this.setupProcessManagerListeners();
  }

  private setupProcessManagerListeners(): void {
    processManager.on('log', (level, message) => {
      switch (level) {
        case 'error':
          this.logger.error(message);
          break;
        case 'warn':
          this.logger.warn(message);
          break;
        default:
          this.logger.info(message);
      }
    });

    processManager.on('maxRetriesExceeded', (serverName) => {
      this.logger.error(`Server ${serverName} exceeded max retries and will not restart`);
      this.notifyFailure(serverName);
    });
  }

  async start(): Promise<void> {
    this.logger.info('Starting MCP Server Manager');

    const enabledServers = this.config.servers.filter(s => s.enabled);

    if (enabledServers.length === 0) {
      this.logger.warn('No enabled servers in configuration');
      return;
    }

    // Start all enabled servers
    for (const serverConfig of enabledServers) {
      try {
        await this.startServer(serverConfig);
      } catch (error) {
        this.logger.error(
          `Failed to start server ${serverConfig.name}: ${error}`
        );
      }
    }

    // Start monitoring
    if (this.config.monitoring.enabled) {
      this.startMonitoring();
    }

    // Start health checks
    for (const serverConfig of enabledServers) {
      if (serverConfig.healthCheck?.enabled) {
        this.startHealthCheck(serverConfig);
      }
    }

    this.logger.info('MCP Server Manager started successfully');
  }

  private async startServer(serverConfig: MCPServerConfig): Promise<void> {
    this.logger.info(`Starting server: ${serverConfig.name}`);

    await startProcess(
      serverConfig.name,
      serverConfig.command,
      serverConfig.args,
      serverConfig.env
    );

    this.logger.info(`Server ${serverConfig.name} started successfully`);
  }

  private startMonitoring(): void {
    const interval = this.config.monitoring.interval * 1000;

    this.monitoringInterval = setInterval(() => {
      this.printStatus();
    }, interval);

    this.logger.debug(`Monitoring started (interval: ${this.config.monitoring.interval}s)`);
  }

  private startHealthCheck(serverConfig: MCPServerConfig): void {
    if (!serverConfig.healthCheck) return;

    const interval = serverConfig.healthCheck.interval * 1000;

    const healthCheckTimer = setInterval(async () => {
      await this.performHealthCheck(serverConfig.name);
    }, interval);

    this.healthCheckIntervals.set(serverConfig.name, healthCheckTimer);

    this.logger.debug(
      `Health check started for ${serverConfig.name} (interval: ${serverConfig.healthCheck.interval}s)`
    );
  }

  private async performHealthCheck(serverName: string): Promise<void> {
    const info = getProcessInfo(serverName);

    if (!info) {
      this.logger.warn(`Health check: ${serverName} not found`);
      return;
    }

    if (info.state !== 'running') {
      this.logger.warn(`Health check: ${serverName} is ${info.state}`);

      // Attempt restart if failed
      if (info.state === 'failed') {
        this.logger.info(`Attempting to restart ${serverName}`);
        try {
          await restartProcess(serverName);
          this.logger.info(`Successfully restarted ${serverName}`);
        } catch (error) {
          this.logger.error(`Failed to restart ${serverName}: ${error}`);
        }
      }
      return;
    }

    // Check uptime
    if (info.startTime) {
      const uptime = Date.now() - info.startTime.getTime();
      if (uptime < 5000) {
        this.logger.debug(`Health check: ${serverName} still starting up`);
        return;
      }
    }

    // Additional health checks could go here
    // - HTTP endpoint check
    // - File descriptor check
    // - Memory usage check
    // etc.

    this.logger.debug(`Health check: ${serverName} is healthy`);
  }

  private printStatus(): void {
    const processes = getAllProcesses();

    console.log('\n' + '='.repeat(80));
    console.log('MCP Server Status'.padStart(50));
    console.log('='.repeat(80));

    if (processes.size === 0) {
      console.log('No servers running');
    } else {
      console.log(
        'NAME'.padEnd(25) +
        'STATE'.padEnd(12) +
        'PID'.padEnd(10) +
        'UPTIME'.padEnd(15) +
        'RESTARTS'
      );
      console.log('-'.repeat(80));

      for (const [name, info] of processes.entries()) {
        const uptime = info.startTime
          ? this.formatUptime(Date.now() - info.startTime.getTime())
          : 'N/A';

        console.log(
          name.padEnd(25) +
          info.state.padEnd(12) +
          (info.pid?.toString() || 'N/A').padEnd(10) +
          uptime.padEnd(15) +
          info.restartCount
        );
      }
    }

    console.log('='.repeat(80) + '\n');
  }

  private formatUptime(ms: number): string {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);

    if (days > 0) return `${days}d ${hours % 24}h`;
    if (hours > 0) return `${hours}h ${minutes % 60}m`;
    if (minutes > 0) return `${minutes}m ${seconds % 60}s`;
    return `${seconds}s`;
  }

  private notifyFailure(serverName: string): void {
    // Implement notification logic here
    // - Send email
    // - Post to Slack
    // - Trigger alert
    // - etc.

    this.logger.error(`CRITICAL: Server ${serverName} failed permanently`);
  }

  async stop(): Promise<void> {
    this.logger.info('Stopping MCP Server Manager');

    // Clear monitoring
    if (this.monitoringInterval) {
      clearInterval(this.monitoringInterval);
    }

    // Clear health checks
    for (const timer of this.healthCheckIntervals.values()) {
      clearInterval(timer);
    }

    // Stop all processes
    await cleanupAll();

    this.logger.info('MCP Server Manager stopped');
    this.logger.close();
  }

  async restart(serverName: string): Promise<void> {
    this.logger.info(`Restarting server: ${serverName}`);

    try {
      await restartProcess(serverName);
      this.logger.info(`Server ${serverName} restarted successfully`);
    } catch (error) {
      this.logger.error(`Failed to restart server ${serverName}: ${error}`);
      throw error;
    }
  }

  getStatus(): Map<string, ProcessInfo> {
    return getAllProcesses();
  }
}

// ============================================================================
// Main Application
// ============================================================================

async function main() {
  // Load configuration
  const configLoader = new ConfigLoader('./mcp-config.json');

  // Optionally generate example config
  if (process.argv.includes('--generate-config')) {
    configLoader.saveExample('./mcp-config.example.json');
    console.log('Example configuration generated. Edit and rename to mcp-config.json');
    process.exit(0);
  }

  const config = configLoader.load();

  // Create and start manager
  const manager = new MCPServerManager(config);

  // Setup graceful shutdown
  const shutdown = async () => {
    console.log('\nShutting down gracefully...');
    await manager.stop();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  // Handle uncaught errors
  process.on('uncaughtException', (error) => {
    console.error('Uncaught exception:', error);
    shutdown();
  });

  process.on('unhandledRejection', (reason) => {
    console.error('Unhandled rejection:', reason);
    shutdown();
  });

  // Start the manager
  try {
    await manager.start();

    // Print initial status
    setTimeout(() => {
      const status = manager.getStatus();
      console.log(`\nManaging ${status.size} MCP servers`);
      console.log('Press Ctrl+C to stop\n');
    }, 1000);

    // Keep the process alive
    await new Promise(() => {});
  } catch (error) {
    console.error('Fatal error:', error);
    await manager.stop();
    process.exit(1);
  }
}

// ============================================================================
// Entry Point
// ============================================================================

if (require.main === module) {
  main().catch((error) => {
    console.error('Fatal error:', error);
    process.exit(1);
  });
}

export { MCPServerManager, ConfigLoader, Logger };
