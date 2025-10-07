import { Router, Request, Response } from 'express';
import { requireAdminToken } from '../middleware/auth';
import { getLogManager } from '../logging';

const router = Router();

// Apply admin authentication to all analytics routes
router.use(requireAdminToken);

/**
 * GET /api/analytics/summary
 * Get overall analytics summary
 *
 * Query params:
 * - start_date: ISO 8601 date string (optional)
 * - end_date: ISO 8601 date string (optional)
 */
router.get('/summary', (req: Request, res: Response): void => {
  try {
    const startDate = req.query.start_date as string | undefined;
    const endDate = req.query.end_date as string | undefined;

    const logManager = getLogManager();
    const summary = logManager.getAnalyticsSummary(startDate, endDate);

    res.json({
      success: true,
      data: summary,
      filters: {
        start_date: startDate || null,
        end_date: endDate || null,
      },
    });
  } catch (error: any) {
    console.error('[Analytics] Error getting summary:', error);
    const isDevelopment = process.env.NODE_ENV === 'development';
    res.status(500).json({
      success: false,
      error: 'Failed to retrieve analytics summary',
      ...(isDevelopment && { message: error.message }),
    });
  }
});

/**
 * GET /api/analytics/servers
 * Get metrics for all servers or a specific server
 *
 * Query params:
 * - start_date: ISO 8601 date string (optional)
 * - end_date: ISO 8601 date string (optional)
 */
router.get('/servers', (req: Request, res: Response): void => {
  try {
    const startDate = req.query.start_date as string | undefined;
    const endDate = req.query.end_date as string | undefined;

    const logManager = getLogManager();
    const metrics = logManager.getServerMetrics(undefined, startDate, endDate);

    res.json({
      success: true,
      data: metrics,
      count: metrics.length,
      filters: {
        start_date: startDate || null,
        end_date: endDate || null,
      },
    });
  } catch (error: any) {
    console.error('[Analytics] Error getting server metrics:', error);
    const isDevelopment = process.env.NODE_ENV === 'development';
    res.status(500).json({
      success: false,
      error: 'Failed to retrieve server metrics',
      ...(isDevelopment && { message: error.message }),
    });
  }
});

/**
 * GET /api/analytics/servers/:name
 * Get metrics for a specific server
 *
 * Query params:
 * - start_date: ISO 8601 date string (optional)
 * - end_date: ISO 8601 date string (optional)
 */
router.get('/servers/:name', (req: Request, res: Response): void => {
  try {
    const serverName = req.params.name;
    const startDate = req.query.start_date as string | undefined;
    const endDate = req.query.end_date as string | undefined;

    const logManager = getLogManager();
    const metrics = logManager.getServerMetrics(serverName, startDate, endDate);

    if (metrics.length === 0) {
      res.status(404).json({
        success: false,
        error: `No metrics found for server: ${serverName}`,
      });
      return;
    }

    res.json({
      success: true,
      data: metrics[0],
      filters: {
        start_date: startDate || null,
        end_date: endDate || null,
      },
    });
  } catch (error: any) {
    console.error('[Analytics] Error getting server metrics:', error);
    const isDevelopment = process.env.NODE_ENV === 'development';
    res.status(500).json({
      success: false,
      error: 'Failed to retrieve server metrics',
      ...(isDevelopment && { message: error.message }),
    });
  }
});

/**
 * GET /api/analytics/tools
 * Get most used tools
 *
 * Query params:
 * - start_date: ISO 8601 date string (optional)
 * - end_date: ISO 8601 date string (optional)
 * - limit: Number of tools to return (default: 20, max: 100)
 */
router.get('/tools', (req: Request, res: Response): void => {
  try {
    const startDate = req.query.start_date as string | undefined;
    const endDate = req.query.end_date as string | undefined;
    const limitParam = req.query.limit as string | undefined;

    let limit = 20;
    if (limitParam) {
      const parsed = parseInt(limitParam, 10);
      if (!isNaN(parsed) && parsed > 0 && parsed <= 100) {
        limit = parsed;
      }
    }

    const logManager = getLogManager();
    const toolUsage = logManager.getToolUsage(startDate, endDate, limit);

    res.json({
      success: true,
      data: toolUsage,
      count: toolUsage.length,
      filters: {
        start_date: startDate || null,
        end_date: endDate || null,
        limit,
      },
    });
  } catch (error: any) {
    console.error('[Analytics] Error getting tool usage:', error);
    const isDevelopment = process.env.NODE_ENV === 'development';
    res.status(500).json({
      success: false,
      error: 'Failed to retrieve tool usage statistics',
      ...(isDevelopment && { message: error.message }),
    });
  }
});

/**
 * GET /api/analytics/errors
 * Get error rate trends
 *
 * Query params:
 * - days: Number of days to look back (default: 7, max: 90)
 */
router.get('/errors', (req: Request, res: Response): void => {
  try {
    const daysParam = req.query.days as string | undefined;

    let days = 7;
    if (daysParam) {
      const parsed = parseInt(daysParam, 10);
      if (!isNaN(parsed) && parsed > 0 && parsed <= 90) {
        days = parsed;
      }
    }

    const logManager = getLogManager();
    const errorTrends = logManager.getErrorTrends(days);

    res.json({
      success: true,
      data: errorTrends,
      count: errorTrends.length,
      filters: {
        days,
      },
    });
  } catch (error: any) {
    console.error('[Analytics] Error getting error trends:', error);
    const isDevelopment = process.env.NODE_ENV === 'development';
    res.status(500).json({
      success: false,
      error: 'Failed to retrieve error trends',
      ...(isDevelopment && { message: error.message }),
    });
  }
});

/**
 * GET /api/analytics/performance
 * Get performance metrics (execution time percentiles)
 *
 * Query params:
 * - server_name: Filter by server (optional)
 * - start_date: ISO 8601 date string (optional)
 * - end_date: ISO 8601 date string (optional)
 */
router.get('/performance', (req: Request, res: Response): void => {
  try {
    const serverName = req.query.server_name as string | undefined;
    const startDate = req.query.start_date as string | undefined;
    const endDate = req.query.end_date as string | undefined;

    const logManager = getLogManager();
    const metrics = logManager.getServerMetrics(serverName, startDate, endDate);

    // Calculate aggregate performance metrics
    const totalRequests = metrics.reduce((sum, m) => sum + m.total_requests, 0);
    const avgExecutionTime = metrics.length > 0
      ? Math.round(metrics.reduce((sum, m) => sum + m.avg_execution_time_ms * m.total_requests, 0) / totalRequests)
      : 0;

    res.json({
      success: true,
      data: {
        total_requests: totalRequests,
        avg_execution_time_ms: avgExecutionTime,
        servers: metrics.map(m => ({
          server_name: m.server_name,
          avg_execution_time_ms: m.avg_execution_time_ms,
          request_count: m.total_requests,
        })),
      },
      filters: {
        server_name: serverName || null,
        start_date: startDate || null,
        end_date: endDate || null,
      },
    });
  } catch (error: any) {
    console.error('[Analytics] Error getting performance metrics:', error);
    const isDevelopment = process.env.NODE_ENV === 'development';
    res.status(500).json({
      success: false,
      error: 'Failed to retrieve performance metrics',
      ...(isDevelopment && { message: error.message }),
    });
  }
});

/**
 * DELETE /api/analytics/cleanup
 * Manually trigger cleanup of old logs
 *
 * Query params:
 * - retention_days: Number of days to keep (optional, uses default if not specified)
 */
router.delete('/cleanup', (req: Request, res: Response): void => {
  try {
    const retentionDaysParam = req.query.retention_days as string | undefined;

    let retentionDays: number | undefined;
    if (retentionDaysParam) {
      const parsed = parseInt(retentionDaysParam, 10);
      if (!isNaN(parsed) && parsed > 0) {
        retentionDays = parsed;
      }
    }

    const logManager = getLogManager();
    const deletedCount = logManager.cleanupOldLogs(retentionDays);

    res.json({
      success: true,
      message: 'Log cleanup completed',
      deleted_count: deletedCount,
      retention_days: retentionDays || 7,
    });
  } catch (error: any) {
    console.error('[Analytics] Error during cleanup:', error);
    const isDevelopment = process.env.NODE_ENV === 'development';
    res.status(500).json({
      success: false,
      error: 'Failed to cleanup logs',
      ...(isDevelopment && { message: error.message }),
    });
  }
});

export default router;
