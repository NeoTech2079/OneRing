# Plugin Development Guide

This guide explains how to develop custom plugins for OneRing MCP Hub.

## Table of Contents

- [Overview](#overview)
- [Plugin Architecture](#plugin-architecture)
- [Getting Started](#getting-started)
- [Plugin API Reference](#plugin-api-reference)
- [Lifecycle Hooks](#lifecycle-hooks)
- [Plugin Context](#plugin-context)
- [Example Plugins](#example-plugins)
- [Best Practices](#best-practices)
- [Security Guidelines](#security-guidelines)
- [Publishing Plugins](#publishing-plugins)

## Overview

OneRing's plugin system allows you to extend the functionality of the MCP Hub through:

- **Middleware**: Intercept and modify requests/responses
- **Custom Routes**: Add new API endpoints
- **Authentication**: Implement custom authentication schemes
- **Monitoring**: Integrate with APM/metrics systems
- **Request/Response Transformation**: Modify data in transit

Plugins are isolated from each other and from the core system, with their own:
- Configuration
- Storage
- Logger
- Error handling

## Plugin Architecture

### Plugin Structure

```
plugins/
└── my-plugin/
    ├── index.js          # Main plugin file (required)
    ├── plugin.json       # Plugin manifest (optional)
    └── README.md         # Documentation (recommended)
```

### Plugin Manifest (plugin.json)

```json
{
  "name": "my-plugin",
  "version": "1.0.0",
  "description": "Description of what my plugin does",
  "author": "Your Name",
  "main": "index.js",
  "license": "MIT",
  "requiredConfig": ["apiKey", "endpoint"],
  "minServerVersion": "1.0.0",
  "maxServerVersion": "2.0.0"
}
```

## Getting Started

### 1. Create Plugin Directory

```bash
mkdir plugins/my-plugin
cd plugins/my-plugin
```

### 2. Create Plugin File

Create `index.js`:

```javascript
module.exports = {
  name: 'my-plugin',
  version: '1.0.0',
  description: 'My custom plugin',

  // Lifecycle hooks
  async onServerStart(app, context) {
    context.logger.info('Plugin initialized');
  },

  beforeRequest(req, res, next) {
    // Intercept requests
    next();
  },

  async afterResponse(req, res, data, context) {
    // Process responses
    context.logger.info('Request completed');
  },
};
```

### 3. Configure Plugin

Edit `config/plugins.json`:

```json
{
  "plugins": {
    "my-plugin": {
      "enabled": true,
      "priority": 50,
      "config": {
        "apiKey": "${MY_PLUGIN_API_KEY}",
        "endpoint": "https://api.example.com"
      }
    }
  }
}
```

### 4. Set Environment Variables

Add to `.env`:

```
MY_PLUGIN_API_KEY=your-api-key-here
```

### 5. Restart Server

```bash
npm run dev
```

## Plugin API Reference

### Required Fields

- `name` (string): Unique plugin identifier
- `version` (string): Semantic version (e.g., "1.0.0")

### Optional Fields

- `description` (string): Plugin description
- `author` (string): Plugin author
- `homepage` (string): Plugin website/repository
- `license` (string): License type (e.g., "MIT")
- `dependencies` (string[]): Names of other required plugins
- `requiredConfig` (string[]): Required configuration keys

## Lifecycle Hooks

All hooks are optional. Implement only what you need.

### onServerStart(app, context)

Called when the server initializes, before routes are registered.

**Use cases:**
- Initialize plugin state
- Validate configuration
- Set up external connections

```javascript
async onServerStart(app, context) {
  // Validate required config
  if (!context.config.apiKey) {
    throw new Error('apiKey is required');
  }

  // Initialize storage
  context.storage.set('initialized', true);

  context.logger.info('Plugin started');
}
```

### beforeRequest(req, res, next)

Express middleware executed before MCP routing.

**Use cases:**
- Authentication
- Request validation
- Request logging
- Request modification

```javascript
beforeRequest(req, res, next) {
  // Add request ID
  req.requestId = Date.now().toString();

  // Log request
  this.context.logger.info('Incoming request', {
    method: req.method,
    path: req.path,
    requestId: req.requestId,
  });

  // Continue to next middleware
  next();
}
```

**Important:** Always call `next()` or send a response. Not doing so will hang the request.

### afterResponse(req, res, data, context)

Called after MCP response is ready but before sending to client.

**Use cases:**
- Response logging
- Metrics collection
- Response transformation
- Analytics

```javascript
async afterResponse(req, res, data, context) {
  const duration = Date.now() - req.startTime;

  // Log response
  context.logger.info('Response completed', {
    requestId: req.requestId,
    statusCode: res.statusCode,
    duration: `${duration}ms`,
  });

  // Record metrics
  this.recordMetric('request_duration', duration);
}
```

### onHealthCheck(server, status, context)

Called when health check completes for a server.

**Use cases:**
- Monitoring integration
- Alerting
- Metrics collection
- Custom health actions

```javascript
async onHealthCheck(server, status, context) {
  if (!status.healthy) {
    context.logger.warn('Server unhealthy', {
      serverName: server.name,
      error: status.error,
      consecutiveFailures: status.consecutiveFailures,
    });

    // Send alert
    await this.sendAlert(server.name, status.error);
  }
}
```

### registerRoutes(app, context)

Called during initialization to register custom routes.

**Use cases:**
- Add plugin-specific API endpoints
- Create admin interfaces
- Expose plugin metrics

```javascript
registerRoutes(app, context) {
  // Add stats endpoint
  app.get('/api/plugins/my-plugin/stats', (req, res) => {
    const stats = context.storage.get('stats');
    res.json(stats);
  });

  // Add configuration endpoint
  app.post('/api/plugins/my-plugin/config', (req, res) => {
    // Update plugin config
    res.json({ success: true });
  });

  context.logger.info('Routes registered');
}
```

### onServerShutdown(context)

Called during graceful shutdown.

**Use cases:**
- Cleanup resources
- Flush buffers
- Close connections
- Save state

```javascript
async onServerShutdown(context) {
  // Flush pending operations
  await this.flushPendingOperations();

  // Close external connections
  if (this.connection) {
    await this.connection.close();
  }

  context.logger.info('Plugin shutdown complete');
}
```

## Plugin Context

Every plugin receives a context object with:

### context.config

Plugin-specific configuration from `plugins.json`.

```javascript
// Access config
const apiKey = context.config.apiKey;
const timeout = context.config.timeout || 5000;
```

### context.logger

Namespaced logger for the plugin.

```javascript
context.logger.debug('Debug message', { key: 'value' });
context.logger.info('Info message');
context.logger.warn('Warning message');
context.logger.error('Error message', { error });
```

Log format: `[timestamp] [Plugin:plugin-name] [LEVEL] message`

### context.storage

Isolated key-value storage for the plugin.

```javascript
// Store data
context.storage.set('key', { data: 'value' });

// Retrieve data
const data = context.storage.get('key');

// Check existence
if (context.storage.has('key')) {
  // ...
}

// Delete
context.storage.delete('key');

// Clear all
context.storage.clear();
```

### context.server

Server information.

```javascript
const serverName = context.server.name;      // "OneRing MCP Hub"
const version = context.server.version;      // "1.0.0"
const env = context.server.env;              // "development" | "production"
```

## Example Plugins

### 1. Simple Request Logger

```javascript
module.exports = {
  name: 'simple-logger',
  version: '1.0.0',
  description: 'Logs all requests',

  beforeRequest(req, res, next) {
    req.startTime = Date.now();
    this.context.logger.info(`${req.method} ${req.path}`);
    next();
  },

  async afterResponse(req, res, data, context) {
    const duration = Date.now() - req.startTime;
    context.logger.info(`Completed in ${duration}ms`);
  },
};
```

### 2. API Key Authentication

```javascript
module.exports = {
  name: 'api-key-auth',
  version: '1.0.0',
  requiredConfig: ['validApiKeys', 'publicPaths'],

  beforeRequest(req, res, next) {
    // Skip public paths
    if (this.context.config.publicPaths.includes(req.path)) {
      return next();
    }

    // Check API key
    const apiKey = req.headers['x-api-key'];
    const validKeys = this.context.config.validApiKeys;

    if (!apiKey || !validKeys.includes(apiKey)) {
      return res.status(401).json({
        error: 'Invalid API key',
      });
    }

    next();
  },
};
```

### 3. Response Cache

```javascript
module.exports = {
  name: 'response-cache',
  version: '1.0.0',

  beforeRequest(req, res, next) {
    // Only cache GET requests
    if (req.method !== 'GET') {
      return next();
    }

    // Check cache
    const cacheKey = `${req.method}:${req.path}`;
    const cached = this.context.storage.get(cacheKey);

    if (cached && Date.now() - cached.timestamp < 60000) {
      this.context.logger.info('Cache hit', { path: req.path });
      return res.json(cached.data);
    }

    // Store for afterResponse
    req.cacheKey = cacheKey;
    next();
  },

  async afterResponse(req, res, data, context) {
    if (req.cacheKey && res.statusCode === 200) {
      context.storage.set(req.cacheKey, {
        data,
        timestamp: Date.now(),
      });
      context.logger.info('Cached response', { path: req.path });
    }
  },
};
```

### 4. Metrics Collector

```javascript
module.exports = {
  name: 'metrics-collector',
  version: '1.0.0',

  onServerStart(app, context) {
    // Initialize metrics
    context.storage.set('metrics', {
      totalRequests: 0,
      totalDuration: 0,
      statusCodes: {},
    });

    // Add metrics endpoint
    app.get('/api/plugins/metrics-collector/metrics', (req, res) => {
      const metrics = context.storage.get('metrics');
      res.json({
        ...metrics,
        averageDuration: metrics.totalRequests > 0
          ? metrics.totalDuration / metrics.totalRequests
          : 0,
      });
    });
  },

  beforeRequest(req, res, next) {
    req.startTime = Date.now();
    next();
  },

  async afterResponse(req, res, data, context) {
    const duration = Date.now() - req.startTime;
    const metrics = context.storage.get('metrics');

    metrics.totalRequests++;
    metrics.totalDuration += duration;
    metrics.statusCodes[res.statusCode] =
      (metrics.statusCodes[res.statusCode] || 0) + 1;

    context.storage.set('metrics', metrics);
  },
};
```

## Best Practices

### 1. Error Handling

Always wrap async operations in try-catch:

```javascript
async afterResponse(req, res, data, context) {
  try {
    await this.sendMetrics(data);
  } catch (error) {
    context.logger.error('Failed to send metrics', { error });
    // Don't throw - let request complete
  }
}
```

### 2. Performance

- Keep hooks lightweight (< 10ms execution time)
- Use async operations for I/O
- Cache expensive computations
- Avoid blocking the event loop

```javascript
// Good: Non-blocking
async afterResponse(req, res, data, context) {
  setImmediate(() => {
    this.processData(data);
  });
}

// Bad: Blocking
afterResponse(req, res, data, context) {
  // Expensive synchronous operation
  this.heavyComputation(data);
}
```

### 3. Configuration

Use environment variables for sensitive data:

```json
{
  "config": {
    "apiKey": "${PLUGIN_API_KEY}",
    "endpoint": "https://api.example.com"
  }
}
```

Validate configuration on startup:

```javascript
onServerStart(app, context) {
  if (!context.config.apiKey) {
    throw new Error('apiKey is required');
  }
}
```

### 4. Logging

Use appropriate log levels:

- `debug`: Detailed debugging information
- `info`: General information
- `warn`: Warning messages
- `error`: Error messages

Include context in logs:

```javascript
context.logger.info('Request processed', {
  requestId: req.requestId,
  duration: duration,
  statusCode: res.statusCode,
});
```

### 5. Storage

Namespace your storage keys:

```javascript
// Good
context.storage.set('myPlugin:config', config);
context.storage.set('myPlugin:stats', stats);

// Not necessary (automatic namespacing)
// but good for organization
```

Clean up storage on shutdown:

```javascript
async onServerShutdown(context) {
  context.storage.clear();
}
```

## Security Guidelines

### 1. Input Validation

Always validate user input:

```javascript
beforeRequest(req, res, next) {
  const apiKey = req.headers['x-api-key'];

  if (typeof apiKey !== 'string' || apiKey.length > 100) {
    return res.status(400).json({ error: 'Invalid API key format' });
  }

  next();
}
```

### 2. Sanitization

Sanitize data before logging or storing:

```javascript
context.logger.info('User action', {
  userId: sanitize(req.user.id),
  action: sanitize(req.body.action),
});
```

### 3. Rate Limiting

Implement rate limiting for plugin endpoints:

```javascript
registerRoutes(app, context) {
  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100,
  });

  app.get('/api/plugins/my-plugin/data', limiter, (req, res) => {
    // Handler
  });
}
```

### 4. Secrets Management

Never hardcode secrets:

```javascript
// Bad
const apiKey = 'sk-12345';

// Good
const apiKey = context.config.apiKey;
```

### 5. HTTPS Only

For external API calls, always use HTTPS:

```javascript
const endpoint = context.config.endpoint;
if (!endpoint.startsWith('https://')) {
  throw new Error('Endpoint must use HTTPS');
}
```

## Publishing Plugins

### 1. Package Structure

```
my-plugin/
├── index.js
├── plugin.json
├── README.md
├── LICENSE
└── package.json (optional)
```

### 2. Documentation

Include comprehensive README:

```markdown
# My Plugin

Description of plugin functionality.

## Installation

1. Copy to `plugins/my-plugin`
2. Configure in `config/plugins.json`
3. Set environment variables
4. Restart OneRing

## Configuration

Required config keys:
- `apiKey`: Your API key
- `endpoint`: API endpoint URL

## Usage

...
```

### 3. Versioning

Follow semantic versioning:

- **MAJOR**: Breaking changes
- **MINOR**: New features (backwards compatible)
- **PATCH**: Bug fixes

### 4. Testing

Test your plugin thoroughly:

```bash
# Development mode
NODE_ENV=development npm run dev

# Production mode
NODE_ENV=production npm start
```

### 5. License

Include a LICENSE file (MIT recommended).

## Troubleshooting

### Plugin Not Loading

Check logs for errors:

```
[PluginManager] Failed to load plugin 'my-plugin': Error message
```

Common issues:
- Missing required config
- Syntax errors in plugin file
- Invalid plugin manifest
- Version incompatibility

### Plugin Errors

Plugins are isolated - errors won't crash the server:

```
[Plugin:my-plugin] [ERROR] Hook 'afterResponse' failed: Error message
```

### Performance Issues

Check plugin execution time in logs. If > 100ms, optimize:

- Move heavy operations to background
- Cache results
- Use async operations
- Reduce logging verbosity

---

For more help, see:
- [Plugin Examples](/plugins)
- [API Documentation](/docs/API.md)
- [GitHub Issues](https://github.com/hideki/OneRing/issues)
