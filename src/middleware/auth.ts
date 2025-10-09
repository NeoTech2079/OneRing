import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';

// Export alias for backwards compatibility
export const requireAuth = requireAdminToken;

export function requireAdminToken(req: Request, res: Response, next: NextFunction): void {
  const adminToken = process.env.ADMIN_TOKEN;

  if (!adminToken) {
    res.status(500).json({
      error: 'Server misconfiguration: ADMIN_TOKEN not set'
    });
    return;
  }

  const providedToken = req.headers['x-admin-token'];

  if (!providedToken || typeof providedToken !== 'string') {
    res.status(401).json({
      error: 'Unauthorized: X-Admin-Token header required'
    });
    return;
  }

  // Use constant-time comparison to prevent timing attacks
  const providedBuffer = Buffer.from(providedToken);
  const adminBuffer = Buffer.from(adminToken);

  // Ensure buffers are same length before comparison
  if (providedBuffer.length !== adminBuffer.length) {
    res.status(403).json({
      error: 'Forbidden: Invalid admin token'
    });
    return;
  }

  // Constant-time comparison
  if (!crypto.timingSafeEqual(providedBuffer, adminBuffer)) {
    res.status(403).json({
      error: 'Forbidden: Invalid admin token'
    });
    return;
  }

  next();
}
