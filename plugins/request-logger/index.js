/**
 * Enhanced Request Logger Plugin
 *
 * Logs detailed request/response information with timing metrics
 */

module.exports = {
  name: 'request-logger',
  version: '1.0.0',
  description: 'Enhanced request/response logging with timing metrics',
  author: 'OneRing Team',

  beforeRequest(req, res, next) {
    // Store request start time
    req.startTime = Date.now();
    req.requestId = this.generateRequestId();

    // Log incoming request
    this.context.logger.info('Incoming request', {
      requestId: req.requestId,
      method: req.method,
      path: req.path,
      ip: req.ip,
      userAgent: req.get('user-agent'),
    });

    next();
  },

  afterResponse(req, res, data, context) {
    const duration = Date.now() - (req.startTime || Date.now());

    // Determine log level based on status
    const statusCode = res.statusCode;
    const logLevel = statusCode >= 500 ? 'error' : statusCode >= 400 ? 'warn' : 'info';

    context.logger[logLevel]('Request completed', {
      requestId: req.requestId,
      method: req.method,
      path: req.path,
      statusCode,
      duration: `${duration}ms`,
      responseSize: JSON.stringify(data).length,
    });

    // Store request stats
    this.updateStats(req.method, statusCode, duration);
  },

  onServerStart(app, context) {
    context.logger.info('Request logger plugin initialized');

    // Initialize stats storage
    context.storage.set('stats', {
      totalRequests: 0,
      totalDuration: 0,
      byMethod: {},
      byStatus: {},
    });

    // Add stats endpoint
    app.get('/api/plugins/request-logger/stats', (req, res) => {
      const stats = context.storage.get('stats') || {};
      res.json({
        ...stats,
        averageDuration: stats.totalRequests > 0
          ? Math.round(stats.totalDuration / stats.totalRequests)
          : 0,
      });
    });

    context.logger.info('Registered stats endpoint: GET /api/plugins/request-logger/stats');
  },

  registerRoutes(app, context) {
    // Additional plugin routes can be registered here
  },

  async onServerShutdown(context) {
    const stats = context.storage.get('stats');
    context.logger.info('Request logger shutting down', {
      totalRequests: stats?.totalRequests || 0,
    });
  },

  // Helper methods
  generateRequestId() {
    return `req_${Date.now()}_${Math.random().toString(36).substring(7)}`;
  },

  updateStats(method, statusCode, duration) {
    const stats = this.context.storage.get('stats') || {
      totalRequests: 0,
      totalDuration: 0,
      byMethod: {},
      byStatus: {},
    };

    stats.totalRequests++;
    stats.totalDuration += duration;
    stats.byMethod[method] = (stats.byMethod[method] || 0) + 1;
    stats.byStatus[statusCode] = (stats.byStatus[statusCode] || 0) + 1;

    this.context.storage.set('stats', stats);
  },
};
