import { Router, Request, Response } from 'express';
import { requireAuth } from '../middleware/auth';
import { getPluginManager } from '../plugins/PluginManager';

const router = Router();

// Apply authentication middleware to all routes
router.use(requireAuth);

/**
 * GET /api/plugins
 * List all loaded plugins
 */
router.get('/', (_req: Request, res: Response): void => {
  const pluginManager = getPluginManager();

  if (!pluginManager) {
    res.status(503).json({
      error: 'Plugin system not initialized',
    });
    return;
  }

  const plugins = pluginManager.getPluginsInfo();

  res.json({
    plugins,
    total: plugins.length,
    enabled: plugins.filter(p => p.enabled && !p.error).length,
    failed: plugins.filter(p => p.error).length,
  });
});

/**
 * POST /api/plugins/:name/reload
 * Reload a specific plugin (hot reload)
 */
router.post('/:name/reload', async (req: Request, res: Response): Promise<void> => {
  const pluginManager = getPluginManager();

  if (!pluginManager) {
    res.status(503).json({
      error: 'Plugin system not initialized',
    });
    return;
  }

  const { name } = req.params;

  try {
    // This requires the server app instance, which we'll need to pass
    // For now, return a message that hot reload is not fully implemented
    res.status(501).json({
      error: 'Hot reload not yet implemented',
      message: 'Please restart the server to reload plugins',
    });
  } catch (error: any) {
    console.error(`[Plugins API] Error reloading plugin ${name}:`, error);
    res.status(500).json({
      error: 'Failed to reload plugin',
      message: error.message,
    });
  }
});

export default router;
