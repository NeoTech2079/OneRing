import { Express, Request, Response, NextFunction } from 'express';
import { promises as fs } from 'fs';
import path from 'path';
import {
  Plugin,
  PluginConfig,
  LoadedPlugin,
  PluginLoaderOptions,
  PluginExecutionResult,
  HookExecutionOptions,
  HealthStatus
} from './types';
import { PluginLoader } from './loader';
import { MCPServer } from '../registry';

/**
 * Plugin Manager - Central plugin orchestration
 */
export class PluginManager {
  private plugins: Map<string, LoadedPlugin> = new Map();
  private loader: PluginLoader;
  private options: PluginLoaderOptions;
  private initialized: boolean = false;

  constructor(options: Partial<PluginLoaderOptions> = {}) {
    this.options = {
      enabled: options.enabled ?? true,
      pluginsDir: options.pluginsDir || './plugins',
      hotReload: options.hotReload ?? false,
      allowUnsafe: options.allowUnsafe ?? false,
      maxLoadTime: options.maxLoadTime || 5000,
      configPath: options.configPath,
    };

    this.loader = new PluginLoader();
  }

  /**
   * Initialize and load all plugins
   */
  async initialize(app: Express, serverInfo: { name: string; version: string; env: string }): Promise<void> {
    if (!this.options.enabled) {
      console.log('[PluginManager] Plugins disabled');
      return;
    }

    console.log('[PluginManager] Initializing plugin system...');
    console.log(`[PluginManager] Plugins directory: ${this.options.pluginsDir}`);

    try {
      // Load plugin configuration
      const pluginConfigs = await this.loadPluginConfigs();

      // Discover plugins
      const pluginPaths = await this.loader.discoverPlugins(this.options.pluginsDir);
      console.log(`[PluginManager] Found ${pluginPaths.length} potential plugins`);

      // Load each plugin
      const loadPromises = pluginPaths.map(async (pluginPath) => {
        const pluginName = path.basename(pluginPath);

        // Get config or use defaults
        const config = pluginConfigs[pluginName] || {
          enabled: false,
          priority: 50,
          config: {}
        };

        if (!config.enabled) {
          console.log(`[PluginManager] Plugin '${pluginName}' is disabled, skipping`);
          return;
        }

        try {
          console.log(`[PluginManager] Loading plugin from: ${pluginPath}`);

          const loaded = await Promise.race([
            this.loader.loadPlugin(pluginPath, config, serverInfo),
            this.timeout(this.options.maxLoadTime, `Plugin load timeout: ${pluginName}`)
          ]);

          if (loaded.error) {
            console.error(`[PluginManager] Failed to load plugin '${pluginName}':`, loaded.error.message);
            if (this.options.allowUnsafe) {
              this.plugins.set(loaded.plugin.name, loaded);
            }
            return;
          }

          // Check dependencies
          if (loaded.plugin.dependencies) {
            const missing = loaded.plugin.dependencies.filter(dep => !this.plugins.has(dep));
            if (missing.length > 0) {
              throw new Error(`Missing dependencies: ${missing.join(', ')}`);
            }
          }

          this.plugins.set(loaded.plugin.name, loaded);
          console.log(`[PluginManager] Successfully loaded plugin '${loaded.plugin.name}' v${loaded.plugin.version}`);

        } catch (error) {
          console.error(`[PluginManager] Failed to load plugin '${pluginName}':`, error);
        }
      });

      await Promise.allSettled(loadPromises);

      // Execute onServerStart hooks
      await this.executeHook('onServerStart', app);

      // Register custom routes
      await this.registerPluginRoutes(app);

      this.initialized = true;
      console.log(`[PluginManager] Initialized ${this.plugins.size} plugins`);
      this.logPluginSummary();

    } catch (error) {
      console.error('[PluginManager] Failed to initialize plugins:', error);
      throw error;
    }
  }

  /**
   * Load plugin configurations from config file
   */
  private async loadPluginConfigs(): Promise<Record<string, PluginConfig>> {
    if (!this.options.configPath) {
      return {};
    }

    try {
      const content = await fs.readFile(this.options.configPath, 'utf-8');
      const config = JSON.parse(content);
      return config.plugins || {};
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        console.log('[PluginManager] No plugin config file found, using defaults');
        return {};
      }
      throw error;
    }
  }

  /**
   * Register custom routes from plugins
   */
  private async registerPluginRoutes(app: Express): Promise<void> {
    const sorted = this.getSortedPlugins();

    for (const loaded of sorted) {
      if (loaded.plugin.registerRoutes) {
        try {
          await loaded.plugin.registerRoutes(app, loaded.context);
          loaded.context.logger.info('Registered custom routes');
        } catch (error) {
          loaded.context.logger.error('Failed to register routes', { error });
        }
      }
    }
  }

  /**
   * Execute a lifecycle hook on all plugins
   */
  async executeHook(
    hookName: keyof Plugin,
    ...args: any[]
  ): Promise<PluginExecutionResult[]> {
    const options: HookExecutionOptions = {
      parallel: false,
      stopOnError: false,
      timeout: 10000,
    };

    return this.executeHookWithOptions(hookName, options, ...args);
  }

  /**
   * Execute a lifecycle hook with custom options
   */
  async executeHookWithOptions(
    hookName: keyof Plugin,
    options: HookExecutionOptions,
    ...args: any[]
  ): Promise<PluginExecutionResult[]> {
    if (!this.initialized && hookName !== 'onServerStart') {
      return [];
    }

    const sorted = this.getSortedPlugins();
    const results: PluginExecutionResult[] = [];

    const executePlugin = async (loaded: LoadedPlugin): Promise<PluginExecutionResult> => {
      const startTime = Date.now();
      const hook = loaded.plugin[hookName] as Function | undefined;

      if (!hook || typeof hook !== 'function') {
        return {
          success: true,
          pluginName: loaded.plugin.name,
          duration: 0,
        };
      }

      try {
        // Add context to args for hooks that need it
        const hookArgs = this.shouldInjectContext(hookName)
          ? [...args, loaded.context]
          : args;

        const promise = Promise.resolve(hook.apply(loaded.plugin, hookArgs));

        if (options.timeout) {
          await Promise.race([
            promise,
            this.timeout(options.timeout, `Hook '${String(hookName)}' timeout in plugin '${loaded.plugin.name}'`)
          ]);
        } else {
          await promise;
        }

        const duration = Date.now() - startTime;
        return {
          success: true,
          pluginName: loaded.plugin.name,
          duration,
        };

      } catch (error) {
        const duration = Date.now() - startTime;
        loaded.context.logger.error(`Hook '${String(hookName)}' failed`, { error });

        return {
          success: false,
          pluginName: loaded.plugin.name,
          duration,
          error: error as Error,
        };
      }
    };

    if (options.parallel) {
      // Execute all plugins in parallel
      const promises = sorted.map(executePlugin);
      const settled = await Promise.allSettled(promises);

      for (const result of settled) {
        if (result.status === 'fulfilled') {
          results.push(result.value);
        }
      }
    } else {
      // Execute plugins sequentially
      for (const loaded of sorted) {
        const result = await executePlugin(loaded);
        results.push(result);

        if (!result.success && options.stopOnError) {
          break;
        }
      }
    }

    return results;
  }

  /**
   * Determine if hook needs context injection
   */
  private shouldInjectContext(hookName: keyof Plugin): boolean {
    return ['afterResponse', 'onHealthCheck', 'onServerShutdown', 'registerRoutes'].includes(hookName as string);
  }

  /**
   * Get middleware for beforeRequest hook
   */
  getBeforeRequestMiddleware(): (req: Request, res: Response, next: NextFunction) => void {
    return async (req: Request, res: Response, next: NextFunction) => {
      if (!this.initialized) {
        return next();
      }

      const sorted = this.getSortedPlugins();

      for (const loaded of sorted) {
        if (loaded.plugin.beforeRequest) {
          try {
            // Execute middleware
            await new Promise<void>((resolve, reject) => {
              loaded.plugin.beforeRequest!(req, res, (err?: any) => {
                if (err) reject(err);
                else resolve();
              });
            });

            // If response was sent by plugin, stop
            if (res.headersSent) {
              return;
            }
          } catch (error) {
            loaded.context.logger.error('beforeRequest hook failed', { error });
            // Continue to next plugin
          }
        }
      }

      next();
    };
  }

  /**
   * Execute afterResponse hook
   */
  async afterResponse(req: Request, res: Response, data: any): Promise<void> {
    await this.executeHookWithOptions(
      'afterResponse',
      { parallel: true, stopOnError: false, timeout: 5000 },
      req,
      res,
      data
    );
  }

  /**
   * Execute onHealthCheck hook
   */
  async onHealthCheck(server: MCPServer, status: HealthStatus): Promise<void> {
    await this.executeHookWithOptions(
      'onHealthCheck',
      { parallel: true, stopOnError: false, timeout: 3000 },
      server,
      status
    );
  }

  /**
   * Shutdown all plugins
   */
  async shutdown(): Promise<void> {
    console.log('[PluginManager] Shutting down plugins...');

    await this.executeHookWithOptions(
      'onServerShutdown',
      { parallel: false, stopOnError: false, timeout: 10000 }
    );

    // Clear all plugins
    for (const loaded of this.plugins.values()) {
      if (!loaded.error) {
        this.loader.unloadPlugin(loaded.filePath);
      }
    }

    this.plugins.clear();
    this.initialized = false;

    console.log('[PluginManager] Shutdown complete');
  }

  /**
   * Get loaded plugins info
   */
  getPluginsInfo(): Array<{
    name: string;
    version: string;
    description?: string;
    enabled: boolean;
    priority: number;
    error?: string;
    loadedAt: Date;
  }> {
    return Array.from(this.plugins.values()).map(loaded => ({
      name: loaded.plugin.name,
      version: loaded.plugin.version,
      description: loaded.plugin.description,
      enabled: loaded.config.enabled,
      priority: loaded.config.priority,
      error: loaded.error?.message,
      loadedAt: loaded.loadedAt,
    }));
  }

  /**
   * Reload a specific plugin (for hot reload)
   */
  async reloadPlugin(pluginName: string, app: Express, serverInfo: any): Promise<void> {
    const loaded = this.plugins.get(pluginName);
    if (!loaded) {
      throw new Error(`Plugin '${pluginName}' not found`);
    }

    console.log(`[PluginManager] Reloading plugin '${pluginName}'...`);

    // Shutdown plugin
    if (loaded.plugin.onServerShutdown) {
      await loaded.plugin.onServerShutdown(loaded.context);
    }

    // Unload
    this.loader.unloadPlugin(loaded.filePath);
    this.plugins.delete(pluginName);

    // Reload
    const pluginPath = path.dirname(loaded.filePath);
    const reloaded = await this.loader.loadPlugin(pluginPath, loaded.config, serverInfo);

    if (reloaded.error) {
      throw reloaded.error;
    }

    this.plugins.set(reloaded.plugin.name, reloaded);

    // Initialize
    if (reloaded.plugin.onServerStart) {
      await reloaded.plugin.onServerStart(app, reloaded.context);
    }

    if (reloaded.plugin.registerRoutes) {
      await reloaded.plugin.registerRoutes(app, reloaded.context);
    }

    console.log(`[PluginManager] Plugin '${pluginName}' reloaded successfully`);
  }

  /**
   * Get plugins sorted by priority (higher first)
   */
  private getSortedPlugins(): LoadedPlugin[] {
    return Array.from(this.plugins.values())
      .filter(loaded => !loaded.error)
      .sort((a, b) => b.config.priority - a.config.priority);
  }

  /**
   * Log plugin summary
   */
  private logPluginSummary(): void {
    console.log('');
    console.log('═══════════════════════════════════════════════════════');
    console.log('  Plugin Summary');
    console.log('═══════════════════════════════════════════════════════');

    const sorted = this.getSortedPlugins();
    for (const loaded of sorted) {
      console.log(`  - ${loaded.plugin.name} v${loaded.plugin.version} (priority: ${loaded.config.priority})`);
      if (loaded.plugin.description) {
        console.log(`    ${loaded.plugin.description}`);
      }
    }

    const failed = Array.from(this.plugins.values()).filter(l => l.error);
    if (failed.length > 0) {
      console.log('');
      console.log('  Failed Plugins:');
      for (const loaded of failed) {
        console.log(`  - ${loaded.plugin.name}: ${loaded.error?.message}`);
      }
    }

    console.log('═══════════════════════════════════════════════════════');
    console.log('');
  }

  /**
   * Timeout helper
   */
  private timeout(ms: number, message: string): Promise<never> {
    return new Promise((_, reject) => {
      setTimeout(() => reject(new Error(message)), ms);
    });
  }
}

// Global plugin manager instance
let pluginManagerInstance: PluginManager | null = null;

/**
 * Get or create global plugin manager
 */
export function getPluginManager(): PluginManager | null {
  return pluginManagerInstance;
}

/**
 * Initialize global plugin manager
 */
export function initializePluginManager(options?: Partial<PluginLoaderOptions>): PluginManager {
  if (!pluginManagerInstance) {
    pluginManagerInstance = new PluginManager(options);
  }
  return pluginManagerInstance;
}

/**
 * Shutdown global plugin manager
 */
export async function shutdownPluginManager(): Promise<void> {
  if (pluginManagerInstance) {
    await pluginManagerInstance.shutdown();
    pluginManagerInstance = null;
  }
}
