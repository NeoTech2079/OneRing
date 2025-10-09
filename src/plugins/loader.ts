import { promises as fs } from 'fs';
import path from 'path';
import { Plugin, PluginManifest, PluginConfig, LoadedPlugin, PluginContext } from './types';
import { PluginLoggerImpl } from './PluginLogger';
import { PluginStorageImpl } from './PluginStorage';

/**
 * Plugin loader utility
 */
export class PluginLoader {
  private loadedModules: Map<string, any> = new Map();

  /**
   * Discover all plugins in a directory
   */
  async discoverPlugins(pluginsDir: string): Promise<string[]> {
    try {
      const entries = await fs.readdir(pluginsDir, { withFileTypes: true });
      const pluginDirs: string[] = [];

      for (const entry of entries) {
        if (entry.isDirectory()) {
          const pluginPath = path.join(pluginsDir, entry.name);

          // Check for valid plugin (has index.ts, index.js, or plugin.json)
          const files = await fs.readdir(pluginPath);
          const hasEntry = files.some(f =>
            f === 'index.ts' ||
            f === 'index.js' ||
            f === 'plugin.json' ||
            f === 'package.json'
          );

          if (hasEntry) {
            pluginDirs.push(pluginPath);
          }
        }
      }

      return pluginDirs;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        // Plugins directory doesn't exist, create it
        await fs.mkdir(pluginsDir, { recursive: true });
        return [];
      }
      throw error;
    }
  }

  /**
   * Load a plugin manifest (package.json or plugin.json)
   */
  async loadManifest(pluginPath: string): Promise<PluginManifest | null> {
    const manifestPaths = [
      path.join(pluginPath, 'plugin.json'),
      path.join(pluginPath, 'package.json')
    ];

    for (const manifestPath of manifestPaths) {
      try {
        const content = await fs.readFile(manifestPath, 'utf-8');
        const manifest = JSON.parse(content);

        // Validate required fields
        if (!manifest.name || !manifest.version) {
          continue;
        }

        return {
          name: manifest.name,
          version: manifest.version,
          description: manifest.description,
          author: manifest.author,
          homepage: manifest.homepage,
          license: manifest.license,
          main: manifest.main || 'index.js',
          dependencies: manifest.dependencies,
          requiredConfig: manifest.requiredConfig,
          minServerVersion: manifest.minServerVersion,
          maxServerVersion: manifest.maxServerVersion,
        };
      } catch (error) {
        // Continue to next manifest file
        continue;
      }
    }

    return null;
  }

  /**
   * Load a single plugin from a directory
   */
  async loadPlugin(
    pluginPath: string,
    config: PluginConfig,
    serverInfo: { name: string; version: string; env: string }
  ): Promise<LoadedPlugin> {
    const startTime = Date.now();
    let plugin: Plugin;
    let manifest: PluginManifest | null = null;

    try {
      // Try to load manifest first
      manifest = await this.loadManifest(pluginPath);

      // Determine entry point
      let entryPoint: string;
      if (manifest?.main) {
        entryPoint = path.join(pluginPath, manifest.main);
      } else {
        // Try common entry points
        const possibleEntries = ['index.ts', 'index.js', 'main.ts', 'main.js'];
        let found = false;

        for (const entry of possibleEntries) {
          const fullPath = path.join(pluginPath, entry);
          try {
            await fs.access(fullPath);
            entryPoint = fullPath;
            found = true;
            break;
          } catch {
            continue;
          }
        }

        if (!found) {
          throw new Error('No valid entry point found (index.js, index.ts, main.js, main.ts)');
        }
        entryPoint = entryPoint!;
      }

      // Load the plugin module
      plugin = await this.requirePlugin(entryPoint);

      // Validate plugin structure
      this.validatePlugin(plugin);

      // Validate version compatibility if specified
      if (manifest) {
        this.validateVersionCompatibility(manifest, serverInfo.version);
      }

      // Validate required config
      if (plugin.requiredConfig) {
        this.validateRequiredConfig(plugin.requiredConfig, config.config);
      }

      // Create plugin context
      const context: PluginContext = {
        config: config.config,
        logger: new PluginLoggerImpl(plugin.name),
        storage: new PluginStorageImpl(plugin.name),
        server: serverInfo,
      };

      const loadTime = Date.now() - startTime;
      context.logger.info(`Plugin loaded successfully in ${loadTime}ms`);

      return {
        plugin,
        config,
        context,
        filePath: entryPoint,
        loadedAt: new Date(),
      };
    } catch (error) {
      const loadedPlugin: LoadedPlugin = {
        plugin: {
          name: manifest?.name || path.basename(pluginPath),
          version: manifest?.version || '0.0.0'
        },
        config,
        context: {
          config: config.config,
          logger: new PluginLoggerImpl(manifest?.name || path.basename(pluginPath)),
          storage: new PluginStorageImpl(manifest?.name || path.basename(pluginPath)),
          server: serverInfo,
        },
        filePath: pluginPath,
        loadedAt: new Date(),
        error: error as Error,
      };

      return loadedPlugin;
    }
  }

  /**
   * Require/import a plugin module
   */
  private async requirePlugin(filePath: string): Promise<Plugin> {
    // Clear require cache for hot reload
    delete require.cache[require.resolve(filePath)];

    let module: any;

    if (filePath.endsWith('.ts')) {
      // For TypeScript, use dynamic import with tsx
      // In production, TypeScript should be compiled to JavaScript
      if (process.env.NODE_ENV === 'production') {
        throw new Error('TypeScript plugins are not supported in production. Please compile to JavaScript.');
      }

      // Use dynamic import for ES modules
      module = await import(filePath);
    } else {
      // For JavaScript, use require
      module = require(filePath);
    }

    // Handle both default and named exports
    const plugin = module.default || module;

    if (!plugin) {
      throw new Error('Plugin module must export a plugin object');
    }

    return plugin;
  }

  /**
   * Validate plugin structure
   */
  private validatePlugin(plugin: Plugin): void {
    if (!plugin.name || typeof plugin.name !== 'string') {
      throw new Error('Plugin must have a valid name');
    }

    if (!plugin.version || typeof plugin.version !== 'string') {
      throw new Error('Plugin must have a valid version');
    }

    // Validate version format (semver)
    const versionRegex = /^\d+\.\d+\.\d+(-[\w.]+)?$/;
    if (!versionRegex.test(plugin.version)) {
      throw new Error(`Invalid version format: ${plugin.version}. Use semantic versioning (e.g., 1.0.0)`);
    }
  }

  /**
   * Validate version compatibility
   */
  private validateVersionCompatibility(manifest: PluginManifest, serverVersion: string): void {
    if (manifest.minServerVersion) {
      if (this.compareVersions(serverVersion, manifest.minServerVersion) < 0) {
        throw new Error(
          `Plugin requires server version >= ${manifest.minServerVersion}, but current version is ${serverVersion}`
        );
      }
    }

    if (manifest.maxServerVersion) {
      if (this.compareVersions(serverVersion, manifest.maxServerVersion) > 0) {
        throw new Error(
          `Plugin requires server version <= ${manifest.maxServerVersion}, but current version is ${serverVersion}`
        );
      }
    }
  }

  /**
   * Compare semantic versions
   */
  private compareVersions(v1: string, v2: string): number {
    const parts1 = v1.split('.').map(Number);
    const parts2 = v2.split('.').map(Number);

    for (let i = 0; i < 3; i++) {
      if (parts1[i] > parts2[i]) return 1;
      if (parts1[i] < parts2[i]) return -1;
    }

    return 0;
  }

  /**
   * Validate required configuration
   */
  private validateRequiredConfig(required: string[], config: Record<string, any>): void {
    const missing = required.filter(key => !(key in config));

    if (missing.length > 0) {
      throw new Error(
        `Plugin requires configuration keys: ${missing.join(', ')}`
      );
    }
  }

  /**
   * Unload a plugin (cleanup)
   */
  unloadPlugin(filePath: string): void {
    delete require.cache[require.resolve(filePath)];
    this.loadedModules.delete(filePath);
  }
}
