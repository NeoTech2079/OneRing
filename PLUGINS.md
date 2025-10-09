# OneRing MCP Hub - Plugin System

OneRing supports a powerful plugin system that allows you to extend functionality without modifying core code.

## Quick Start

### 1. Enable Plugins

Plugins are enabled by default. To disable:

```env
PLUGINS_ENABLED=false
```

### 2. Configure Plugins

Edit `config/plugins.json`:

```json
{
  "plugins": {
    "request-logger": {
      "enabled": true,
      "priority": 90,
      "config": {}
    }
  }
}
```

### 3. Environment Variables

Plugins can reference environment variables:

```json
{
  "config": {
    "apiKey": "${MY_API_KEY}"
  }
}
```

Add to `.env`:

```
MY_API_KEY=your-key-here
```

### 4. Restart Server

```bash
npm run dev
```

## Plugin Configuration

### Configuration File

Location: `config/plugins.json`

Structure:

```json
{
  "plugins": {
    "plugin-name": {
      "enabled": boolean,    // Enable/disable plugin
      "priority": number,    // Execution order (0-100, higher = earlier)
      "config": object       // Plugin-specific configuration
    }
  }
}
```

### Priority System

Plugins execute in priority order (highest first):

- **100-90**: Critical plugins (auth, security)
- **90-70**: Logging, monitoring
- **70-50**: Business logic
- **50-30**: Metrics, analytics
- **30-0**: Non-critical features

### Environment Variables

Set plugin configuration directory:

```env
PLUGINS_DIR=./plugins                    # Default: ./plugins
PLUGINS_CONFIG_PATH=./config/plugins.json # Default: ./config/plugins.json
PLUGINS_HOT_RELOAD=false                 # Enable hot reload (dev only)
```

## Built-in Plugins

OneRing includes several example plugins:

### 1. Request Logger

**Location:** `plugins/request-logger`

Enhanced request/response logging with timing metrics.

**Configuration:**

```json
{
  "request-logger": {
    "enabled": true,
    "priority": 90,
    "config": {}
  }
}
```

**Features:**
- Request/response logging
- Request ID generation
- Statistics tracking
- Stats endpoint: `GET /api/plugins/request-logger/stats`

**Stats Response:**

```json
{
  "totalRequests": 1234,
  "totalDuration": 56789,
  "averageDuration": 46,
  "byMethod": {
    "GET": 800,
    "POST": 434
  },
  "byStatus": {
    "200": 1100,
    "404": 100,
    "500": 34
  }
}
```

### 2. Request Timing

**Location:** `plugins/request-timing`

Adds Server-Timing headers for performance monitoring.

**Configuration:**

```json
{
  "request-timing": {
    "enabled": true,
    "priority": 85,
    "config": {
      "slowThreshold": 1000
    }
  }
}
```

**Features:**
- Adds `Server-Timing` header to responses
- Logs slow requests (> slowThreshold ms)
- Browser DevTools integration

**Response Headers:**

```
Server-Timing: total;dur=125, db;dur=45, api;dur=80
```

### 3. JWT Authentication (Disabled by Default)

**Location:** `plugins/jwt-auth`

JWT-based authentication for OneRing endpoints.

**Configuration:**

```json
{
  "jwt-auth": {
    "enabled": false,
    "priority": 95,
    "config": {
      "jwtSecret": "${JWT_SECRET}",
      "publicPaths": ["/health", "/", "/metrics"]
    }
  }
}
```

**Environment:**

```env
JWT_SECRET=your-very-secure-secret-key-here-minimum-32-characters
```

**Features:**
- JWT token validation
- Public path exemption
- Token generation endpoint: `POST /api/plugins/jwt-auth/token`

**Generate Token:**

```bash
curl -X POST http://localhost:9000/api/plugins/jwt-auth/token \
  -H "Content-Type: application/json" \
  -d '{
    "userId": "user123",
    "username": "john"
  }'
```

**Response:**

```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "expiresIn": "24h",
  "tokenType": "Bearer"
}
```

**Use Token:**

```bash
curl http://localhost:9000/api/servers \
  -H "Authorization: Bearer YOUR_TOKEN_HERE"
```

### 4. Prometheus Metrics (Disabled by Default)

**Location:** `plugins/prometheus-metrics`

Exports Prometheus-compatible metrics.

**Configuration:**

```json
{
  "prometheus-metrics": {
    "enabled": false,
    "priority": 80,
    "config": {}
  }
}
```

**Features:**
- Request metrics (total, duration, in-flight)
- Health check metrics
- Server uptime
- Metrics endpoint: `GET /metrics`

**Metrics:**

```
# Server info
onering_build_info{version="1.0.0"} 1
onering_uptime_seconds 3600.00

# HTTP requests
http_requests_total{method="POST",path="/mcp",status="200"} 1234
http_requests_in_flight 5

# Request duration histogram
http_request_duration_seconds_bucket{method="POST",path="/mcp",le="0.1"} 1000
http_request_duration_seconds_sum{method="POST",path="/mcp"} 123.45
http_request_duration_seconds_count{method="POST",path="/mcp"} 1234

# Health checks
onering_health_checks_total{server="archon"} 60
onering_health_check_failures_total{server="archon"} 3
```

**Prometheus Configuration:**

```yaml
scrape_configs:
  - job_name: 'onering'
    static_configs:
      - targets: ['localhost:9000']
```

### 5. Custom CORS (Disabled by Default)

**Location:** `plugins/custom-cors`

Advanced CORS configuration with pattern matching.

**Configuration:**

```json
{
  "custom-cors": {
    "enabled": false,
    "priority": 100,
    "config": {
      "allowedOrigins": ["https://example.com", "https://app.example.com"],
      "allowPatterns": ["^https://.*\\.example\\.com$"]
    }
  }
}
```

**Features:**
- Exact origin matching
- Regex pattern matching
- CORS statistics
- Stats endpoint: `GET /api/plugins/custom-cors/stats`

**Stats Response:**

```json
{
  "allowedRequests": 1234,
  "deniedRequests": 45,
  "origins": {
    "https://example.com": {
      "allowed": true,
      "count": 800,
      "lastSeen": "2025-10-09T12:00:00.000Z"
    }
  }
}
```

## Plugin Management API

### List Plugins

```bash
GET /api/plugins
```

**Headers:**

```
X-Admin-Token: your-admin-token
```

**Response:**

```json
{
  "plugins": [
    {
      "name": "request-logger",
      "version": "1.0.0",
      "description": "Enhanced request logging",
      "enabled": true,
      "priority": 90,
      "loadedAt": "2025-10-09T12:00:00.000Z"
    }
  ],
  "total": 5,
  "enabled": 3,
  "failed": 0
}
```

## Creating Custom Plugins

See [Plugin Development Guide](docs/PLUGIN_DEVELOPMENT.md) for detailed instructions.

### Quick Example

Create `plugins/my-plugin/index.js`:

```javascript
module.exports = {
  name: 'my-plugin',
  version: '1.0.0',
  description: 'My custom plugin',

  onServerStart(app, context) {
    context.logger.info('Plugin started');

    // Add custom endpoint
    app.get('/api/plugins/my-plugin/hello', (req, res) => {
      res.json({ message: 'Hello from my plugin!' });
    });
  },

  beforeRequest(req, res, next) {
    context.logger.info(`Request: ${req.method} ${req.path}`);
    next();
  },

  async afterResponse(req, res, data, context) {
    context.logger.info(`Response: ${res.statusCode}`);
  },
};
```

Enable in `config/plugins.json`:

```json
{
  "my-plugin": {
    "enabled": true,
    "priority": 50,
    "config": {}
  }
}
```

## Best Practices

### 1. Plugin Priority

Order plugins by importance:

```json
{
  "auth-plugin": { "priority": 95 },      // Run first
  "logging-plugin": { "priority": 90 },
  "business-logic": { "priority": 50 },
  "metrics-plugin": { "priority": 30 }    // Run last
}
```

### 2. Error Handling

Plugins are isolated - errors won't crash the server:

```javascript
async afterResponse(req, res, data, context) {
  try {
    await this.processData(data);
  } catch (error) {
    context.logger.error('Processing failed', { error });
    // Request continues normally
  }
}
```

### 3. Performance

Keep plugins lightweight:

- Execution time < 10ms
- Use async for I/O
- Avoid blocking operations

### 4. Security

- Validate all inputs
- Use HTTPS for external APIs
- Store secrets in environment variables
- Implement rate limiting for custom endpoints

### 5. Configuration

Use environment variable substitution:

```json
{
  "config": {
    "apiKey": "${PLUGIN_API_KEY}",
    "timeout": 5000
  }
}
```

## Troubleshooting

### Plugin Not Loading

Check server logs:

```
[PluginManager] Failed to load plugin 'my-plugin': Error message
```

Common issues:
- Plugin not enabled in config
- Missing required configuration
- Syntax errors
- Version incompatibility

### Plugin Errors

Check plugin-specific logs:

```
[Plugin:my-plugin] [ERROR] Error message
```

### Performance Issues

Monitor plugin execution time. If slow:
- Check `Server-Timing` headers
- Review plugin logs
- Optimize heavy operations
- Use background processing

### Hot Reload Not Working

Hot reload only works in development:

```env
NODE_ENV=development
PLUGINS_HOT_RELOAD=true
```

In production, restart the server to reload plugins.

## Plugin Directory

### Official Plugins

- **request-logger**: Request/response logging
- **request-timing**: Performance monitoring
- **jwt-auth**: JWT authentication
- **prometheus-metrics**: Metrics exporter
- **custom-cors**: Advanced CORS

### Community Plugins

Submit your plugins via pull request!

## Support

- [Plugin Development Guide](docs/PLUGIN_DEVELOPMENT.md)
- [GitHub Issues](https://github.com/hideki/OneRing/issues)
- [API Documentation](docs/API.md)

## License

Plugins follow the same license as OneRing (ISC).
