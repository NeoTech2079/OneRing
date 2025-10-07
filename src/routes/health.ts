import { Router, Request, Response } from 'express';
import { getHealthCheckManager } from '../healthCheck';
import { requireAdminToken } from '../middleware/auth';

const router = Router();

// Require admin authentication for all health endpoints
router.use(requireAdminToken);

/**
 * GET /api/health/summary
 * Get overall system health summary
 */
router.get('/summary', (_req: Request, res: Response): void => {
  try {
    const healthCheck = getHealthCheckManager();
    const summary = healthCheck.getHealthSummary();

    res.json({
      success: true,
      summary,
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    console.error('[Health API] Error getting summary:', error);
    const isDevelopment = process.env.NODE_ENV === 'development';
    res.status(500).json({
      success: false,
      error: 'Failed to retrieve health summary',
      ...(isDevelopment && { debug: error.message }),
    });
  }
});

/**
 * GET /api/health/servers
 * Get health status for all servers
 */
router.get('/servers', (_req: Request, res: Response): void => {
  try {
    const healthCheck = getHealthCheckManager();
    const allStatuses = healthCheck.getAllHealthStatuses();

    // Convert Map to object for JSON serialization
    const statuses: Record<string, any> = {};
    for (const [name, status] of allStatuses) {
      statuses[name] = {
        ...status,
        lastCheck: status.lastCheck.toISOString(),
      };
    }

    res.json({
      success: true,
      count: allStatuses.size,
      statuses,
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    console.error('[Health API] Error getting all statuses:', error);
    const isDevelopment = process.env.NODE_ENV === 'development';
    res.status(500).json({
      success: false,
      error: 'Failed to retrieve server health statuses',
      ...(isDevelopment && { debug: error.message }),
    });
  }
});

/**
 * GET /api/health/servers/:name
 * Get health status for a specific server
 */
router.get('/servers/:name', (req: Request, res: Response): void => {
  try {
    const { name } = req.params;

    // Validate server name format
    if (!name || !/^[a-zA-Z0-9_-]+$/.test(name)) {
      res.status(400).json({
        success: false,
        error: 'Invalid server name format',
      });
      return;
    }

    const healthCheck = getHealthCheckManager();
    const status = healthCheck.getHealthStatus(name);

    if (!status) {
      res.status(404).json({
        success: false,
        error: `No health status found for server "${name}"`,
      });
      return;
    }

    res.json({
      success: true,
      status: {
        ...status,
        lastCheck: status.lastCheck.toISOString(),
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    console.error(`[Health API] Error getting status for "${req.params.name}":`, error);
    const isDevelopment = process.env.NODE_ENV === 'development';
    res.status(500).json({
      success: false,
      error: 'Failed to retrieve server health status',
      ...(isDevelopment && { debug: error.message }),
    });
  }
});

/**
 * POST /api/health/check
 * Trigger immediate health check for all servers
 */
router.post('/check', async (_req: Request, res: Response): Promise<void> => {
  try {
    const healthCheck = getHealthCheckManager();
    await healthCheck.checkAllServers();

    res.json({
      success: true,
      message: 'Health check triggered for all enabled servers',
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    console.error('[Health API] Error triggering health check:', error);
    const isDevelopment = process.env.NODE_ENV === 'development';
    res.status(500).json({
      success: false,
      error: 'Failed to trigger health check',
      ...(isDevelopment && { debug: error.message }),
    });
  }
});

/**
 * POST /api/health/check/:name
 * Trigger immediate health check for a specific server
 */
router.post('/check/:name', async (req: Request, res: Response): Promise<void> => {
  try {
    const { name } = req.params;

    // Validate server name format
    if (!name || !/^[a-zA-Z0-9_-]+$/.test(name)) {
      res.status(400).json({
        success: false,
        error: 'Invalid server name format',
      });
      return;
    }

    const healthCheck = getHealthCheckManager();
    const status = await healthCheck.checkServer(name);

    res.json({
      success: true,
      message: `Health check completed for server "${name}"`,
      status: {
        ...status,
        lastCheck: status.lastCheck.toISOString(),
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    console.error(`[Health API] Error checking server "${req.params.name}":`, error);
    const isDevelopment = process.env.NODE_ENV === 'development';
    res.status(error.message.includes('not found') ? 404 : 500).json({
      success: false,
      error: `Failed to check server "${req.params.name}"`,
      ...(isDevelopment && { debug: error.message }),
    });
  }
});

/**
 * DELETE /api/health/servers/:name
 * Clear health status for a specific server
 */
router.delete('/servers/:name', (req: Request, res: Response): void => {
  try {
    const { name } = req.params;

    // Validate server name format
    if (!name || !/^[a-zA-Z0-9_-]+$/.test(name)) {
      res.status(400).json({
        success: false,
        error: 'Invalid server name format',
      });
      return;
    }

    const healthCheck = getHealthCheckManager();
    healthCheck.clearServerStatus(name);

    res.json({
      success: true,
      message: `Health status cleared for server "${name}"`,
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    console.error(`[Health API] Error clearing status for "${req.params.name}":`, error);
    const isDevelopment = process.env.NODE_ENV === 'development';
    res.status(500).json({
      success: false,
      error: 'Failed to clear server health status',
      ...(isDevelopment && { debug: error.message }),
    });
  }
});

export default router;
