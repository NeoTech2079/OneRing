# OneRing Plugins Directory

This directory contains plugins for OneRing MCP Hub.

## Plugin Structure

Each plugin should be in its own directory:

```
plugins/
├── my-plugin/
│   ├── index.js          # Main plugin file (required)
│   ├── plugin.json       # Plugin manifest (optional)
│   └── README.md         # Documentation (recommended)
└── another-plugin/
    └── index.js
```

## Built-in Plugins

- **request-logger**: Enhanced request/response logging
- **request-timing**: Server-Timing headers for performance monitoring
- **jwt-auth**: JWT authentication (disabled by default)
- **prometheus-metrics**: Prometheus metrics exporter (disabled by default)
- **custom-cors**: Advanced CORS configuration (disabled by default)

## Creating a Plugin

### 1. Create Plugin Directory

```bash
mkdir plugins/my-plugin
```

### 2. Create Plugin File

Create `plugins/my-plugin/index.js`:

```javascript
module.exports = {
  name: 'my-plugin',
  version: '1.0.0',
  description: 'My custom plugin',

  async onServerStart(app, context) {
    context.logger.info('Plugin initialized');
  },

  beforeRequest(req, res, next) {
    // Intercept requests
    next();
  },

  async afterResponse(req, res, data, context) {
    // Process responses
  },
};
```

### 3. Enable Plugin

Edit `config/plugins.json`:

```json
{
  "plugins": {
    "my-plugin": {
      "enabled": true,
      "priority": 50,
      "config": {}
    }
  }
}
```

### 4. Restart Server

```bash
npm run dev
```

## Plugin API

### Lifecycle Hooks

- **onServerStart(app, context)**: Server initialization
- **beforeRequest(req, res, next)**: Before request processing
- **afterResponse(req, res, data, context)**: After response ready
- **onHealthCheck(server, status, context)**: Health check completion
- **registerRoutes(app, context)**: Register custom routes
- **onServerShutdown(context)**: Cleanup before shutdown

### Plugin Context

- **context.config**: Plugin configuration
- **context.logger**: Namespaced logger
- **context.storage**: Isolated key-value storage
- **context.server**: Server information

## Documentation

- [Plugin Development Guide](../docs/PLUGIN_DEVELOPMENT.md)
- [Plugin User Guide](../PLUGINS.md)

## Examples

See the built-in plugins in this directory for examples:

- Simple logging: `request-logger/index.js`
- Middleware: `request-timing/index.js`
- Authentication: `jwt-auth/index.js`
- Metrics: `prometheus-metrics/index.js`
- CORS: `custom-cors/index.js`

## Support

For help with plugin development:

- Review [Plugin Development Guide](../docs/PLUGIN_DEVELOPMENT.md)
- Check [GitHub Issues](https://github.com/hideki/OneRing/issues)
- See existing plugin examples
