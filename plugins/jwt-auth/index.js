/**
 * JWT Authentication Plugin
 *
 * Provides JWT-based authentication for OneRing endpoints
 * Note: This is a sample implementation. In production, use a proper JWT library like jsonwebtoken
 */

module.exports = {
  name: 'jwt-auth',
  version: '1.0.0',
  description: 'JWT-based authentication provider',
  author: 'OneRing Team',
  requiredConfig: ['jwtSecret', 'publicPaths'],

  beforeRequest(req, res, next) {
    // Skip authentication for public paths
    const publicPaths = this.context.config.publicPaths || ['/health', '/'];
    if (publicPaths.some(path => req.path.startsWith(path))) {
      return next();
    }

    // Extract token from Authorization header
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      this.context.logger.warn('Missing or invalid authorization header', {
        path: req.path,
        ip: req.ip,
      });

      return res.status(401).json({
        error: 'Unauthorized',
        message: 'Missing or invalid authorization token',
      });
    }

    const token = authHeader.substring(7); // Remove 'Bearer ' prefix

    try {
      // Validate JWT token
      const decoded = this.validateJWT(token);

      // Add user info to request
      req.user = decoded;

      this.context.logger.debug('Request authenticated', {
        userId: decoded.userId,
        path: req.path,
      });

      next();
    } catch (error) {
      this.context.logger.warn('JWT validation failed', {
        error: error.message,
        path: req.path,
        ip: req.ip,
      });

      return res.status(401).json({
        error: 'Unauthorized',
        message: 'Invalid or expired token',
      });
    }
  },

  onServerStart(app, context) {
    context.logger.info('JWT authentication plugin initialized', {
      publicPaths: context.config.publicPaths,
    });

    // Register token generation endpoint (for testing/demo)
    app.post('/api/plugins/jwt-auth/token', (req, res) => {
      const { userId, username } = req.body;

      if (!userId || !username) {
        return res.status(400).json({
          error: 'Missing required fields: userId, username',
        });
      }

      const token = this.generateJWT({ userId, username });

      res.json({
        token,
        expiresIn: '24h',
        tokenType: 'Bearer',
      });
    });

    context.logger.info('Registered token endpoint: POST /api/plugins/jwt-auth/token');
  },

  // Helper: Generate JWT (simplified - use jsonwebtoken in production)
  generateJWT(payload) {
    const header = {
      alg: 'HS256',
      typ: 'JWT',
    };

    const now = Math.floor(Date.now() / 1000);
    const jwtPayload = {
      ...payload,
      iat: now,
      exp: now + 86400, // 24 hours
    };

    const encodedHeader = this.base64UrlEncode(JSON.stringify(header));
    const encodedPayload = this.base64UrlEncode(JSON.stringify(jwtPayload));

    const signature = this.sign(`${encodedHeader}.${encodedPayload}`);

    return `${encodedHeader}.${encodedPayload}.${signature}`;
  },

  // Helper: Validate JWT (simplified - use jsonwebtoken in production)
  validateJWT(token) {
    const parts = token.split('.');
    if (parts.length !== 3) {
      throw new Error('Invalid token format');
    }

    const [encodedHeader, encodedPayload, signature] = parts;

    // Verify signature
    const expectedSignature = this.sign(`${encodedHeader}.${encodedPayload}`);
    if (signature !== expectedSignature) {
      throw new Error('Invalid signature');
    }

    // Decode payload
    const payload = JSON.parse(this.base64UrlDecode(encodedPayload));

    // Check expiration
    const now = Math.floor(Date.now() / 1000);
    if (payload.exp && payload.exp < now) {
      throw new Error('Token expired');
    }

    return payload;
  },

  // Helper: Sign message with HMAC-SHA256 (simplified)
  sign(message) {
    const crypto = require('crypto');
    const secret = this.context.config.jwtSecret;
    return crypto
      .createHmac('sha256', secret)
      .update(message)
      .digest('base64url');
  },

  // Helper: Base64 URL encode
  base64UrlEncode(str) {
    return Buffer.from(str)
      .toString('base64url');
  },

  // Helper: Base64 URL decode
  base64UrlDecode(str) {
    return Buffer.from(str, 'base64url').toString('utf-8');
  },
};
