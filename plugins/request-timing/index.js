/**
 * Request Timing Plugin
 *
 * Adds Server-Timing headers for performance monitoring
 */

module.exports = {
  name: 'request-timing',
  version: '1.0.0',
  description: 'Adds Server-Timing headers for performance monitoring',
  author: 'OneRing Team',

  beforeRequest(req, res, next) {
    // Start overall timing
    req.timings = {
      start: Date.now(),
      marks: {},
    };

    // Helper to add timing marks
    req.addTiming = (name, duration) => {
      req.timings.marks[name] = duration;
    };

    next();
  },

  afterResponse(req, res, data, context) {
    if (!req.timings) return;

    const total = Date.now() - req.timings.start;

    // Build Server-Timing header
    const timings = [
      `total;dur=${total}`,
      ...Object.entries(req.timings.marks).map(([name, dur]) => `${name};dur=${dur}`)
    ];

    // Add header if not already sent
    if (!res.headersSent) {
      res.setHeader('Server-Timing', timings.join(', '));
    }

    // Log slow requests
    const slowThreshold = this.context.config.slowThreshold || 1000;
    if (total > slowThreshold) {
      context.logger.warn('Slow request detected', {
        path: req.path,
        method: req.method,
        duration: `${total}ms`,
        timings: req.timings.marks,
      });
    }
  },

  onServerStart(app, context) {
    context.logger.info('Request timing plugin initialized', {
      slowThreshold: context.config.slowThreshold || 1000,
    });
  },
};
