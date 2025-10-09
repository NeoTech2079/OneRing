import { PluginManager } from '../plugins/PluginManager';
import { PluginLoader } from '../plugins/loader';
import { Plugin, PluginConfig } from '../plugins/types';
import express, { Express } from 'express';

describe('Plugin System', () => {
  let app: Express;
  let pluginManager: PluginManager;

  beforeEach(() => {
    app = express();
    pluginManager = new PluginManager({
      enabled: true,
      pluginsDir: './test-plugins',
      hotReload: false,
      allowUnsafe: false,
      maxLoadTime: 5000,
    });
  });

  describe('PluginLoader', () => {
    let loader: PluginLoader;

    beforeEach(() => {
      loader = new PluginLoader();
    });

    test('should validate plugin structure', () => {
      const validPlugin: Plugin = {
        name: 'test-plugin',
        version: '1.0.0',
      };

      // Should not throw
      expect(() => {
        (loader as any).validatePlugin(validPlugin);
      }).not.toThrow();
    });

    test('should reject plugin without name', () => {
      const invalidPlugin = {
        version: '1.0.0',
      } as Plugin;

      expect(() => {
        (loader as any).validatePlugin(invalidPlugin);
      }).toThrow('Plugin must have a valid name');
    });

    test('should reject plugin without version', () => {
      const invalidPlugin = {
        name: 'test-plugin',
      } as Plugin;

      expect(() => {
        (loader as any).validatePlugin(invalidPlugin);
      }).toThrow('Plugin must have a valid version');
    });

    test('should reject invalid version format', () => {
      const invalidPlugin: Plugin = {
        name: 'test-plugin',
        version: 'invalid',
      };

      expect(() => {
        (loader as any).validatePlugin(invalidPlugin);
      }).toThrow('Invalid version format');
    });

    test('should validate required config', () => {
      const config = {
        apiKey: 'test-key',
        endpoint: 'https://api.example.com',
      };

      const required = ['apiKey', 'endpoint'];

      expect(() => {
        (loader as any).validateRequiredConfig(required, config);
      }).not.toThrow();
    });

    test('should reject missing required config', () => {
      const config = {
        apiKey: 'test-key',
      };

      const required = ['apiKey', 'endpoint'];

      expect(() => {
        (loader as any).validateRequiredConfig(required, config);
      }).toThrow('Plugin requires configuration keys: endpoint');
    });

    test('should compare versions correctly', () => {
      const loader = new PluginLoader();

      expect((loader as any).compareVersions('1.0.0', '1.0.0')).toBe(0);
      expect((loader as any).compareVersions('1.1.0', '1.0.0')).toBe(1);
      expect((loader as any).compareVersions('1.0.0', '1.1.0')).toBe(-1);
      expect((loader as any).compareVersions('2.0.0', '1.9.9')).toBe(1);
    });
  });

  describe('PluginManager', () => {
    test('should initialize plugin manager', () => {
      expect(pluginManager).toBeDefined();
    });

    test('should execute hooks in priority order', async () => {
      const executionOrder: string[] = [];

      const plugin1: Plugin = {
        name: 'plugin1',
        version: '1.0.0',
        onServerStart: async () => {
          executionOrder.push('plugin1');
        },
      };

      const plugin2: Plugin = {
        name: 'plugin2',
        version: '1.0.0',
        onServerStart: async () => {
          executionOrder.push('plugin2');
        },
      };

      const config1: PluginConfig = { enabled: true, priority: 50, config: {} };
      const config2: PluginConfig = { enabled: true, priority: 90, config: {} };

      // Manually add plugins for testing
      (pluginManager as any).plugins.set('plugin1', {
        plugin: plugin1,
        config: config1,
        context: {
          config: {},
          logger: { info: jest.fn(), debug: jest.fn(), warn: jest.fn(), error: jest.fn() },
          storage: new Map(),
          server: { name: 'Test', version: '1.0.0', env: 'test' },
        },
        filePath: '/test/plugin1',
        loadedAt: new Date(),
      });

      (pluginManager as any).plugins.set('plugin2', {
        plugin: plugin2,
        config: config2,
        context: {
          config: {},
          logger: { info: jest.fn(), debug: jest.fn(), warn: jest.fn(), error: jest.fn() },
          storage: new Map(),
          server: { name: 'Test', version: '1.0.0', env: 'test' },
        },
        filePath: '/test/plugin2',
        loadedAt: new Date(),
      });

      (pluginManager as any).initialized = true;

      await pluginManager.executeHook('onServerStart', app);

      // Higher priority (plugin2: 90) should execute before lower priority (plugin1: 50)
      expect(executionOrder).toEqual(['plugin2', 'plugin1']);
    });

    test('should isolate plugin errors', async () => {
      const workingPlugin: Plugin = {
        name: 'working',
        version: '1.0.0',
        onServerStart: async () => {
          // Do nothing
        },
      };

      const failingPlugin: Plugin = {
        name: 'failing',
        version: '1.0.0',
        onServerStart: async () => {
          throw new Error('Plugin failed');
        },
      };

      const config: PluginConfig = { enabled: true, priority: 50, config: {} };

      (pluginManager as any).plugins.set('working', {
        plugin: workingPlugin,
        config,
        context: {
          config: {},
          logger: { info: jest.fn(), debug: jest.fn(), warn: jest.fn(), error: jest.fn() },
          storage: new Map(),
          server: { name: 'Test', version: '1.0.0', env: 'test' },
        },
        filePath: '/test/working',
        loadedAt: new Date(),
      });

      (pluginManager as any).plugins.set('failing', {
        plugin: failingPlugin,
        config,
        context: {
          config: {},
          logger: { info: jest.fn(), debug: jest.fn(), warn: jest.fn(), error: jest.fn() },
          storage: new Map(),
          server: { name: 'Test', version: '1.0.0', env: 'test' },
        },
        filePath: '/test/failing',
        loadedAt: new Date(),
      });

      (pluginManager as any).initialized = true;

      const results = await pluginManager.executeHook('onServerStart', app);

      // Both plugins should have executed
      expect(results).toHaveLength(2);

      // Working plugin should succeed
      const workingResult = results.find(r => r.pluginName === 'working');
      expect(workingResult?.success).toBe(true);

      // Failing plugin should fail but not crash
      const failingResult = results.find(r => r.pluginName === 'failing');
      expect(failingResult?.success).toBe(false);
      expect(failingResult?.error).toBeDefined();
    });

    test('should get plugins info', () => {
      const plugin: Plugin = {
        name: 'test-plugin',
        version: '1.0.0',
        description: 'Test plugin',
      };

      const config: PluginConfig = { enabled: true, priority: 50, config: {} };

      (pluginManager as any).plugins.set('test-plugin', {
        plugin,
        config,
        context: {
          config: {},
          logger: { info: jest.fn(), debug: jest.fn(), warn: jest.fn(), error: jest.fn() },
          storage: new Map(),
          server: { name: 'Test', version: '1.0.0', env: 'test' },
        },
        filePath: '/test/test-plugin',
        loadedAt: new Date(),
      });

      const info = pluginManager.getPluginsInfo();

      expect(info).toHaveLength(1);
      expect(info[0].name).toBe('test-plugin');
      expect(info[0].version).toBe('1.0.0');
      expect(info[0].description).toBe('Test plugin');
      expect(info[0].enabled).toBe(true);
      expect(info[0].priority).toBe(50);
    });

    test('should stop execution on error when stopOnError is true', async () => {
      const executionOrder: string[] = [];

      const plugin1: Plugin = {
        name: 'plugin1',
        version: '1.0.0',
        onServerStart: async () => {
          executionOrder.push('plugin1');
          throw new Error('Plugin 1 failed');
        },
      };

      const plugin2: Plugin = {
        name: 'plugin2',
        version: '1.0.0',
        onServerStart: async () => {
          executionOrder.push('plugin2');
        },
      };

      const config: PluginConfig = { enabled: true, priority: 50, config: {} };

      (pluginManager as any).plugins.set('plugin1', {
        plugin: plugin1,
        config,
        context: {
          config: {},
          logger: { info: jest.fn(), debug: jest.fn(), warn: jest.fn(), error: jest.fn() },
          storage: new Map(),
          server: { name: 'Test', version: '1.0.0', env: 'test' },
        },
        filePath: '/test/plugin1',
        loadedAt: new Date(),
      });

      (pluginManager as any).plugins.set('plugin2', {
        plugin: plugin2,
        config,
        context: {
          config: {},
          logger: { info: jest.fn(), debug: jest.fn(), warn: jest.fn(), error: jest.fn() },
          storage: new Map(),
          server: { name: 'Test', version: '1.0.0', env: 'test' },
        },
        filePath: '/test/plugin2',
        loadedAt: new Date(),
      });

      (pluginManager as any).initialized = true;

      const results = await pluginManager.executeHookWithOptions(
        'onServerStart',
        { stopOnError: true },
        app
      );

      // Only plugin1 should have executed
      expect(executionOrder).toEqual(['plugin1']);
      expect(results).toHaveLength(1);
    });
  });
});
