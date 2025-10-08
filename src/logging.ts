import { getDatabase } from './db';
import { randomUUID } from 'crypto';

export interface LogEntry {
  request_id: string;
  timestamp?: string;
  server_name: string;
  method: string;
  tool_name?: string;
  execution_time_ms: number;
  success: boolean;
  error_code?: number;
  error_message?: string;
  request_size: number;
  response_size: number;
  client_ip?: string;
}

export interface LogQueryOptions {
  server_name?: string;
  method?: string;
  success?: boolean;
  start_date?: string;
  end_date?: string;
  limit?: number;
  offset?: number;
}

export interface AnalyticsSummary {
  total_requests: number;
  successful_requests: number;
  failed_requests: number;
  avg_execution_time_ms: number;
  total_data_transferred_bytes: number;
  unique_servers: number;
  unique_tools: number;
  period_start: string;
  period_end: string;
}

export interface ServerMetrics {
  server_name: string;
  total_requests: number;
  successful_requests: number;
  failed_requests: number;
  avg_execution_time_ms: number;
  total_request_size: number;
  total_response_size: number;
  error_rate: number;
}

export interface ToolUsage {
  tool_name: string;
  server_name: string;
  call_count: number;
  success_count: number;
  failure_count: number;
  avg_execution_time_ms: number;
}

export interface ErrorTrend {
  date: string;
  total_requests: number;
  failed_requests: number;
  error_rate: number;
  most_common_error?: string;
}

class LogManager {
  private batchQueue: LogEntry[] = [];
  private batchSize = 50;
  private flushInterval = 5000; // 5 seconds
  private flushTimer: NodeJS.Timeout | null = null;
  private retentionDays = 7;

  constructor() {
    this.startBatchFlush();
  }

  /**
   * Start automatic batch flushing
   */
  private startBatchFlush(): void {
    this.flushTimer = setInterval(() => {
      this.flush();
    }, this.flushInterval);
  }

  /**
   * Stop automatic batch flushing
   */
  public stop(): void {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    this.flush(); // Flush remaining logs
  }

  /**
   * Set retention period in days
   */
  public setRetentionDays(days: number): void {
    this.retentionDays = days;
  }

  /**
   * Log a request asynchronously
   */
  public async logRequest(entry: Omit<LogEntry, 'request_id' | 'timestamp'>): Promise<void> {
    const logEntry: LogEntry = {
      ...entry,
      request_id: randomUUID(),
      timestamp: new Date().toISOString(),
    };

    this.batchQueue.push(logEntry);

    // Flush if batch is full
    if (this.batchQueue.length >= this.batchSize) {
      this.flush();
    }
  }

  /**
   * Flush batched logs to database
   * Public for testing purposes
   */
  public flush(): void {
    if (this.batchQueue.length === 0) return;

    const batch = [...this.batchQueue];
    this.batchQueue = [];

    try {
      const db = getDatabase();
      const stmt = db.prepare(`
        INSERT INTO request_logs (
          request_id, timestamp, server_name, method, tool_name,
          execution_time_ms, success, error_code, error_message,
          request_size, response_size, client_ip
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      const insertMany = db.transaction((logs: LogEntry[]) => {
        for (const log of logs) {
          stmt.run(
            log.request_id,
            log.timestamp,
            log.server_name,
            log.method,
            log.tool_name || null,
            log.execution_time_ms,
            log.success ? 1 : 0,
            log.error_code || null,
            log.error_message || null,
            log.request_size,
            log.response_size,
            log.client_ip || null
          );
        }
      });

      insertMany(batch);
      console.log(`[LogManager] Flushed ${batch.length} log entries`);

      // Broadcast new logs via WebSocket
      try {
        // Dynamic import to avoid circular dependency
        const { broadcastEvent } = require('./websocket');
        for (const log of batch) {
          broadcastEvent('log:new', log);
        }
      } catch (error) {
        // Silently fail if WebSocket not available
      }
    } catch (error) {
      console.error('[LogManager] Error flushing logs:', error);
      // Re-add failed batch to queue
      this.batchQueue.unshift(...batch);
    }
  }

  /**
   * Query logs with filters
   */
  public queryLogs(options: LogQueryOptions = {}): any[] {
    const db = getDatabase();
    const conditions: string[] = [];
    const params: any[] = [];

    if (options.server_name) {
      conditions.push('server_name = ?');
      params.push(options.server_name);
    }

    if (options.method) {
      conditions.push('method = ?');
      params.push(options.method);
    }

    if (options.success !== undefined) {
      conditions.push('success = ?');
      params.push(options.success ? 1 : 0);
    }

    if (options.start_date) {
      conditions.push('timestamp >= ?');
      params.push(options.start_date);
    }

    if (options.end_date) {
      conditions.push('timestamp <= ?');
      params.push(options.end_date);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    // Validate and sanitize pagination parameters
    const limit = Math.min(Math.max(1, parseInt(String(options.limit || 100), 10) || 100), 500);
    const offset = Math.max(0, parseInt(String(options.offset || 0), 10) || 0);

    if (isNaN(limit) || isNaN(offset)) {
      throw new Error('Invalid pagination parameters');
    }

    params.push(limit, offset);

    const query = `
      SELECT * FROM request_logs
      ${whereClause}
      ORDER BY timestamp DESC
      LIMIT ? OFFSET ?
    `;

    return db.prepare(query).all(...params);
  }

  /**
   * Get analytics summary
   */
  public getAnalyticsSummary(startDate?: string, endDate?: string): AnalyticsSummary {
    const db = getDatabase();
    const params: any[] = [];
    const conditions: string[] = [];

    if (startDate) {
      conditions.push('timestamp >= ?');
      params.push(startDate);
    }

    if (endDate) {
      conditions.push('timestamp <= ?');
      params.push(endDate);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const query = `
      SELECT
        COUNT(*) as total_requests,
        SUM(CASE WHEN success = 1 THEN 1 ELSE 0 END) as successful_requests,
        SUM(CASE WHEN success = 0 THEN 1 ELSE 0 END) as failed_requests,
        AVG(execution_time_ms) as avg_execution_time_ms,
        SUM(request_size + response_size) as total_data_transferred_bytes,
        COUNT(DISTINCT server_name) as unique_servers,
        COUNT(DISTINCT tool_name) as unique_tools,
        MIN(timestamp) as period_start,
        MAX(timestamp) as period_end
      FROM request_logs
      ${whereClause}
    `;

    const result = db.prepare(query).get(...params) as any;

    return {
      total_requests: result.total_requests || 0,
      successful_requests: result.successful_requests || 0,
      failed_requests: result.failed_requests || 0,
      avg_execution_time_ms: Math.round(result.avg_execution_time_ms || 0),
      total_data_transferred_bytes: result.total_data_transferred_bytes || 0,
      unique_servers: result.unique_servers || 0,
      unique_tools: result.unique_tools || 0,
      period_start: result.period_start || new Date().toISOString(),
      period_end: result.period_end || new Date().toISOString(),
    };
  }

  /**
   * Get per-server metrics
   */
  public getServerMetrics(serverName?: string, startDate?: string, endDate?: string): ServerMetrics[] {
    const db = getDatabase();
    const params: any[] = [];
    const conditions: string[] = [];

    if (serverName) {
      conditions.push('server_name = ?');
      params.push(serverName);
    }

    if (startDate) {
      conditions.push('timestamp >= ?');
      params.push(startDate);
    }

    if (endDate) {
      conditions.push('timestamp <= ?');
      params.push(endDate);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const query = `
      SELECT
        server_name,
        COUNT(*) as total_requests,
        SUM(CASE WHEN success = 1 THEN 1 ELSE 0 END) as successful_requests,
        SUM(CASE WHEN success = 0 THEN 1 ELSE 0 END) as failed_requests,
        AVG(execution_time_ms) as avg_execution_time_ms,
        SUM(request_size) as total_request_size,
        SUM(response_size) as total_response_size,
        ROUND(CAST(SUM(CASE WHEN success = 0 THEN 1 ELSE 0 END) AS FLOAT) / COUNT(*) * 100, 2) as error_rate
      FROM request_logs
      ${whereClause}
      GROUP BY server_name
      ORDER BY total_requests DESC
    `;

    const results = db.prepare(query).all(...params) as any[];

    return results.map(r => ({
      server_name: r.server_name,
      total_requests: r.total_requests,
      successful_requests: r.successful_requests,
      failed_requests: r.failed_requests,
      avg_execution_time_ms: Math.round(r.avg_execution_time_ms),
      total_request_size: r.total_request_size,
      total_response_size: r.total_response_size,
      error_rate: r.error_rate,
    }));
  }

  /**
   * Get tool usage statistics
   */
  public getToolUsage(startDate?: string, endDate?: string, limit = 20): ToolUsage[] {
    const db = getDatabase();
    const params: any[] = [];
    const conditions: string[] = ['tool_name IS NOT NULL'];

    if (startDate) {
      conditions.push('timestamp >= ?');
      params.push(startDate);
    }

    if (endDate) {
      conditions.push('timestamp <= ?');
      params.push(endDate);
    }

    params.push(limit);

    const whereClause = `WHERE ${conditions.join(' AND ')}`;

    const query = `
      SELECT
        tool_name,
        server_name,
        COUNT(*) as call_count,
        SUM(CASE WHEN success = 1 THEN 1 ELSE 0 END) as success_count,
        SUM(CASE WHEN success = 0 THEN 1 ELSE 0 END) as failure_count,
        AVG(execution_time_ms) as avg_execution_time_ms
      FROM request_logs
      ${whereClause}
      GROUP BY tool_name, server_name
      ORDER BY call_count DESC
      LIMIT ?
    `;

    const results = db.prepare(query).all(...params) as any[];

    return results.map(r => ({
      tool_name: r.tool_name,
      server_name: r.server_name,
      call_count: r.call_count,
      success_count: r.success_count,
      failure_count: r.failure_count,
      avg_execution_time_ms: Math.round(r.avg_execution_time_ms),
    }));
  }

  /**
   * Get error trends over time
   */
  public getErrorTrends(days = 7): ErrorTrend[] {
    const db = getDatabase();

    const query = `
      WITH daily_stats AS (
        SELECT
          DATE(timestamp) as date,
          COUNT(*) as total_requests,
          SUM(CASE WHEN success = 0 THEN 1 ELSE 0 END) as failed_requests
        FROM request_logs
        WHERE timestamp >= datetime('now', '-' || ? || ' days')
        GROUP BY DATE(timestamp)
      ),
      daily_errors AS (
        SELECT
          DATE(timestamp) as date,
          error_message,
          COUNT(*) as error_count,
          ROW_NUMBER() OVER (PARTITION BY DATE(timestamp) ORDER BY COUNT(*) DESC) as rn
        FROM request_logs
        WHERE success = 0 AND timestamp >= datetime('now', '-' || ? || ' days')
        GROUP BY DATE(timestamp), error_message
      )
      SELECT
        ds.date,
        ds.total_requests,
        ds.failed_requests,
        ROUND(CAST(ds.failed_requests AS FLOAT) / ds.total_requests * 100, 2) as error_rate,
        de.error_message as most_common_error
      FROM daily_stats ds
      LEFT JOIN daily_errors de ON ds.date = de.date AND de.rn = 1
      ORDER BY ds.date DESC
    `;

    const results = db.prepare(query).all(days, days) as any[];

    return results.map(r => ({
      date: r.date,
      total_requests: r.total_requests,
      failed_requests: r.failed_requests,
      error_rate: r.error_rate,
      most_common_error: r.most_common_error || undefined,
    }));
  }

  /**
   * Manually cleanup old logs
   */
  public cleanupOldLogs(retentionDays?: number): number {
    const days = retentionDays || this.retentionDays;
    const db = getDatabase();

    const result = db.prepare(`
      DELETE FROM request_logs
      WHERE timestamp < datetime('now', '-' || ? || ' days')
    `).run(days);

    console.log(`[LogManager] Cleaned up ${result.changes} old log entries`);
    return result.changes;
  }

  /**
   * Get total log count
   */
  public getLogCount(options: LogQueryOptions = {}): number {
    const db = getDatabase();
    const conditions: string[] = [];
    const params: any[] = [];

    if (options.server_name) {
      conditions.push('server_name = ?');
      params.push(options.server_name);
    }

    if (options.method) {
      conditions.push('method = ?');
      params.push(options.method);
    }

    if (options.success !== undefined) {
      conditions.push('success = ?');
      params.push(options.success ? 1 : 0);
    }

    if (options.start_date) {
      conditions.push('timestamp >= ?');
      params.push(options.start_date);
    }

    if (options.end_date) {
      conditions.push('timestamp <= ?');
      params.push(options.end_date);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const query = `SELECT COUNT(*) as count FROM request_logs ${whereClause}`;
    const result = db.prepare(query).get(...params) as any;

    return result.count || 0;
  }
}

// Singleton instance
let logManagerInstance: LogManager | null = null;

export function getLogManager(): LogManager {
  if (!logManagerInstance) {
    logManagerInstance = new LogManager();
  }
  return logManagerInstance;
}

export function shutdownLogManager(): void {
  if (logManagerInstance) {
    logManagerInstance.stop();
    logManagerInstance = null;
    console.log('[LogManager] Shutdown complete');
  }
}
