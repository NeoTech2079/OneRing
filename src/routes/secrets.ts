import { Router, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { requireAdminToken } from '../middleware/auth';
import * as secrets from '../secrets';

const router = Router();

// Dedicated rate limiter for secret access (10 requests/minute)
const secretAccessLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute
  max: 10, // Max 10 secret accesses per minute
  message: 'Too many secret access attempts, please try again later.',
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    // Rate limit per admin token + IP combination
    // Fallback to 'unknown' if IP is not available (e.g., behind proxy without proper forwarding)
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const token = req.headers['x-admin-token'] || 'anonymous';
    return `secret-access:${ip}:${token}`;
  },
});

// All routes require admin authentication
router.use(requireAdminToken);

/**
 * POST /api/secrets - Create a new secret
 */
router.post('/', (req: Request, res: Response): void => {
  try {
    const { name, value, description } = req.body;

    if (!name) {
      res.status(400).json({ error: 'Secret name is required' });
      return;
    }

    if (!value) {
      res.status(400).json({ error: 'Secret value is required' });
      return;
    }

    const secret = secrets.createSecret({ name, value, description });

    res.status(201).json({
      success: true,
      message: 'Secret created successfully',
      secret: {
        id: secret.id,
        name: secret.name,
        description: secret.description,
        created_at: secret.created_at,
        updated_at: secret.updated_at,
      },
    });
  } catch (error: any) {
    // Handle specific validation errors with appropriate status codes
    if (error.message.includes('already exists')) {
      res.status(409).json({ error: error.message });
      return;
    }

    if (error.message.includes('alphanumeric') ||
        error.message.includes('exceed') ||
        error.message.includes('conflicts with reserved') ||
        error.message.includes('is required')) {
      res.status(400).json({ error: error.message });
      return;
    }

    if (error.message.includes('MASTER_PASSWORD')) {
      res.status(500).json({ error: 'Server misconfiguration: Master password not set' });
      return;
    }

    console.error('[API] Error creating secret:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * GET /api/secrets - List all secrets (without values)
 */
router.get('/', (_req: Request, res: Response): void => {
  try {
    const secretsList = secrets.listSecrets();

    res.json({
      success: true,
      count: secretsList.length,
      secrets: secretsList,
    });
  } catch (error: any) {
    if (error.message.includes('MASTER_PASSWORD')) {
      res.status(500).json({ error: 'Server misconfiguration: Master password not set' });
      return;
    }

    console.error('[API] Error listing secrets:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * GET /api/secrets/:name - Get a specific secret (with decrypted value)
 */
router.get('/:name', secretAccessLimiter, (req: Request, res: Response): void => {
  try {
    const { name } = req.params;
    const secret = secrets.getSecret(name);

    if (!secret) {
      res.status(404).json({ error: `Secret "${name}" not found` });
      return;
    }

    res.json({
      success: true,
      secret: {
        id: secret.id,
        name: secret.name,
        value: secret.value,
        description: secret.description,
        created_at: secret.created_at,
        updated_at: secret.updated_at,
        rotated_at: secret.rotated_at,
      },
    });
  } catch (error: any) {
    if (error.message.includes('MASTER_PASSWORD')) {
      res.status(500).json({ error: 'Server misconfiguration: Master password not set' });
      return;
    }

    console.error('[API] Error getting secret:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * PUT /api/secrets/:name - Update/rotate a secret
 */
router.put('/:name', (req: Request, res: Response): void => {
  try {
    const { name } = req.params;
    const { value, description } = req.body;

    if (!value) {
      res.status(400).json({ error: 'Secret value is required' });
      return;
    }

    const secret = secrets.updateSecret(name, value, description);

    res.json({
      success: true,
      message: 'Secret rotated successfully',
      secret: {
        id: secret.id,
        name: secret.name,
        description: secret.description,
        created_at: secret.created_at,
        updated_at: secret.updated_at,
        rotated_at: secret.rotated_at,
      },
    });
  } catch (error: any) {
    if (error.message.includes('not found')) {
      res.status(404).json({ error: error.message });
      return;
    }

    if (error.message.includes('MASTER_PASSWORD')) {
      res.status(500).json({ error: 'Server misconfiguration: Master password not set' });
      return;
    }

    console.error('[API] Error updating secret:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * DELETE /api/secrets/:name - Delete a secret
 */
router.delete('/:name', (req: Request, res: Response): void => {
  try {
    const { name } = req.params;
    const deleted = secrets.deleteSecret(name);

    if (!deleted) {
      res.status(404).json({ error: `Secret "${name}" not found` });
      return;
    }

    res.json({
      success: true,
      message: `Secret "${name}" deleted successfully`,
    });
  } catch (error: any) {
    if (error.message.includes('MASTER_PASSWORD')) {
      res.status(500).json({ error: 'Server misconfiguration: Master password not set' });
      return;
    }

    console.error('[API] Error deleting secret:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * GET /api/secrets/audit/log - Get audit log
 */
router.get('/audit/log', (req: Request, res: Response): void => {
  try {
    const limit = parseInt(req.query.limit as string) || 100;

    if (limit < 1 || limit > 1000) {
      res.status(400).json({ error: 'Limit must be between 1 and 1000' });
      return;
    }

    const auditLog = secrets.getAuditLog(limit);

    res.json({
      success: true,
      count: auditLog.length,
      logs: auditLog,
    });
  } catch (error: any) {
    console.error('[API] Error getting audit log:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
