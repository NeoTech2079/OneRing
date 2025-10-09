/**
 * Prometheus Metrics Plugin
 *
 * Exposes Prometheus-compatible metrics endpoint
 * Note: This is a simplified implementation. For production, use prom-client library
 */

module.exports = {
  name: 'prometheus-metrics',
  version: '1.0.0',
  description: 'Prometheus metrics exporter with request/response tracking',
  author: 'OneRing Team',

  onServerStart(app, context) {
    context.logger.info('Prometheus metrics plugin initialized');

    // Initialize metrics storage
    context.storage.set('metrics', {
      httpRequestsTotal: {},
      httpRequestDuration: {},
      httpRequestsInFlight: 0,
      startTime: Date.now(),
    });

    // Add metrics endpoint
    app.get('/metrics', (req, res) => {
      const metrics = this.buildMetrics();
      res.set('Content-Type', 'text/plain; version=0.0.4');
      res.send(metrics);
    });

    context.logger.info('Registered metrics endpoint: GET /metrics');
  },

  beforeRequest(req, res, next) {
    const metrics = this.context.storage.get('metrics');
    metrics.httpRequestsInFlight++;
    this.context.storage.set('metrics', metrics);

    req.metricsStartTime = Date.now();
    next();
  },

  afterResponse(req, res, data, context) {
    const metrics = context.storage.get('metrics');
    const duration = Date.now() - (req.metricsStartTime || Date.now());

    // Decrement in-flight requests
    metrics.httpRequestsInFlight = Math.max(0, metrics.httpRequestsInFlight - 1);

    // Increment total requests counter
    const labels = `method="${req.method}",path="${this.normalizePath(req.path)}",status="${res.statusCode}"`;
    metrics.httpRequestsTotal[labels] = (metrics.httpRequestsTotal[labels] || 0) + 1;

    // Record request duration
    if (!metrics.httpRequestDuration[labels]) {
      metrics.httpRequestDuration[labels] = {
        sum: 0,
        count: 0,
        buckets: {
          '0.005': 0, '0.01': 0, '0.025': 0, '0.05': 0,
          '0.1': 0, '0.25': 0, '0.5': 0, '1': 0,
          '2.5': 0, '5': 0, '10': 0
        }
      };
    }

    const durationSeconds = duration / 1000;
    metrics.httpRequestDuration[labels].sum += durationSeconds;
    metrics.httpRequestDuration[labels].count++;

    // Update histogram buckets
    for (const bucket of Object.keys(metrics.httpRequestDuration[labels].buckets)) {
      if (durationSeconds <= parseFloat(bucket)) {
        metrics.httpRequestDuration[labels].buckets[bucket]++;
      }
    }

    context.storage.set('metrics', metrics);
  },

  onHealthCheck(server, status, context) {
    // Track health check metrics
    const metrics = context.storage.get('metrics') || {};
    const serverLabel = `server="${server.name}"`;

    if (!metrics.healthChecks) {
      metrics.healthChecks = {};
    }

    if (!metrics.healthChecks[serverLabel]) {
      metrics.healthChecks[serverLabel] = {
        total: 0,
        failures: 0,
        lastCheck: 0,
      };
    }

    metrics.healthChecks[serverLabel].total++;
    if (!status.healthy) {
      metrics.healthChecks[serverLabel].failures++;
    }
    metrics.healthChecks[serverLabel].lastCheck = Date.now();

    context.storage.set('metrics', metrics);
  },

  // Build Prometheus metrics format
  buildMetrics() {
    const metrics = this.context.storage.get('metrics') || {};
    const lines = [];

    // Process info
    lines.push('# HELP onering_build_info OneRing MCP Hub build information');
    lines.push('# TYPE onering_build_info gauge');
    lines.push(`onering_build_info{version="${this.context.server.version}"} 1`);
    lines.push('');

    // Uptime
    const uptimeSeconds = (Date.now() - metrics.startTime) / 1000;
    lines.push('# HELP onering_uptime_seconds Server uptime in seconds');
    lines.push('# TYPE onering_uptime_seconds counter');
    lines.push(`onering_uptime_seconds ${uptimeSeconds.toFixed(2)}`);
    lines.push('');

    // HTTP requests total
    lines.push('# HELP http_requests_total Total number of HTTP requests');
    lines.push('# TYPE http_requests_total counter');
    for (const [labels, count] of Object.entries(metrics.httpRequestsTotal || {})) {
      lines.push(`http_requests_total{${labels}} ${count}`);
    }
    lines.push('');

    // HTTP requests in flight
    lines.push('# HELP http_requests_in_flight Current number of HTTP requests in flight');
    lines.push('# TYPE http_requests_in_flight gauge');
    lines.push(`http_requests_in_flight ${metrics.httpRequestsInFlight || 0}`);
    lines.push('');

    // HTTP request duration histogram
    lines.push('# HELP http_request_duration_seconds HTTP request duration in seconds');
    lines.push('# TYPE http_request_duration_seconds histogram');
    for (const [labels, data] of Object.entries(metrics.httpRequestDuration || {})) {
      // Histogram buckets
      for (const [bucket, count] of Object.entries(data.buckets)) {
        lines.push(`http_request_duration_seconds_bucket{${labels},le="${bucket}"} ${count}`);
      }
      lines.push(`http_request_duration_seconds_bucket{${labels},le="+Inf"} ${data.count}`);
      lines.push(`http_request_duration_seconds_sum{${labels}} ${data.sum.toFixed(4)}`);
      lines.push(`http_request_duration_seconds_count{${labels}} ${data.count}`);
    }
    lines.push('');

    // Health checks
    if (metrics.healthChecks) {
      lines.push('# HELP onering_health_checks_total Total number of health checks');
      lines.push('# TYPE onering_health_checks_total counter');
      for (const [labels, data] of Object.entries(metrics.healthChecks)) {
        lines.push(`onering_health_checks_total{${labels}} ${data.total}`);
      }
      lines.push('');

      lines.push('# HELP onering_health_check_failures_total Total number of failed health checks');
      lines.push('# TYPE onering_health_check_failures_total counter');
      for (const [labels, data] of Object.entries(metrics.healthChecks)) {
        lines.push(`onering_health_check_failures_total{${labels}} ${data.failures}`);
      }
      lines.push('');
    }

    return lines.join('\n');
  },

  // Normalize path for metrics (remove IDs, etc.)
  normalizePath(path) {
    return path
      .replace(/\/[0-9a-f-]{36}/g, '/:id') // UUIDs
      .replace(/\/\d+/g, '/:id') // Numeric IDs
      .replace(/\?.+$/, ''); // Query strings
  },

  async onServerShutdown(context) {
    context.logger.info('Prometheus metrics plugin shutting down');
  },
};
