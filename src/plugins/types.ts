import { Express, Request, Response, NextFunction } from 'express';
import { MCPServer } from '../registry';

/**
 * Health status interface for health check hooks
 */
export interface HealthStatus {
  healthy: boolean;
  responseTime?: number;
  error?: string;
  lastCheck: Date;
  consecutiveFailures: number;
}

/**
 * Plugin context - what plugins have access to
 */
export interface PluginContext {
  config: Record<string, any>;
  logger: PluginLogger;
  storage: PluginStorage;
  server: {
    name: string;
    version: string;
    env: string;
  };
}

/**
 * Logger interface for plugins
 */
export interface PluginLogger {
  debug(message: string, meta?: Record<string, any>): void;
  info(message: string, meta?: Record<string, any>): void;
  warn(message: string, meta?: Record<string, any>): void;
  error(message: string, meta?: Record<string, any>): void;
}

/**
 * Simple key-value storage interface for plugins
 */
export interface PluginStorage {
  get<T = any>(key: string): T | undefined;
  set<T = any>(key: string, value: T): void;
  delete(key: string): boolean;
  has(key: string): boolean;
  clear(): void;
}

/**
 * Plugin metadata and lifecycle hooks
 */
export interface Plugin {
  // Required metadata
  name: string;
  version: string;

  // Optional metadata
  description?: string;
  author?: string;
  homepage?: string;
  license?: string;

  // Dependencies
  dependencies?: string[];  // Other plugin names
  requiredConfig?: string[];  // Required config keys

  // Lifecycle hooks (all optional)

  /**
   * Called when server initializes, before routes are registered
   * Use this to set up plugin state, validate config, etc.
   */
  onServerStart?(app: Express, context: PluginContext): Promise<void> | void;

  /**
   * Express middleware executed before MCP routing
   * Use this for authentication, logging, request modification, etc.
   */
  beforeRequest?(req: Request, res: Response, next: NextFunction): Promise<void> | void;

  /**
   * Called after MCP response is ready but before sending to client
   * Use this for response transformation, logging, metrics, etc.
   */
  afterResponse?(req: Request, res: Response, data: any, context: PluginContext): Promise<void> | void;

  /**
   * Called when health check completes for a server
   * Use this for monitoring, alerting, metrics collection, etc.
   */
  onHealthCheck?(server: MCPServer, status: HealthStatus, context: PluginContext): Promise<void> | void;

  /**
   * Called during graceful shutdown
   * Use this for cleanup, flushing buffers, closing connections, etc.
   */
  onServerShutdown?(context: PluginContext): Promise<void> | void;

  /**
   * Custom routes/endpoints registration
   * Use this to add plugin-specific API endpoints
   */
  registerRoutes?(app: Express, context: PluginContext): Promise<void> | void;
}

/**
 * Plugin configuration from config file
 */
export interface PluginConfig {
  enabled: boolean;
  priority: number;  // Execution order (higher = earlier)
  config: Record<string, any>;  // Plugin-specific config
}

/**
 * Loaded plugin instance with context
 */
export interface LoadedPlugin {
  plugin: Plugin;
  config: PluginConfig;
  context: PluginContext;
  filePath: string;
  loadedAt: Date;
  error?: Error;
}

/**
 * Plugin manifest (optional package.json or plugin.json)
 */
export interface PluginManifest {
  name: string;
  version: string;
  description?: string;
  author?: string;
  homepage?: string;
  license?: string;
  main: string;  // Entry point file
  dependencies?: Record<string, string>;
  requiredConfig?: string[];
  minServerVersion?: string;
  maxServerVersion?: string;
}

/**
 * Plugin loader options
 */
export interface PluginLoaderOptions {
  enabled: boolean;
  pluginsDir: string;
  hotReload: boolean;
  allowUnsafe: boolean;  // Allow plugins without sandbox
  maxLoadTime: number;  // Max time to load a plugin (ms)
  configPath?: string;  // Path to plugins.json
}

/**
 * Plugin execution result
 */
export interface PluginExecutionResult {
  success: boolean;
  pluginName: string;
  duration: number;
  error?: Error;
}

/**
 * Hook execution options
 */
export interface HookExecutionOptions {
  parallel?: boolean;  // Execute hooks in parallel
  stopOnError?: boolean;  // Stop execution if any hook fails
  timeout?: number;  // Max time for hook execution (ms)
}
