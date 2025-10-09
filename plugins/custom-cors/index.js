/**
 * Custom CORS Plugin
 *
 * Advanced CORS configuration with dynamic origin validation
 */

module.exports = {
  name: 'custom-cors',
  version: '1.0.0',
  description: 'Advanced CORS configuration with dynamic origin validation',
  author: 'OneRing Team',

  beforeRequest(req, res, next) {
    const origin = req.headers.origin;

    // Skip if no origin (same-origin requests)
    if (!origin) {
      return next();
    }

    // Check if origin is allowed
    if (this.isOriginAllowed(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Admin-Token');
      res.setHeader('Access-Control-Max-Age', '86400');

      // Handle preflight
      if (req.method === 'OPTIONS') {
        this.context.logger.debug('CORS preflight request', { origin });
        return res.status(204).end();
      }
    } else {
      this.context.logger.warn('CORS request from disallowed origin', { origin, path: req.path });
    }

    next();
  },

  onServerStart(app, context) {
    context.logger.info('Custom CORS plugin initialized', {
      allowedOrigins: context.config.allowedOrigins || ['*'],
      allowPatterns: context.config.allowPatterns || [],
    });

    // Initialize stats
    context.storage.set('corsStats', {
      allowedRequests: 0,
      deniedRequests: 0,
      origins: {},
    });
  },

  // Check if origin is allowed
  isOriginAllowed(origin) {
    const config = this.context.config;

    // Allow all origins
    if (config.allowedOrigins?.includes('*')) {
      this.updateStats(origin, true);
      return true;
    }

    // Check exact matches
    if (config.allowedOrigins?.includes(origin)) {
      this.updateStats(origin, true);
      return true;
    }

    // Check regex patterns
    if (config.allowPatterns) {
      for (const pattern of config.allowPatterns) {
        const regex = new RegExp(pattern);
        if (regex.test(origin)) {
          this.updateStats(origin, true);
          return true;
        }
      }
    }

    this.updateStats(origin, false);
    return false;
  },

  // Update CORS statistics
  updateStats(origin, allowed) {
    const stats = this.context.storage.get('corsStats') || {
      allowedRequests: 0,
      deniedRequests: 0,
      origins: {},
    };

    if (allowed) {
      stats.allowedRequests++;
    } else {
      stats.deniedRequests++;
    }

    stats.origins[origin] = {
      allowed,
      count: (stats.origins[origin]?.count || 0) + 1,
      lastSeen: new Date().toISOString(),
    };

    this.context.storage.set('corsStats', stats);
  },

  registerRoutes(app, context) {
    // Add CORS stats endpoint
    app.get('/api/plugins/custom-cors/stats', (req, res) => {
      const stats = context.storage.get('corsStats') || {};
      res.json(stats);
    });

    context.logger.info('Registered CORS stats endpoint: GET /api/plugins/custom-cors/stats');
  },
};
