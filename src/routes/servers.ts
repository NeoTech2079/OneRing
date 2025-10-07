import { Router, Request, Response } from 'express';
import { requireAdminToken } from '../middleware/auth';
import * as registry from '../registry';

const router = Router();

// All routes require admin authentication
router.use(requireAdminToken);

// POST /api/servers - Add or update a server
router.post('/', (req: Request, res: Response): void => {
  try {
    const { name, type, url, command, args, env, enabled } = req.body;

    if (!name) {
      res.status(400).json({ error: 'Server name is required' });
      return;
    }

    // Check if server exists
    const existing = registry.getServer(name);

    if (existing) {
      // Update existing server
      const updates: registry.UpdateServerInput = {};
      if (type !== undefined) updates.type = type;
      if (url !== undefined) updates.url = url;
      if (command !== undefined) updates.command = command;
      if (args !== undefined) updates.args = args;
      if (env !== undefined) updates.env = env;
      if (enabled !== undefined) updates.enabled = enabled;

      const updated = registry.updateServer(name, updates);
      res.json({
        success: true,
        message: 'Server updated successfully',
        server: updated
      });
    } else {
      // Create new server
      const server = registry.addServer({
        name,
        type,
        url,
        command,
        args,
        env,
        enabled
      });

      res.status(201).json({
        success: true,
        message: 'Server created successfully',
        server
      });
    }
  } catch (error: any) {
    if (error.name === 'ValidationError') {
      res.status(400).json({ error: error.message });
      return;
    }
    console.error('[API] Error creating/updating server:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/servers - List all servers
router.get('/', (req: Request, res: Response): void => {
  try {
    const enabledOnly = req.query.enabled === 'true';
    const servers = registry.listServers(enabledOnly);

    res.json({
      success: true,
      count: servers.length,
      servers
    });
  } catch (error) {
    console.error('[API] Error listing servers:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/servers/:name - Get a specific server
router.get('/:name', (req: Request, res: Response): void => {
  try {
    const { name } = req.params;
    const server = registry.getServer(name);

    if (!server) {
      res.status(404).json({ error: `Server "${name}" not found` });
      return;
    }

    res.json({
      success: true,
      server
    });
  } catch (error) {
    console.error('[API] Error getting server:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /api/servers/:name - Remove a server
router.delete('/:name', (req: Request, res: Response): void => {
  try {
    const { name } = req.params;
    const deleted = registry.deleteServer(name);

    if (!deleted) {
      res.status(404).json({ error: `Server "${name}" not found` });
      return;
    }

    res.json({
      success: true,
      message: `Server "${name}" deleted successfully`
    });
  } catch (error) {
    console.error('[API] Error deleting server:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PATCH /api/servers/:name/enable - Enable a server
router.patch('/:name/enable', (req: Request, res: Response): void => {
  try {
    const { name } = req.params;
    const server = registry.enableServer(name);

    res.json({
      success: true,
      message: `Server "${name}" enabled successfully`,
      server
    });
  } catch (error: any) {
    if (error.name === 'ValidationError') {
      res.status(404).json({ error: error.message });
      return;
    }
    console.error('[API] Error enabling server:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PATCH /api/servers/:name/disable - Disable a server
router.patch('/:name/disable', (req: Request, res: Response): void => {
  try {
    const { name } = req.params;
    const server = registry.disableServer(name);

    res.json({
      success: true,
      message: `Server "${name}" disabled successfully`,
      server
    });
  } catch (error: any) {
    if (error.name === 'ValidationError') {
      res.status(404).json({ error: error.message });
      return;
    }
    console.error('[API] Error disabling server:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
