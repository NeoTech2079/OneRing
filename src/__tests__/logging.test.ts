import { getLogManager, shutdownLogManager } from '../logging';
import { initDatabase, closeDatabase } from '../db';
import path from 'path';
import fs from 'fs';

// Test database path
const TEST_DB_PATH = path.join(__dirname, '../../data/test-onering.sqlite');

describe('LogManager', () => {
  beforeAll(() => {
    // Initialize test database
    initDatabase(TEST_DB_PATH);
  });

  afterAll(() => {
    // Cleanup
    shutdownLogManager();
    closeDatabase();

    // Remove test database
    if (fs.existsSync(TEST_DB_PATH)) {
      fs.unlinkSync(TEST_DB_PATH);
    }
  });

  describe('logRequest', () => {
    it('should log a successful request', async () => {
      const logManager = getLogManager();

      await logManager.logRequest({
        server_name: 'test-server',
        method: 'tools/call',
        tool_name: 'test-server.test_tool',
        execution_time_ms: 150,
        success: true,
        request_size: 256,
        response_size: 512,
        client_ip: '127.0.0.1',
      });

      // Flush manually for testing
      logManager.flush();

      const logs = logManager.queryLogs({ server_name: 'test-server', limit: 10 });
      expect(logs.length).toBeGreaterThan(0);

      // Find the successful test_tool log
      const log = logs.find(l => l.tool_name === 'test-server.test_tool');
      expect(log).toBeDefined();
      expect(log.server_name).toBe('test-server');
      expect(log.method).toBe('tools/call');
      expect(log.tool_name).toBe('test-server.test_tool');
      expect(log.success).toBe(1);
    });

    it('should log a failed request with error details', async () => {
      const logManager = getLogManager();

      await logManager.logRequest({
        server_name: 'test-server',
        method: 'tools/call',
        tool_name: 'test-server.failing_tool',
        execution_time_ms: 50,
        success: false,
        error_code: -32603,
        error_message: 'Internal error',
        request_size: 128,
        response_size: 256,
      });

      // Flush manually for testing
      logManager.flush();

      const logs = logManager.queryLogs({
        server_name: 'test-server',
        limit: 10
      });

      expect(logs.length).toBeGreaterThan(0);

      // Find the failing_tool log
      const log = logs.find(l => l.tool_name === 'test-server.failing_tool');
      expect(log).toBeDefined();
      expect(log.success).toBe(0);
      expect(log.error_code).toBe(-32603);
      expect(log.error_message).toBe('Internal error');
    });
  });

  describe('queryLogs', () => {
    beforeAll(async () => {
      const logManager = getLogManager();

      // Add test logs
      for (let i = 0; i < 10; i++) {
        await logManager.logRequest({
          server_name: i % 2 === 0 ? 'server-a' : 'server-b',
          method: 'tools/call',
          tool_name: `test.tool_${i}`,
          execution_time_ms: 100 + i * 10,
          success: i % 3 !== 0,
          request_size: 100,
          response_size: 200,
        });
      }

      // Wait for batch flush
      await new Promise(resolve => setTimeout(resolve, 6000));
    });

    it('should filter logs by server name', () => {
      const logManager = getLogManager();
      const logs = logManager.queryLogs({ server_name: 'server-a', limit: 100 });

      logs.forEach(log => {
        expect(log.server_name).toBe('server-a');
      });
    });

    it('should filter logs by success status', () => {
      const logManager = getLogManager();
      const logs = logManager.queryLogs({ success: false, limit: 100 });

      logs.forEach(log => {
        expect(log.success).toBe(0);
      });
    });

    it('should paginate results', () => {
      const logManager = getLogManager();

      const page1 = logManager.queryLogs({ limit: 5, offset: 0 });
      const page2 = logManager.queryLogs({ limit: 5, offset: 5 });

      expect(page1.length).toBeLessThanOrEqual(5);
      expect(page2.length).toBeLessThanOrEqual(5);

      // Ensure different results
      if (page1.length > 0 && page2.length > 0) {
        expect(page1[0].id).not.toBe(page2[0].id);
      }
    });
  });

  describe('getAnalyticsSummary', () => {
    it('should return analytics summary', () => {
      const logManager = getLogManager();
      const summary = logManager.getAnalyticsSummary();

      expect(summary).toHaveProperty('total_requests');
      expect(summary).toHaveProperty('successful_requests');
      expect(summary).toHaveProperty('failed_requests');
      expect(summary).toHaveProperty('avg_execution_time_ms');
      expect(summary).toHaveProperty('unique_servers');
      expect(summary).toHaveProperty('unique_tools');

      expect(typeof summary.total_requests).toBe('number');
      expect(summary.total_requests).toBeGreaterThanOrEqual(0);
    });
  });

  describe('getServerMetrics', () => {
    it('should return metrics for all servers', () => {
      const logManager = getLogManager();
      const metrics = logManager.getServerMetrics();

      expect(Array.isArray(metrics)).toBe(true);

      if (metrics.length > 0) {
        const metric = metrics[0];
        expect(metric).toHaveProperty('server_name');
        expect(metric).toHaveProperty('total_requests');
        expect(metric).toHaveProperty('successful_requests');
        expect(metric).toHaveProperty('failed_requests');
        expect(metric).toHaveProperty('error_rate');
      }
    });

    it('should return metrics for specific server', () => {
      const logManager = getLogManager();
      const metrics = logManager.getServerMetrics('test-server');

      if (metrics.length > 0) {
        expect(metrics[0].server_name).toBe('test-server');
      }
    });
  });

  describe('getToolUsage', () => {
    it('should return tool usage statistics', () => {
      const logManager = getLogManager();
      const toolUsage = logManager.getToolUsage(undefined, undefined, 10);

      expect(Array.isArray(toolUsage)).toBe(true);

      if (toolUsage.length > 0) {
        const tool = toolUsage[0];
        expect(tool).toHaveProperty('tool_name');
        expect(tool).toHaveProperty('server_name');
        expect(tool).toHaveProperty('call_count');
        expect(tool).toHaveProperty('success_count');
        expect(tool).toHaveProperty('failure_count');
      }
    });
  });

  describe('getErrorTrends', () => {
    it('should return error trends', () => {
      const logManager = getLogManager();
      const trends = logManager.getErrorTrends(7);

      expect(Array.isArray(trends)).toBe(true);

      if (trends.length > 0) {
        const trend = trends[0];
        expect(trend).toHaveProperty('date');
        expect(trend).toHaveProperty('total_requests');
        expect(trend).toHaveProperty('failed_requests');
        expect(trend).toHaveProperty('error_rate');
      }
    });
  });

  describe('cleanupOldLogs', () => {
    it('should cleanup old logs', () => {
      const logManager = getLogManager();
      const initialCount = logManager.getLogCount();

      // Cleanup logs older than 365 days (should not affect test logs)
      const deletedCount = logManager.cleanupOldLogs(365);

      expect(typeof deletedCount).toBe('number');
      expect(deletedCount).toBeGreaterThanOrEqual(0);

      const finalCount = logManager.getLogCount();
      expect(finalCount).toBeLessThanOrEqual(initialCount);
    });
  });

  describe('getLogCount', () => {
    it('should return total log count', () => {
      const logManager = getLogManager();
      const count = logManager.getLogCount();

      expect(typeof count).toBe('number');
      expect(count).toBeGreaterThanOrEqual(0);
    });

    it('should return filtered log count', () => {
      const logManager = getLogManager();
      const totalCount = logManager.getLogCount();
      const serverCount = logManager.getLogCount({ server_name: 'test-server' });

      expect(serverCount).toBeLessThanOrEqual(totalCount);
    });
  });
});
