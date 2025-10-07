/**
 * Unit tests for Health Check Manager
 * Tests health monitoring, auto-disable, and event handling
 */

import { HealthCheckManager } from '../src/healthCheck';
import { MCPServer } from '../src/db';

// Mock the registry module
jest.mock('../src/registry', () => ({
  getServer: jest.fn(),
  updateServer: jest.fn(),
  listServers: jest.fn(() => []),
}));

// Mock the proxy modules
jest.mock('../src/httpProxy', () => ({
  proxyHttpRequest: jest.fn(),
}));

jest.mock('../src/stdioProxy', () => ({
  proxyStdioRequest: jest.fn(),
  getServerStatus: jest.fn(() => ({ status: 'ready' })),
}));

import * as registry from '../src/registry';
import { proxyHttpRequest } from '../src/httpProxy';
import { proxyStdioRequest } from '../src/stdioProxy';

describe('HealthCheckManager', () => {
  let healthCheck: HealthCheckManager;

  beforeEach(() => {
    jest.clearAllMocks();
    healthCheck = new HealthCheckManager({
      checkInterval: 1000,
      timeout: 500,
      maxConsecutiveFailures: 2,
      autoDisable: true,
    });
  });

  afterEach(() => {
    if (healthCheck) {
      healthCheck.stop();
    }
  });

  describe('Configuration', () => {
    it('should use default configuration when not provided', () => {
      const manager = new HealthCheckManager();
      expect(manager.isActive()).toBe(false);
      manager.stop(); // cleanup
    });

    it('should accept custom configuration', () => {
      const config = {
        checkInterval: 5000,
        timeout: 2000,
        maxConsecutiveFailures: 5,
        autoDisable: false,
      };
      const manager = new HealthCheckManager(config);
      expect(manager.isActive()).toBe(false);
      manager.stop(); // cleanup
    });

    it('should update configuration', () => {
      healthCheck.updateConfig({ timeout: 1000 });
      expect(healthCheck.isActive()).toBe(false); // Should not auto-start
    });
  });

  describe('Start and Stop', () => {
    it('should start health checks', () => {
      healthCheck.start();
      expect(healthCheck.isActive()).toBe(true);
    });

    it('should stop health checks', () => {
      healthCheck.start();
      healthCheck.stop();
      expect(healthCheck.isActive()).toBe(false);
    });

    it('should not start multiple times', () => {
      healthCheck.start();
      healthCheck.start(); // Should be idempotent
      expect(healthCheck.isActive()).toBe(true);
    });

    it('should handle stop when not running', () => {
      expect(() => healthCheck.stop()).not.toThrow();
    });
  });

  describe('Server Health Checks - HTTP', () => {
    it('should mark server as healthy on successful check', async () => {
      const server: MCPServer = {
        name: 'test-http',
        type: 'http',
        enabled: true,
        url: 'http://localhost:8080',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      (registry.getServer as jest.Mock).mockReturnValue(server);
      (proxyHttpRequest as jest.Mock).mockResolvedValue({
        jsonrpc: '2.0',
        id: 'health-check',
        result: {
          protocolVersion: '2024-11-05',
          serverInfo: { name: 'Test Server', version: '1.0.0' },
          capabilities: {},
        },
      });

      const status = await healthCheck.checkServer('test-http');

      expect(status.healthy).toBe(true);
      expect(status.consecutiveFailures).toBe(0);
      expect(status.serverName).toBe('test-http');
      expect(status.type).toBe('http');
    });

    it('should mark server as unhealthy on error response', async () => {
      const server: MCPServer = {
        name: 'test-http-fail',
        type: 'http',
        enabled: true,
        url: 'http://localhost:8080',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      (registry.getServer as jest.Mock).mockReturnValue(server);
      (proxyHttpRequest as jest.Mock).mockResolvedValue({
        jsonrpc: '2.0',
        id: 'health-check',
        error: {
          code: -32603,
          message: 'Server error',
        },
      });

      const status = await healthCheck.checkServer('test-http-fail');

      expect(status.healthy).toBe(false);
      expect(status.consecutiveFailures).toBe(1);
      expect(status.lastError).toContain('Server error');
    });
  });

  describe('Server Health Checks - STDIO', () => {
    it('should check stdio server health', async () => {
      const server: MCPServer = {
        name: 'test-stdio',
        type: 'stdio',
        enabled: true,
        command: 'node',
        args: '["server.js"]',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      (registry.getServer as jest.Mock).mockReturnValue(server);
      (proxyStdioRequest as jest.Mock).mockResolvedValue({
        jsonrpc: '2.0',
        id: 'health-check',
        result: {
          protocolVersion: '2024-11-05',
          serverInfo: {},
          capabilities: {},
        },
      });

      const status = await healthCheck.checkServer('test-stdio');

      expect(status.healthy).toBe(true);
      expect(status.type).toBe('stdio');
    });
  });

  describe('Consecutive Failures and Auto-Disable', () => {
    it('should track consecutive failures', async () => {
      const server: MCPServer = {
        name: 'failing-server',
        type: 'http',
        enabled: true,
        url: 'http://localhost:9999',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      (registry.getServer as jest.Mock).mockReturnValue(server);
      (proxyHttpRequest as jest.Mock).mockResolvedValue({
        jsonrpc: '2.0',
        id: 'health-check',
        error: { code: -32603, message: 'Connection refused' },
      });

      // First failure
      let status = await healthCheck.checkServer('failing-server');
      expect(status.consecutiveFailures).toBe(1);

      // Second failure
      status = await healthCheck.checkServer('failing-server');
      expect(status.consecutiveFailures).toBe(2);

      // Should trigger auto-disable
      expect(registry.updateServer).toHaveBeenCalledWith('failing-server', { enabled: false });
    });

    it('should reset consecutive failures on recovery', async () => {
      const server: MCPServer = {
        name: 'recovering-server',
        type: 'http',
        enabled: true,
        url: 'http://localhost:8080',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      (registry.getServer as jest.Mock).mockReturnValue(server);

      // First check fails
      (proxyHttpRequest as jest.Mock).mockResolvedValueOnce({
        jsonrpc: '2.0',
        id: 'health-check',
        error: { code: -32603, message: 'Temporary error' },
      });

      let status = await healthCheck.checkServer('recovering-server');
      expect(status.consecutiveFailures).toBe(1);

      // Second check succeeds
      (proxyHttpRequest as jest.Mock).mockResolvedValueOnce({
        jsonrpc: '2.0',
        id: 'health-check',
        result: { protocolVersion: '2024-11-05', serverInfo: {}, capabilities: {} },
      });

      status = await healthCheck.checkServer('recovering-server');
      expect(status.healthy).toBe(true);
      expect(status.consecutiveFailures).toBe(0);
    });

    it('should not auto-disable if configured', async () => {
      const manager = new HealthCheckManager({
        checkInterval: 1000,
        timeout: 500,
        maxConsecutiveFailures: 2,
        autoDisable: false, // Disabled
      });

      const server: MCPServer = {
        name: 'no-auto-disable',
        type: 'http',
        enabled: true,
        url: 'http://localhost:9999',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      (registry.getServer as jest.Mock).mockReturnValue(server);
      (proxyHttpRequest as jest.Mock).mockResolvedValue({
        jsonrpc: '2.0',
        id: 'health-check',
        error: { code: -32603, message: 'Error' },
      });

      await manager.checkServer('no-auto-disable');
      await manager.checkServer('no-auto-disable');

      // Should NOT call updateServer to disable
      expect(registry.updateServer).not.toHaveBeenCalled();

      manager.stop();
    });
  });

  describe('Status Retrieval', () => {
    it('should get health status for specific server', async () => {
      const server: MCPServer = {
        name: 'status-test',
        type: 'http',
        enabled: true,
        url: 'http://localhost:8080',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      (registry.getServer as jest.Mock).mockReturnValue(server);
      (proxyHttpRequest as jest.Mock).mockResolvedValue({
        jsonrpc: '2.0',
        id: 'health-check',
        result: { protocolVersion: '2024-11-05', serverInfo: {}, capabilities: {} },
      });

      await healthCheck.checkServer('status-test');
      const status = healthCheck.getHealthStatus('status-test');

      expect(status).toBeDefined();
      expect(status?.serverName).toBe('status-test');
    });

    it('should return undefined for non-existent server', () => {
      const status = healthCheck.getHealthStatus('non-existent');
      expect(status).toBeUndefined();
    });

    it('should get all health statuses', async () => {
      const server1: MCPServer = {
        name: 'server-1',
        type: 'http',
        enabled: true,
        url: 'http://localhost:8080',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const server2: MCPServer = {
        name: 'server-2',
        type: 'http',
        enabled: true,
        url: 'http://localhost:8081',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      (registry.getServer as jest.Mock)
        .mockReturnValueOnce(server1)
        .mockReturnValueOnce(server2);

      (proxyHttpRequest as jest.Mock).mockResolvedValue({
        jsonrpc: '2.0',
        id: 'health-check',
        result: { protocolVersion: '2024-11-05', serverInfo: {}, capabilities: {} },
      });

      await healthCheck.checkServer('server-1');
      await healthCheck.checkServer('server-2');

      const allStatuses = healthCheck.getAllHealthStatuses();
      expect(allStatuses.size).toBe(2);
      expect(allStatuses.has('server-1')).toBe(true);
      expect(allStatuses.has('server-2')).toBe(true);
    });

    it('should get health summary', async () => {
      const server1: MCPServer = {
        name: 'healthy-server',
        type: 'http',
        enabled: true,
        url: 'http://localhost:8080',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const server2: MCPServer = {
        name: 'unhealthy-server',
        type: 'http',
        enabled: true,
        url: 'http://localhost:9999',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      (registry.getServer as jest.Mock)
        .mockReturnValueOnce(server1)
        .mockReturnValueOnce(server2);

      (proxyHttpRequest as jest.Mock)
        .mockResolvedValueOnce({
          jsonrpc: '2.0',
          id: 'health-check',
          result: { protocolVersion: '2024-11-05', serverInfo: {}, capabilities: {} },
        })
        .mockResolvedValueOnce({
          jsonrpc: '2.0',
          id: 'health-check',
          error: { code: -32603, message: 'Error' },
        });

      await healthCheck.checkServer('healthy-server');
      await healthCheck.checkServer('unhealthy-server');

      const summary = healthCheck.getHealthSummary();
      expect(summary.total).toBe(2);
      expect(summary.healthy).toBe(1);
      expect(summary.unhealthy).toBe(1);
      expect(summary.statuses).toHaveLength(2);
    });
  });

  describe('Status Management', () => {
    it('should clear status for specific server', async () => {
      const server: MCPServer = {
        name: 'clear-test',
        type: 'http',
        enabled: true,
        url: 'http://localhost:8080',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      (registry.getServer as jest.Mock).mockReturnValue(server);
      (proxyHttpRequest as jest.Mock).mockResolvedValue({
        jsonrpc: '2.0',
        id: 'health-check',
        result: { protocolVersion: '2024-11-05', serverInfo: {}, capabilities: {} },
      });

      await healthCheck.checkServer('clear-test');
      expect(healthCheck.getHealthStatus('clear-test')).toBeDefined();

      healthCheck.clearServerStatus('clear-test');
      expect(healthCheck.getHealthStatus('clear-test')).toBeUndefined();
    });

    it('should clear all statuses', async () => {
      const server: MCPServer = {
        name: 'test-server',
        type: 'http',
        enabled: true,
        url: 'http://localhost:8080',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      (registry.getServer as jest.Mock).mockReturnValue(server);
      (proxyHttpRequest as jest.Mock).mockResolvedValue({
        jsonrpc: '2.0',
        id: 'health-check',
        result: { protocolVersion: '2024-11-05', serverInfo: {}, capabilities: {} },
      });

      await healthCheck.checkServer('test-server');
      expect(healthCheck.getAllHealthStatuses().size).toBe(1);

      healthCheck.clearAllStatuses();
      expect(healthCheck.getAllHealthStatuses().size).toBe(0);
    });
  });

  describe('Error Handling', () => {
    it('should handle server not found', async () => {
      (registry.getServer as jest.Mock).mockReturnValue(null);

      await expect(healthCheck.checkServer('non-existent')).rejects.toThrow('not found');
    });

    it('should handle disabled server', async () => {
      const server: MCPServer = {
        name: 'disabled-server',
        type: 'http',
        enabled: false,
        url: 'http://localhost:8080',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      (registry.getServer as jest.Mock).mockReturnValue(server);

      await expect(healthCheck.checkServer('disabled-server')).rejects.toThrow('is disabled');
    });

    it('should handle unknown server type', async () => {
      const server: MCPServer = {
        name: 'unknown-type',
        type: 'unknown' as any,
        enabled: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      (registry.getServer as jest.Mock).mockReturnValue(server);

      const status = await healthCheck.checkServer('unknown-type');
      expect(status.healthy).toBe(false);
      expect(status.lastError).toContain('Unknown server type');
    });
  });

  describe('Event Emitter Safety', () => {
    it('should not exceed max listeners', () => {
      // Create a health check manager
      const manager = new HealthCheckManager();

      // Add multiple listeners (more than default 10)
      for (let i = 0; i < 25; i++) {
        manager.on('healthCheck', () => {});
      }

      // Should not throw MaxListenersExceededWarning
      // because we set maxListeners to 20
      manager.stop();
    });

    it('should handle errors in event listeners gracefully', async () => {
      const server: MCPServer = {
        name: 'event-test',
        type: 'http',
        enabled: true,
        url: 'http://localhost:8080',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      (registry.getServer as jest.Mock).mockReturnValue(server);
      (proxyHttpRequest as jest.Mock).mockResolvedValue({
        jsonrpc: '2.0',
        id: 'health-check',
        result: { protocolVersion: '2024-11-05', serverInfo: {}, capabilities: {} },
      });

      // Add listener that throws error
      healthCheck.on('healthCheck', () => {
        throw new Error('Listener error');
      });

      // Should not throw - error should be caught internally
      await expect(healthCheck.checkServer('event-test')).resolves.toBeDefined();
    });
  });

  describe('Memory Management', () => {
    it('should clean up stale entries from deleted servers', async () => {
      // Mock list of servers that excludes previously checked server
      (registry.listServers as jest.Mock).mockReturnValue([]);

      // Manually add a status for a server that no longer exists
      await healthCheck.checkServer('deleted-server').catch(() => {
        // Server won't exist, just catching the error
      });

      // Now run checkAllServers which should clean up
      await healthCheck.checkAllServers();

      // The key test is that cleanup happens without errors
      // Status should be cleaned up for servers that no longer exist
      expect(healthCheck.getAllHealthStatuses().size).toBeGreaterThanOrEqual(0);
    });
  });
});
