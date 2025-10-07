import { Router, Request, Response } from 'express';
import { requireAdminToken } from '../middleware/auth';
import { getLogManager, LogQueryOptions } from '../logging';
import { EventEmitter } from 'events';

const router = Router();

// Apply admin authentication to all log routes
router.use(requireAdminToken);

// Event emitter for real-time log streaming
const logEmitter = new EventEmitter();
logEmitter.setMaxListeners(100); // Allow up to 100 concurrent streams

/**
 * GET /api/logs
 * Get paginated logs with filtering
 *
 * Query params:
 * - server_name: Filter by server (optional)
 * - method: Filter by method (optional)
 * - success: Filter by success status (true/false) (optional)
 * - start_date: ISO 8601 date string (optional)
 * - end_date: ISO 8601 date string (optional)
 * - page: Page number (default: 1)
 * - limit: Items per page (default: 50, max: 500)
 */
router.get('/', (req: Request, res: Response): void => {
  try {
    const serverName = req.query.server_name as string | undefined;
    const method = req.query.method as string | undefined;
    const successParam = req.query.success as string | undefined;
    const startDate = req.query.start_date as string | undefined;
    const endDate = req.query.end_date as string | undefined;
    const pageParam = req.query.page as string | undefined;
    const limitParam = req.query.limit as string | undefined;

    // Parse pagination
    const page = pageParam ? Math.max(1, parseInt(pageParam, 10)) : 1;
    let limit = limitParam ? parseInt(limitParam, 10) : 50;
    if (isNaN(limit) || limit < 1) limit = 50;
    if (limit > 500) limit = 500;

    const offset = (page - 1) * limit;

    // Parse success filter
    let success: boolean | undefined;
    if (successParam === 'true') success = true;
    else if (successParam === 'false') success = false;

    // Build query options
    const queryOptions: LogQueryOptions = {
      server_name: serverName,
      method,
      success,
      start_date: startDate,
      end_date: endDate,
      limit,
      offset,
    };

    const logManager = getLogManager();
    const logs = logManager.queryLogs(queryOptions);
    const totalCount = logManager.getLogCount(queryOptions);
    const totalPages = Math.ceil(totalCount / limit);

    res.json({
      success: true,
      data: logs,
      pagination: {
        page,
        limit,
        total_count: totalCount,
        total_pages: totalPages,
        has_next: page < totalPages,
        has_prev: page > 1,
      },
      filters: {
        server_name: serverName || null,
        method: method || null,
        success: success !== undefined ? success : null,
        start_date: startDate || null,
        end_date: endDate || null,
      },
    });
  } catch (error: any) {
    console.error('[Logs] Error querying logs:', error);
    const isDevelopment = process.env.NODE_ENV === 'development';
    res.status(500).json({
      success: false,
      error: 'Failed to retrieve logs',
      ...(isDevelopment && { message: error.message }),
    });
  }
});

/**
 * GET /api/logs/stream
 * Real-time log streaming using Server-Sent Events (SSE)
 *
 * Query params:
 * - server_name: Filter by server (optional)
 * - method: Filter by method (optional)
 * - success: Filter by success status (true/false) (optional)
 */
router.get('/stream', (req: Request, res: Response): void => {
  const serverName = req.query.server_name as string | undefined;
  const method = req.query.method as string | undefined;
  const successParam = req.query.success as string | undefined;

  let successFilter: boolean | undefined;
  if (successParam === 'true') successFilter = true;
  else if (successParam === 'false') successFilter = false;

  // Set up SSE headers
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no'); // Disable nginx buffering

  // Send initial connection event
  res.write('event: connected\n');
  res.write(`data: ${JSON.stringify({ message: 'Connected to log stream' })}\n\n`);

  // Send recent logs first
  try {
    const logManager = getLogManager();
    const recentLogs = logManager.queryLogs({
      server_name: serverName,
      method,
      success: successFilter,
      limit: 10,
      offset: 0,
    });

    if (recentLogs.length > 0) {
      res.write('event: initial\n');
      res.write(`data: ${JSON.stringify({ logs: recentLogs })}\n\n`);
    }
  } catch (error) {
    console.error('[Logs] Error sending initial logs:', error);
  }

  // Create log event listener
  const logListener = (log: any) => {
    try {
      // Apply filters
      if (serverName && log.server_name !== serverName) return;
      if (method && log.method !== method) return;
      if (successFilter !== undefined && log.success !== successFilter) return;

      // Send log event
      res.write('event: log\n');
      res.write(`data: ${JSON.stringify(log)}\n\n`);
    } catch (error) {
      console.error('[Logs] Error sending log event:', error);
    }
  };

  // Register listener
  logEmitter.on('log', logListener);

  // Send heartbeat every 30 seconds to keep connection alive
  const heartbeatInterval = setInterval(() => {
    try {
      res.write('event: heartbeat\n');
      res.write(`data: ${JSON.stringify({ timestamp: new Date().toISOString() })}\n\n`);
    } catch (error) {
      clearInterval(heartbeatInterval);
    }
  }, 30000);

  // Clean up on connection close
  req.on('close', () => {
    clearInterval(heartbeatInterval);
    logEmitter.removeListener('log', logListener);
    console.log('[Logs] Client disconnected from stream');
  });

  // Handle client disconnect
  req.on('end', () => {
    clearInterval(heartbeatInterval);
    logEmitter.removeListener('log', logListener);
  });
});

/**
 * GET /api/logs/:id
 * Get a specific log entry by ID
 */
router.get('/:id', (req: Request, res: Response): void => {
  try {
    const logId = parseInt(req.params.id, 10);

    if (isNaN(logId)) {
      res.status(400).json({
        success: false,
        error: 'Invalid log ID',
      });
      return;
    }

    const logManager = getLogManager();
    const logs = logManager.queryLogs({ limit: 1, offset: 0 });

    // Query by ID (simplified - in production might want a dedicated method)
    const log = logs.find((l: any) => l.id === logId);

    if (!log) {
      res.status(404).json({
        success: false,
        error: `Log entry with ID ${logId} not found`,
      });
      return;
    }

    res.json({
      success: true,
      data: log,
    });
  } catch (error: any) {
    console.error('[Logs] Error getting log by ID:', error);
    const isDevelopment = process.env.NODE_ENV === 'development';
    res.status(500).json({
      success: false,
      error: 'Failed to retrieve log entry',
      ...(isDevelopment && { message: error.message }),
    });
  }
});

/**
 * GET /api/logs/export/csv
 * Export logs as CSV
 *
 * Query params: Same as GET /api/logs
 */
router.get('/export/csv', (req: Request, res: Response): void => {
  try {
    const serverName = req.query.server_name as string | undefined;
    const method = req.query.method as string | undefined;
    const successParam = req.query.success as string | undefined;
    const startDate = req.query.start_date as string | undefined;
    const endDate = req.query.end_date as string | undefined;
    const limitParam = req.query.limit as string | undefined;

    let limit = limitParam ? parseInt(limitParam, 10) : 1000;
    if (isNaN(limit) || limit < 1) limit = 1000;
    if (limit > 10000) limit = 10000; // Max 10k for export

    let success: boolean | undefined;
    if (successParam === 'true') success = true;
    else if (successParam === 'false') success = false;

    const queryOptions: LogQueryOptions = {
      server_name: serverName,
      method,
      success,
      start_date: startDate,
      end_date: endDate,
      limit,
      offset: 0,
    };

    const logManager = getLogManager();
    const logs = logManager.queryLogs(queryOptions);

    // Build CSV
    const headers = [
      'ID',
      'Request ID',
      'Timestamp',
      'Server Name',
      'Method',
      'Tool Name',
      'Execution Time (ms)',
      'Success',
      'Error Code',
      'Error Message',
      'Request Size',
      'Response Size',
      'Client IP',
    ];

    const csvRows = [headers.join(',')];

    for (const log of logs) {
      const row = [
        log.id,
        `"${log.request_id}"`,
        `"${log.timestamp}"`,
        `"${log.server_name}"`,
        `"${log.method}"`,
        log.tool_name ? `"${log.tool_name}"` : '',
        log.execution_time_ms,
        log.success ? 'true' : 'false',
        log.error_code || '',
        log.error_message ? `"${log.error_message.replace(/"/g, '""')}"` : '',
        log.request_size,
        log.response_size,
        log.client_ip ? `"${log.client_ip}"` : '',
      ];
      csvRows.push(row.join(','));
    }

    const csv = csvRows.join('\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="onering-logs-${Date.now()}.csv"`);
    res.send(csv);
  } catch (error: any) {
    console.error('[Logs] Error exporting CSV:', error);
    const isDevelopment = process.env.NODE_ENV === 'development';
    res.status(500).json({
      success: false,
      error: 'Failed to export logs',
      ...(isDevelopment && { message: error.message }),
    });
  }
});

/**
 * Helper function to emit new logs to SSE streams
 * This should be called whenever a new log is created
 */
export function emitNewLog(log: any): void {
  logEmitter.emit('log', log);
}

export default router;
