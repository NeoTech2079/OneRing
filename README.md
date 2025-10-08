# OneRing MCP Hub

> *One MCP to rule them all, one hub to find them, one ring to route them all — and in the forge bind them.* 🔥

**OneRing MCP Hub** is a centralized hub for managing and proxying multiple [Model Context Protocol (MCP)](https://modelcontextprotocol.io) servers. Instead of configuring each MCP server individually in your clients, connect to OneRing once and dynamically manage all downstream servers through a simple REST API.

## Why OneRing?

MCP adoption is growing rapidly, but managing multiple servers is cumbersome. OneRing simplifies your workflow by providing:

- **Single Endpoint**: One unified MCP endpoint for all your clients (Claude Desktop, automation scripts, etc.)
- **Dynamic Management**: Add, remove, enable/disable servers without restarting or reconfiguring clients
- **Tool Aggregation**: Automatic merging of tools from all registered servers with namespace prefixing
- **Production-Ready**: Built-in security, rate limiting, health checks, and Docker support
- **Zero Client Changes**: Drop-in replacement for direct MCP connections

## Features

### Core Capabilities
- ✅ **Unified MCP Endpoint** - Single `/mcp` endpoint handles JSON-RPC 2.0 requests
- ✅ **HTTP MCP Proxy** - Route requests to downstream HTTP MCP servers
- ✅ **STDIO MCP Proxy** - Route requests to local stdio-based MCP servers with process management
- ✅ **Dynamic Server Registry** - Add/remove servers via REST API without restarts
- ✅ **Tool Namespace Prefixing** - Avoid name collisions (e.g., `archon.list_projects`, `docker.list_containers`)
- ✅ **SQLite Persistence** - Reliable server registry with automatic schema migrations
- ✅ **RESTful Management API** - Full CRUD operations for server management

### Health & Monitoring
- ✅ **Automatic Health Checks** - Periodic health monitoring for all servers (HTTP and stdio)
- ✅ **Auto-Disable on Failure** - Automatically disable servers after consecutive failures
- ✅ **Process Supervision** - Automatic restart and recovery for stdio servers
- ✅ **Health Status API** - Detailed health endpoints for monitoring and alerting
- ✅ **Stderr Logging** - Capture and expose stderr output for debugging stdio servers
- ✅ **WebSocket Real-Time Updates** - Live event streaming for server changes, health updates, and logs

### Security & Reliability
- ✅ **Admin Token Authentication** - Secure management endpoints with constant-time comparison
- ✅ **Encrypted Secrets Management** - AES-256-GCM encryption for API keys, tokens, and credentials
- ✅ **Secret Substitution** - Auto-replace ${SECRET_NAME} in server configurations
- ✅ **Audit Logging** - Complete audit trail for all secret operations
- ✅ **SSRF Protection** - Blocks private IPs and cloud metadata endpoints
- ✅ **Environment Variable Protection** - Prevents dangerous env var injection in stdio servers
- ✅ **Command Validation** - Secure execution of stdio server commands without shell injection
- ✅ **Rate Limiting** - Configurable limits per endpoint (100 req/15min general, 10 req/15min auth)
- ✅ **CORS Whitelist** - Optional origin restrictions for production environments
- ✅ **Security Headers** - Helmet with CSP, HSTS, and other best practices
- ✅ **Request Size Limits** - 1MB body size limit to prevent abuse
- ✅ **Process Limits** - Maximum concurrent processes and request queuing

### Operations & Deployment
- ✅ **Docker Ready** - Production-optimized multi-stage Dockerfile
- ✅ **Docker Compose** - One-command deployment with resource limits
- ✅ **Makefile Commands** - 30+ convenient operations (`make help`)
- ✅ **Environment-based Config** - 12-factor app principles
- ✅ **Non-root Container** - Security-hardened Docker image
- ✅ **Automatic Backups** - Built-in database backup utilities

## Quick Start

### Using Docker (Recommended)

```bash
# 1. Clone or download the project
cd /path/to/OneRing

# 2. Create environment file
cp .env.docker .env

# 3. Generate secure admin token
openssl rand -hex 32

# 4. Edit .env and set ADMIN_TOKEN
nano .env

# 5. Start with Docker Compose
docker compose up -d

# 6. Verify health
curl http://localhost:9000/health
```

**Output:**
```json
{
  "status": "healthy",
  "uptime": 42,
  "environment": "production",
  "database": "connected"
}
```

### Local Development (Node.js)

**Requirements:**
- Node.js 22+
- npm 10+

```bash
# 1. Install dependencies
npm install

# 2. Create environment file
cp .env.example .env

# 3. Generate and set ADMIN_TOKEN in .env
openssl rand -hex 32

# 4. Build TypeScript
npm run build

# 5. Start server
npm start

# Or for development with auto-reload
npm run dev
```

## Installation

### Docker Deployment (Production)

See [DOCKER_README.md](DOCKER_README.md) for comprehensive Docker deployment guide.

**Quick Deploy:**
```bash
# Using Makefile
make build      # Build Docker image
make up         # Start containers
make logs       # View logs
make health     # Check health status

# Manual Docker Compose
docker compose up -d --build
docker compose logs -f
```

### Local Installation

```bash
# Clone repository
git clone https://github.com/yourusername/onering-mcp.git
cd onering-mcp

# Install dependencies
npm install

# Configure environment
cp .env.example .env
nano .env  # Set ADMIN_TOKEN and other variables

# Build and run
npm run build
npm start
```

## Configuration

### Environment Variables

Create a `.env` file in the project root:

```bash
# ============================================
# REQUIRED VARIABLES
# ============================================

# Admin authentication token (minimum 32 characters recommended)
# Generate with: openssl rand -hex 32
ADMIN_TOKEN=your-secure-random-token-here

# ============================================
# OPTIONAL VARIABLES
# ============================================

# Server port (default: 9000)
PORT=9000

# Node environment (production|development)
NODE_ENV=production

# Database path (default: ./data/onering.sqlite)
DB_PATH=./data/onering.sqlite

# CORS allowed origins (comma-separated list)
# Leave empty to allow all origins in development
# Example: https://yourdomain.com,https://app.yourdomain.com
ALLOWED_ORIGINS=
```

### Security Recommendations

1. **Generate Strong Admin Token**
   ```bash
   # Using OpenSSL (recommended)
   openssl rand -hex 32

   # Using Node.js
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

2. **Set ALLOWED_ORIGINS in Production**
   ```bash
   ALLOWED_ORIGINS=https://yourdomain.com,https://app.yourdomain.com
   ```

3. **Use HTTPS with Reverse Proxy**
   - See [nginx example](#nginx-reverse-proxy) below
   - Use Let's Encrypt for free SSL certificates

4. **Keep Environment File Secure**
   ```bash
   chmod 600 .env
   # Never commit .env to version control
   ```

## Server Configuration

### HTTP Server Configuration

HTTP servers are remote MCP servers accessible via HTTP/HTTPS.

**Configuration Fields:**
- `name` - Unique identifier for the server
- `type` - Set to `"http"`
- `url` - Full URL to the MCP endpoint
- `enabled` - Boolean to enable/disable the server

**Example:**
```bash
curl -X POST http://localhost:9000/api/servers \
  -H "X-Admin-Token: your-secure-token" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "archon",
    "type": "http",
    "url": "http://localhost:8051/mcp",
    "enabled": true
  }'
```

### STDIO Server Configuration

STDIO servers are local MCP servers that communicate via stdin/stdout.

**Configuration Fields:**
- `name` - Unique identifier for the server
- `type` - Set to `"stdio"`
- `command` - Path to the executable (absolute or in PATH)
- `args` - JSON array of command arguments (optional)
- `env_json` - JSON object of environment variables (optional)
- `enabled` - Boolean to enable/disable the server

**Example: Python MCP Server**
```bash
curl -X POST http://localhost:9000/api/servers \
  -H "X-Admin-Token: your-secure-token" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "filesystem",
    "type": "stdio",
    "command": "python",
    "args": "[\"./servers/filesystem/server.py\"]",
    "env_json": "{\"LOG_LEVEL\":\"info\",\"MAX_FILE_SIZE\":\"10485760\"}",
    "enabled": true
  }'
```

**Example: Node.js MCP Server**
```bash
curl -X POST http://localhost:9000/api/servers \
  -H "X-Admin-Token: your-secure-token" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "memory",
    "type": "stdio",
    "command": "node",
    "args": "[\"./servers/memory/index.js\"]",
    "env_json": "{\"MEMORY_CACHE_SIZE\":\"1000\"}",
    "enabled": true
  }'
```

**Example: Binary Executable**
```bash
curl -X POST http://localhost:9000/api/servers \
  -H "X-Admin-Token: your-secure-token" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "custom-server",
    "type": "stdio",
    "command": "/usr/local/bin/mcp-server",
    "args": "[\"--port\", \"0\", \"--verbose\"]",
    "enabled": true
  }'
```

### STDIO Process Management

OneRing automatically manages stdio server processes with the following features:

**Automatic Startup:**
- Processes are started on first request
- Initialize handshake verifies server is ready
- Configurable startup timeout (default: 10 seconds)

**Process Supervision:**
- Automatic restart on crash or error
- Health checks verify process responsiveness
- Maximum concurrent process limit (default: 50)
- Request queuing per process (max: 100 pending)

**Graceful Shutdown:**
- SIGTERM signal sent first
- SIGKILL after 5 seconds if process doesn't exit
- All pending requests are properly rejected

**Error Handling:**
- Stderr output captured for debugging
- Last 50 stderr lines stored per process
- Process errors exposed via health API

### STDIO Security Features

**Command Validation:**
- No shell execution (prevents command injection)
- Direct process spawning only
- Argument array prevents injection attacks

**Environment Variable Protection:**
Dangerous environment variables are automatically blocked:
- `PATH`, `LD_PRELOAD`, `LD_LIBRARY_PATH`
- `NODE_OPTIONS`, `PYTHONPATH`, `RUBYLIB`
- `BASH_ENV`, `SHELLOPTS`, etc.

**Safe Environment:**
- Only alphanumeric + underscore variable names allowed
- Maximum 4096 bytes per environment value
- Non-string values rejected
- Clean base environment with only essential system vars

## Health Monitoring System

OneRing includes a comprehensive health monitoring system for all servers.

### Health Check Features

**Automatic Monitoring:**
- Periodic health checks every 60 seconds (configurable)
- Checks both HTTP and stdio servers
- Tracks consecutive failures
- Auto-disable after threshold (default: 3 failures)

**HTTP Server Checks:**
- Sends `initialize` request to verify server is responsive
- Captures server info and capabilities
- 10-second timeout (configurable)

**STDIO Server Checks:**
- Verifies process is running and responsive
- Sends `ping` request (fallback to any method)
- Checks process status and stderr output
- Automatic restart attempts on failure

**Health Status Tracking:**
- Last check timestamp
- Consecutive failure count
- Last error message
- Server metadata (PID, capabilities, etc.)

### Health Check Configuration

**Configuration Options:**
```typescript
{
  checkInterval: 60000,        // Check every 60 seconds
  timeout: 10000,             // 10 second timeout per check
  maxConsecutiveFailures: 3,  // Auto-disable after 3 failures
  autoDisable: true           // Enable auto-disable feature
}
```

**Modifying Configuration:**
Update in `src/server.ts` or expose via API in future versions.

### Health Status Events

Health check manager emits events for monitoring:
- `started` - Health checks started
- `stopped` - Health checks stopped
- `healthCheck` - Status update for any server
- `serverRecovered` - Server became healthy
- `serverUnhealthy` - Server became unhealthy
- `serverFailureThreshold` - Consecutive failures reached
- `serverDisabled` - Server auto-disabled

## API Documentation

### Base URL
```
http://localhost:9000
```

### Authentication

Management API endpoints require authentication via the `X-Admin-Token` header:

```bash
curl -H "X-Admin-Token: your-secure-token" http://localhost:9000/api/servers
```

---

### WebSocket Real-Time Updates

OneRing provides WebSocket support for real-time event streaming. Connect to receive instant notifications about server changes, health updates, and new logs.

**WebSocket URL:**
```
ws://localhost:9000/ws
```

**Quick Start:**
```javascript
const ws = new WebSocket('ws://localhost:9000/ws');

ws.onopen = () => {
  // Authenticate (required within 5 seconds)
  ws.send(JSON.stringify({
    type: 'auth',
    token: 'your-admin-token'
  }));
};

ws.onmessage = (event) => {
  const message = JSON.parse(event.data);
  console.log('Event:', message.type, message.data);
};
```

**Event Types:**
- `server:added`, `server:updated`, `server:deleted` - Server changes
- `server:enabled`, `server:disabled` - Server status changes
- `health:update` - Health check results (every 30-60s)
- `log:new` - New request logs

**Features:**
- Message-based authentication (secure, no tokens in URLs)
- Automatic heartbeat/ping-pong mechanism
- Per-IP connection limits (default: 10)
- Exponential backoff reconnection support

**Complete Documentation:** See [docs/WEBSOCKET.md](docs/WEBSOCKET.md) for detailed guide, examples, and best practices.

**Browser Example:** Open `examples/websocket-client.html` in your browser for a live demo.

---

### MCP Endpoint

#### POST /mcp
Main MCP endpoint for JSON-RPC 2.0 protocol.

**Authentication:** None required (public endpoint)

**Methods Supported:**
- `initialize` - Initialize MCP session
- `tools/list` - List all available tools from all servers
- `tools/call` - Execute a tool on the appropriate server

**Example: Initialize Session**
```bash
curl -X POST http://localhost:9000/mcp \
  -H "Content-Type: application/json" \
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "initialize",
    "params": {
      "protocolVersion": "2024-11-05",
      "capabilities": {},
      "clientInfo": {
        "name": "test-client",
        "version": "1.0.0"
      }
    }
  }'
```

**Response:**
```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "result": {
    "protocolVersion": "2024-11-05",
    "capabilities": {
      "tools": {}
    },
    "serverInfo": {
      "name": "onering-mcp-hub",
      "version": "1.0.0"
    }
  }
}
```

**Example: List All Tools**
```bash
curl -X POST http://localhost:9000/mcp \
  -H "Content-Type: application/json" \
  -d '{
    "jsonrpc": "2.0",
    "id": 2,
    "method": "tools/list",
    "params": {}
  }'
```

**Response:**
```json
{
  "jsonrpc": "2.0",
  "id": 2,
  "result": {
    "tools": [
      {
        "name": "archon.list_projects",
        "description": "List all projects from Archon server",
        "inputSchema": {
          "type": "object",
          "properties": {}
        }
      },
      {
        "name": "docker.list_containers",
        "description": "List Docker containers",
        "inputSchema": {
          "type": "object",
          "properties": {
            "all": {
              "type": "boolean",
              "description": "Show all containers"
            }
          }
        }
      }
    ]
  }
}
```

**Example: Call a Tool**
```bash
curl -X POST http://localhost:9000/mcp \
  -H "Content-Type: application/json" \
  -d '{
    "jsonrpc": "2.0",
    "id": 3,
    "method": "tools/call",
    "params": {
      "name": "archon.list_projects",
      "arguments": {}
    }
  }'
```

**Response:**
```json
{
  "jsonrpc": "2.0",
  "id": 3,
  "result": {
    "content": [
      {
        "type": "text",
        "text": "{\"projects\": [{\"id\": \"1\", \"name\": \"Project Alpha\"}]}"
      }
    ]
  }
}
```

---

### Management API

All management endpoints require the `X-Admin-Token` header.

#### POST /api/servers
Add or update an MCP server.

**Authentication:** Required

**Request Body (HTTP Server):**
```json
{
  "name": "archon",
  "type": "http",
  "url": "http://archon.example.com:8051/mcp",
  "enabled": true
}
```

**Request Body (STDIO Server):**
```json
{
  "name": "filesystem",
  "type": "stdio",
  "command": "python",
  "args": "[\"./servers/filesystem/server.py\"]",
  "env_json": "{\"LOG_LEVEL\":\"debug\"}",
  "enabled": true
}
```

**Example:**
```bash
curl -X POST http://localhost:9000/api/servers \
  -H "X-Admin-Token: your-secure-token" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "archon",
    "type": "http",
    "url": "http://localhost:8051/mcp",
    "enabled": true
  }'
```

**Response:**
```json
{
  "id": 1,
  "name": "archon",
  "type": "http",
  "url": "http://localhost:8051/mcp",
  "enabled": true,
  "created_at": "2025-10-05T12:00:00.000Z",
  "updated_at": "2025-10-05T12:00:00.000Z"
}
```

---

#### GET /api/servers
List all registered MCP servers.

**Authentication:** Required

**Example:**
```bash
curl http://localhost:9000/api/servers \
  -H "X-Admin-Token: your-secure-token"
```

**Response:**
```json
[
  {
    "id": 1,
    "name": "archon",
    "type": "http",
    "url": "http://localhost:8051/mcp",
    "enabled": true,
    "created_at": "2025-10-05T12:00:00.000Z",
    "updated_at": "2025-10-05T12:00:00.000Z"
  },
  {
    "id": 2,
    "name": "filesystem",
    "type": "stdio",
    "command": "python",
    "args": "[\"./servers/filesystem/server.py\"]",
    "enabled": true,
    "created_at": "2025-10-05T12:05:00.000Z",
    "updated_at": "2025-10-05T12:05:00.000Z"
  }
]
```

---

#### GET /api/servers/:name
Get details of a specific server.

**Authentication:** Required

**Example:**
```bash
curl http://localhost:9000/api/servers/archon \
  -H "X-Admin-Token: your-secure-token"
```

**Response:**
```json
{
  "id": 1,
  "name": "archon",
  "type": "http",
  "url": "http://localhost:8051/mcp",
  "enabled": true,
  "created_at": "2025-10-05T12:00:00.000Z",
  "updated_at": "2025-10-05T12:00:00.000Z"
}
```

---

#### DELETE /api/servers/:name
Remove a server from the registry.

**Authentication:** Required

**Example:**
```bash
curl -X DELETE http://localhost:9000/api/servers/archon \
  -H "X-Admin-Token: your-secure-token"
```

**Response:**
```json
{
  "success": true,
  "message": "Server 'archon' deleted successfully"
}
```

---

#### PATCH /api/servers/:name/enable
Enable a disabled server.

**Authentication:** Required

**Example:**
```bash
curl -X PATCH http://localhost:9000/api/servers/archon/enable \
  -H "X-Admin-Token: your-secure-token"
```

**Response:**
```json
{
  "id": 1,
  "name": "archon",
  "type": "http",
  "url": "http://localhost:8051/mcp",
  "enabled": true,
  "created_at": "2025-10-05T12:00:00.000Z",
  "updated_at": "2025-10-05T12:00:00.000Z"
}
```

---

#### PATCH /api/servers/:name/disable
Disable a server without removing it.

**Authentication:** Required

**Example:**
```bash
curl -X PATCH http://localhost:9000/api/servers/archon/disable \
  -H "X-Admin-Token: your-secure-token"
```

**Response:**
```json
{
  "id": 1,
  "name": "archon",
  "type": "http",
  "url": "http://localhost:8051/mcp",
  "enabled": false,
  "created_at": "2025-10-05T12:00:00.000Z",
  "updated_at": "2025-10-05T12:00:00.000Z"
}
```

---

### Health Monitoring API

All health endpoints require the `X-Admin-Token` header.

#### GET /api/health/summary
Get overall system health summary.

**Authentication:** Required

**Example:**
```bash
curl http://localhost:9000/api/health/summary \
  -H "X-Admin-Token: your-secure-token"
```

**Response:**
```json
{
  "success": true,
  "summary": {
    "total": 3,
    "healthy": 2,
    "unhealthy": 1,
    "statuses": [
      {
        "serverName": "archon",
        "type": "http",
        "healthy": true,
        "lastCheck": "2025-10-05T12:30:00.000Z",
        "consecutiveFailures": 0,
        "metadata": {
          "serverInfo": {
            "name": "archon-mcp-server",
            "version": "1.0.0"
          }
        }
      },
      {
        "serverName": "filesystem",
        "type": "stdio",
        "healthy": true,
        "lastCheck": "2025-10-05T12:30:00.000Z",
        "consecutiveFailures": 0,
        "metadata": {
          "pid": 12345,
          "status": "ready"
        }
      },
      {
        "serverName": "broken-server",
        "type": "http",
        "healthy": false,
        "lastCheck": "2025-10-05T12:30:00.000Z",
        "consecutiveFailures": 2,
        "lastError": "Connection timeout"
      }
    ]
  },
  "timestamp": "2025-10-05T12:30:15.000Z"
}
```

---

#### GET /api/health/servers
Get health status for all servers.

**Authentication:** Required

**Example:**
```bash
curl http://localhost:9000/api/health/servers \
  -H "X-Admin-Token: your-secure-token"
```

**Response:**
```json
{
  "success": true,
  "count": 2,
  "statuses": {
    "archon": {
      "serverName": "archon",
      "type": "http",
      "healthy": true,
      "lastCheck": "2025-10-05T12:30:00.000Z",
      "consecutiveFailures": 0,
      "metadata": {
        "serverInfo": {
          "name": "archon-mcp-server",
          "version": "1.0.0"
        }
      }
    },
    "filesystem": {
      "serverName": "filesystem",
      "type": "stdio",
      "healthy": true,
      "lastCheck": "2025-10-05T12:30:00.000Z",
      "consecutiveFailures": 0,
      "metadata": {
        "pid": 12345,
        "status": "ready",
        "pendingRequests": 0
      }
    }
  },
  "timestamp": "2025-10-05T12:30:15.000Z"
}
```

---

#### GET /api/health/servers/:name
Get health status for a specific server.

**Authentication:** Required

**Example:**
```bash
curl http://localhost:9000/api/health/servers/filesystem \
  -H "X-Admin-Token: your-secure-token"
```

**Response:**
```json
{
  "success": true,
  "status": {
    "serverName": "filesystem",
    "type": "stdio",
    "healthy": true,
    "lastCheck": "2025-10-05T12:30:00.000Z",
    "consecutiveFailures": 0,
    "metadata": {
      "pid": 12345,
      "status": "ready",
      "pendingRequests": 0,
      "recentStderr": []
    }
  },
  "timestamp": "2025-10-05T12:30:15.000Z"
}
```

---

#### POST /api/health/check
Trigger immediate health check for all enabled servers.

**Authentication:** Required

**Example:**
```bash
curl -X POST http://localhost:9000/api/health/check \
  -H "X-Admin-Token: your-secure-token"
```

**Response:**
```json
{
  "success": true,
  "message": "Health check triggered for all enabled servers",
  "timestamp": "2025-10-05T12:30:20.000Z"
}
```

---

#### POST /api/health/check/:name
Trigger immediate health check for a specific server.

**Authentication:** Required

**Example:**
```bash
curl -X POST http://localhost:9000/api/health/check/filesystem \
  -H "X-Admin-Token: your-secure-token"
```

**Response:**
```json
{
  "success": true,
  "message": "Health check completed for server \"filesystem\"",
  "status": {
    "serverName": "filesystem",
    "type": "stdio",
    "healthy": true,
    "lastCheck": "2025-10-05T12:30:25.000Z",
    "consecutiveFailures": 0,
    "metadata": {
      "pid": 12345,
      "status": "ready"
    }
  },
  "timestamp": "2025-10-05T12:30:25.000Z"
}
```

---

#### DELETE /api/health/servers/:name
Clear health status for a specific server.

**Authentication:** Required

**Example:**
```bash
curl -X DELETE http://localhost:9000/api/health/servers/filesystem \
  -H "X-Admin-Token: your-secure-token"
```

**Response:**
```json
{
  "success": true,
  "message": "Health status cleared for server \"filesystem\"",
  "timestamp": "2025-10-05T12:30:30.000Z"
}
```

---

### Utility Endpoints

#### GET /health
Health check endpoint for monitoring.

**Authentication:** None

**Example:**
```bash
curl http://localhost:9000/health
```

**Response:**
```json
{
  "status": "healthy",
  "uptime": 3600,
  "environment": "production",
  "database": "connected"
}
```

---

#### GET /
API information and available endpoints.

**Authentication:** None

**Example:**
```bash
curl http://localhost:9000/
```

**Response:**
```json
{
  "name": "OneRing MCP Hub",
  "version": "1.0.0",
  "endpoints": {
    "mcp": "POST /mcp",
    "management": "/api/servers",
    "health": "GET /health"
  }
}
```

---

## MCP Client Configuration

### Claude Desktop

Configure Claude Desktop to use OneRing as its MCP server:

**Location:**
- macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
- Windows: `%APPDATA%\Claude\claude_desktop_config.json`
- Linux: `~/.config/Claude/claude_desktop_config.json`

**Configuration:**
```json
{
  "mcpServers": {
    "onering": {
      "type": "http",
      "url": "http://localhost:9000/mcp"
    }
  }
}
```

**With Remote Server:**
```json
{
  "mcpServers": {
    "onering": {
      "type": "http",
      "url": "https://onering.yourdomain.com/mcp"
    }
  }
}
```

### Other MCP Clients

Any MCP-compatible client can connect to OneRing by pointing to the `/mcp` endpoint:

**Endpoint:** `http://localhost:9000/mcp`
**Protocol:** JSON-RPC 2.0
**Methods:** `initialize`, `tools/list`, `tools/call`

---

## Usage Examples

### Complete Workflow Example

```bash
# 1. Start OneRing (Docker)
docker compose up -d

# 2. Add an HTTP MCP server (Archon project management)
curl -X POST http://localhost:9000/api/servers \
  -H "X-Admin-Token: your-token" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "archon",
    "type": "http",
    "url": "http://localhost:8051/mcp"
  }'

# 3. Add a STDIO MCP server (Filesystem)
curl -X POST http://localhost:9000/api/servers \
  -H "X-Admin-Token: your-token" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "filesystem",
    "type": "stdio",
    "command": "python",
    "args": "[\"./servers/filesystem/server.py\"]",
    "env_json": "{\"LOG_LEVEL\":\"info\"}"
  }'

# 4. List all registered servers
curl http://localhost:9000/api/servers \
  -H "X-Admin-Token: your-token"

# 5. Initialize MCP session
curl -X POST http://localhost:9000/mcp \
  -H "Content-Type: application/json" \
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "initialize",
    "params": {
      "protocolVersion": "2024-11-05",
      "capabilities": {},
      "clientInfo": {"name": "test-client", "version": "1.0.0"}
    }
  }'

# 6. List all available tools
curl -X POST http://localhost:9000/mcp \
  -H "Content-Type: application/json" \
  -d '{
    "jsonrpc": "2.0",
    "id": 2,
    "method": "tools/list",
    "params": {}
  }'

# 7. Call a tool from Archon server
curl -X POST http://localhost:9000/mcp \
  -H "Content-Type: application/json" \
  -d '{
    "jsonrpc": "2.0",
    "id": 3,
    "method": "tools/call",
    "params": {
      "name": "archon.list_projects",
      "arguments": {}
    }
  }'

# 8. Call a tool from filesystem server
curl -X POST http://localhost:9000/mcp \
  -H "Content-Type: application/json" \
  -d '{
    "jsonrpc": "2.0",
    "id": 4,
    "method": "tools/call",
    "params": {
      "name": "filesystem.read_file",
      "arguments": {"path": "/tmp/example.txt"}
    }
  }'

# 9. Check health status
curl http://localhost:9000/api/health/summary \
  -H "X-Admin-Token: your-token"

# 10. Trigger manual health check
curl -X POST http://localhost:9000/api/health/check \
  -H "X-Admin-Token: your-token"

# 11. Disable a server temporarily
curl -X PATCH http://localhost:9000/api/servers/filesystem/disable \
  -H "X-Admin-Token: your-token"

# 12. Re-enable the server
curl -X PATCH http://localhost:9000/api/servers/filesystem/enable \
  -H "X-Admin-Token: your-token"

# 13. Remove a server
curl -X DELETE http://localhost:9000/api/servers/filesystem \
  -H "X-Admin-Token: your-token"
```

### Using with Claude Desktop

After configuring Claude Desktop (see [MCP Client Configuration](#mcp-client-configuration)):

1. **Restart Claude Desktop** to load the configuration
2. **Verify Connection** - Claude will automatically connect to OneRing
3. **Access Tools** - All tools from registered servers appear in Claude's tool list
4. **Tool Names** - Tools are prefixed with server name (e.g., `archon.list_projects`)

---

## Troubleshooting

### Container Won't Start

```bash
# Check logs
docker compose logs

# Verify .env exists
ls -la .env

# Check port availability
netstat -tuln | grep 9000

# Full debug info
make debug
```

### Health Check Failing

```bash
# Test health endpoint
curl http://localhost:9000/health

# Check application logs
docker compose logs --tail=100

# Inspect container
docker inspect onering-mcp-hub
```

### Permission Issues

```bash
# Fix data directory permissions (Docker uses UID 1001)
sudo chown -R 1001:1001 ./data

# Check current permissions
ls -la ./data
```

### Database Locked

```bash
# Stop container
docker compose stop

# Check for lock files
ls -la ./data/*.sqlite*

# Remove lock files (if safe)
rm ./data/*.sqlite-shm ./data/*.sqlite-wal

# Restart
docker compose start
```

### Rate Limit Errors

```bash
# Check rate limit status in response headers
curl -i http://localhost:9000/health

# Wait for rate limit window to reset (15 minutes)
# Or adjust limits in src/server.ts
```

### STDIO Server Troubleshooting

#### Process Won't Start

**Check command and arguments:**
```bash
# Verify command exists and is executable
which python  # or your command

# Test command manually
python ./servers/filesystem/server.py

# Check server logs
curl http://localhost:9000/api/health/servers/filesystem \
  -H "X-Admin-Token: your-token"
# Look for recentStderr in response
```

**Common Issues:**
- Command not in PATH - use absolute path
- Missing execute permissions - `chmod +x script.sh`
- Incorrect arguments format - must be valid JSON array
- Missing dependencies - ensure all runtime dependencies installed

#### Communication Errors

**Check JSON-RPC format:**
```bash
# Server must output line-delimited JSON to stdout
# Each line must be valid JSON-RPC 2.0 response

# Example valid output:
{"jsonrpc":"2.0","id":1,"result":{"success":true}}
```

**Debug stderr output:**
```bash
# Get recent stderr from health endpoint
curl http://localhost:9000/api/health/servers/your-server \
  -H "X-Admin-Token: your-token"

# Check for:
# - Python/Node errors
# - Missing imports
# - Configuration issues
# - Port conflicts
```

#### Process Crashes or Restarts

**Check health status:**
```bash
# View consecutive failures
curl http://localhost:9000/api/health/servers/your-server \
  -H "X-Admin-Token: your-token"

# If consecutiveFailures >= 3, server will be auto-disabled
```

**Check process limits:**
```bash
# Maximum 50 concurrent stdio processes
# Maximum 100 pending requests per process

# View current process status
curl http://localhost:9000/api/health/summary \
  -H "X-Admin-Token: your-token"
```

**Manual restart:**
```bash
# Disable and re-enable to force process restart
curl -X PATCH http://localhost:9000/api/servers/your-server/disable \
  -H "X-Admin-Token: your-token"

curl -X PATCH http://localhost:9000/api/servers/your-server/enable \
  -H "X-Admin-Token: your-token"
```

#### Security Validation Issues

**Environment variable rejected:**
```bash
# Dangerous variables are blocked:
# PATH, LD_PRELOAD, NODE_OPTIONS, etc.

# Only use safe application-specific variables
# Example:
{
  "env_json": "{\"API_KEY\":\"xxx\",\"LOG_LEVEL\":\"debug\"}"
}

# NOT this (will be rejected):
{
  "env_json": "{\"PATH\":\"/malicious/path\"}"
}
```

**Command validation:**
- Variable names must be alphanumeric + underscore
- Max 4096 bytes per environment value
- Must be valid JSON object

#### Debugging Tips

**Enable verbose logging:**
```json
{
  "env_json": "{\"LOG_LEVEL\":\"debug\",\"VERBOSE\":\"true\"}"
}
```

**Monitor process status:**
```bash
# Check if process is running
ps aux | grep your-server-command

# View OneRing logs
docker compose logs -f onering-mcp-hub

# Or for local development
npm run dev  # Shows all logs in console
```

**Test server independently:**
```bash
# Run stdio server manually to verify it works
echo '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}' | python ./servers/filesystem/server.py

# Should output valid JSON-RPC response
```

---

## Security Best Practices

### Production Deployment Checklist

- [ ] Generate strong `ADMIN_TOKEN` (32+ characters) - `openssl rand -hex 32`
- [ ] Generate strong `SECRETS_MASTER_PASSWORD` (48+ characters) - `openssl rand -base64 48`
- [ ] Set `NODE_ENV=production`
- [ ] Configure `ALLOWED_ORIGINS` whitelist
- [ ] Use HTTPS with reverse proxy (nginx, Traefik, Caddy)
- [ ] Enable firewall rules (allow only necessary ports)
- [ ] Run as non-root user (Docker handles this automatically)
- [ ] Regular security updates (`docker compose pull && docker compose up -d`)
- [ ] Monitor logs for suspicious activity
- [ ] Implement database backups (`make backup`)
- [ ] Back up `SECRETS_MASTER_PASSWORD` securely (cannot recover secrets without it)
- [ ] Validate stdio server commands and arguments
- [ ] Review environment variables for stdio servers
- [ ] Monitor health check alerts and auto-disable events
- [ ] Review secret access audit logs regularly

### SSRF Protection

OneRing blocks requests to:
- Private IP ranges (10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16)
- Localhost (127.0.0.0/8, ::1)
- Link-local addresses (169.254.0.0/16, fe80::/10)
- Cloud metadata endpoints (169.254.169.254)

### Rate Limiting

Default limits (configurable in source):
- **General endpoints**: 100 requests per 15 minutes
- **Authentication endpoints**: 10 requests per 15 minutes

Rate limit headers included in responses:
```
X-RateLimit-Limit: 100
X-RateLimit-Remaining: 95
X-RateLimit-Reset: 1633024800
```

### Security Headers

OneRing applies security headers via Helmet:
- Content Security Policy (CSP)
- HTTP Strict Transport Security (HSTS)
- X-Frame-Options
- X-Content-Type-Options
- X-XSS-Protection
- Referrer-Policy

### STDIO Server Security

**Command Execution:**
- No shell execution (prevents injection)
- Direct process spawning only
- Arguments passed as array (not concatenated strings)

**Environment Protection:**
- Dangerous variables automatically blocked
- Variable name validation (alphanumeric + underscore)
- Value size limits (4KB max)
- Type validation (strings only)

**Process Isolation:**
- Clean environment base (only essential system vars)
- No inherited dangerous variables
- Separate process per server
- Graceful shutdown on errors

### Secrets Management

**Encryption:**
- AES-256-GCM authenticated encryption
- PBKDF2 key derivation (100,000 iterations)
- Unique salt and IV per secret
- Master password-based encryption

**Features:**
- Encrypted storage in SQLite
- Secret substitution: `${SECRET_NAME}` → decrypted value
- Audit logging (never logs decrypted values)
- Secret rotation support
- RESTful API with admin auth

**Usage:**
```bash
# Create a secret
curl -X POST http://localhost:9000/api/secrets \
  -H "X-Admin-Token: your-token" \
  -H "Content-Type: application/json" \
  -d '{"name": "OPENAI_API_KEY", "value": "sk-..."}'

# Use in server config (auto-substituted)
curl -X POST http://localhost:9000/api/servers \
  -H "X-Admin-Token: your-token" \
  -d '{
    "name": "openai-mcp",
    "type": "stdio",
    "command": "npx",
    "args": ["-y", "@openai/mcp-server"],
    "env": {"OPENAI_API_KEY": "${OPENAI_API_KEY}"}
  }'
```

**Security Documentation:**
- See [SECRETS_SECURITY.md](SECRETS_SECURITY.md) for complete documentation
- Master password must be 32+ characters
- Back up master password securely - cannot recover without it
- Rotate secrets regularly (use audit log to track)

---

## Development

### Project Structure

```
/home/hideki/tools/docker/OneRing/
├── src/
│   ├── server.ts              # Express app entry point
│   ├── mcpHub.ts              # MCP JSON-RPC router
│   ├── registry.ts            # Server registry (CRUD)
│   ├── httpProxy.ts           # HTTP MCP proxy
│   ├── stdioProxy.ts          # STDIO MCP proxy
│   ├── healthCheck.ts         # Health monitoring system
│   ├── secrets.ts             # Secrets management (encryption/decryption)
│   ├── db.ts                  # SQLite database
│   ├── config/
│   │   └── env.ts             # Environment configuration
│   ├── middleware/
│   │   └── auth.ts            # Authentication middleware
│   ├── routes/
│   │   ├── servers.ts         # Server management routes
│   │   ├── health.ts          # Health monitoring routes
│   │   └── secrets.ts         # Secrets API routes
│   └── utils/
│       ├── security.ts        # Security utilities (SSRF, etc.)
│       └── secretsSubstitution.ts  # Secret substitution helpers
├── data/
│   └── onering.sqlite         # SQLite database
├── Dockerfile                 # Multi-stage production image
├── docker-compose.yml         # Docker orchestration
├── Makefile                   # 30+ convenience commands
├── package.json               # Node.js dependencies
├── tsconfig.json              # TypeScript configuration
├── .env.example               # Environment template
└── README.md                  # This file
```

### Development Setup

```bash
# Install dependencies
npm install

# Create development environment
cp .env.example .env
nano .env  # Set ADMIN_TOKEN

# Run in development mode (auto-reload)
npm run dev

# Build TypeScript
npm run build

# Run production build
npm start
```

### Database Schema

**Table: `servers`**
```sql
CREATE TABLE servers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT UNIQUE NOT NULL,
  type TEXT NOT NULL CHECK(type IN ('http', 'stdio')),
  url TEXT,
  command TEXT,
  args TEXT,
  env_json TEXT,
  enabled INTEGER DEFAULT 1,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
```

### Adding New Features

1. **Create Feature Branch**
   ```bash
   git checkout -b feature/my-new-feature
   ```

2. **Implement Changes**
   - Add TypeScript code in `src/`
   - Update tests if applicable
   - Update documentation

3. **Build and Test**
   ```bash
   npm run build
   npm test  # When tests are added
   ```

4. **Submit Pull Request**
   - Ensure code follows TypeScript best practices
   - Include documentation updates
   - Describe changes in PR description

---

## Docker Deployment Guide

### Quick Deploy with Docker Compose

```bash
# Build and start
docker compose up -d --build

# View logs
docker compose logs -f

# Stop
docker compose down

# Stop and remove volumes
docker compose down -v
```

### Makefile Commands

The project includes 30+ convenient commands:

```bash
# Essential
make help           # Show all commands
make build          # Build Docker image
make up             # Start containers
make down           # Stop containers
make logs           # View logs
make restart        # Restart containers
make health         # Check health

# Development
make dev            # Start in development mode
make rebuild        # Clean rebuild
make shell          # Open shell in container

# Maintenance
make backup         # Backup database
make clean          # Remove containers and images
make update         # Pull, rebuild, restart
make stats          # Resource usage

# Database
make db-shell       # SQLite shell
make db-size        # Database size
make db-backup-restore  # Restore from backup

# Troubleshooting
make debug          # Debug information
make check-ports    # Port availability
make check-env      # Validate .env
make test-health    # Test health endpoint
```

### nginx Reverse Proxy

**Production deployment with SSL:**

```nginx
server {
    listen 443 ssl http2;
    server_name onering.yourdomain.com;

    ssl_certificate /etc/letsencrypt/live/onering.yourdomain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/onering.yourdomain.com/privkey.pem;

    # SSL configuration
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers HIGH:!aNULL:!MD5;
    ssl_prefer_server_ciphers on;

    location / {
        proxy_pass http://localhost:9000;
        proxy_http_version 1.1;

        # Headers
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # Timeouts
        proxy_connect_timeout 60s;
        proxy_send_timeout 60s;
        proxy_read_timeout 60s;
    }
}

# HTTP to HTTPS redirect
server {
    listen 80;
    server_name onering.yourdomain.com;
    return 301 https://$server_name$request_uri;
}
```

### Resource Requirements

**Minimum:**
- CPU: 0.5 cores
- RAM: 256 MB
- Disk: 1 GB

**Recommended:**
- CPU: 1-2 cores
- RAM: 512 MB - 1 GB
- Disk: 5 GB (with logs and backups)

**With Multiple STDIO Servers:**
- CPU: Add 0.1-0.5 cores per stdio server
- RAM: Add 50-200 MB per stdio server
- Consider process limits (max 50 concurrent)

---

## Contributing

Contributions are welcome! Please follow these guidelines:

### How to Contribute

1. **Fork the Repository**
   ```bash
   git clone https://github.com/yourusername/onering-mcp.git
   cd onering-mcp
   ```

2. **Create Feature Branch**
   ```bash
   git checkout -b feature/amazing-feature
   ```

3. **Make Changes**
   - Follow TypeScript best practices
   - Add tests for new features
   - Update documentation

4. **Test Locally**
   ```bash
   npm run build
   npm run dev
   # Test your changes
   ```

5. **Commit Changes**
   ```bash
   git add .
   git commit -m "Add amazing feature"
   ```

6. **Push to Fork**
   ```bash
   git push origin feature/amazing-feature
   ```

7. **Open Pull Request**
   - Describe your changes
   - Reference any related issues
   - Wait for review

### Code Standards

- **TypeScript**: Use strict type checking
- **Formatting**: 2-space indentation, semicolons
- **Naming**: camelCase for variables, PascalCase for classes
- **Comments**: Document complex logic
- **Commits**: Clear, descriptive commit messages

### Testing

```bash
# Run tests (when implemented)
npm test

# Type checking
npm run build

# Manual testing
npm run dev
```

### Reporting Issues

When reporting issues, include:
- OneRing version (`package.json`)
- Node.js version (`node --version`)
- Operating system
- Server type (HTTP or STDIO)
- Steps to reproduce
- Expected vs actual behavior
- Relevant logs (including stderr for stdio servers)

---

## Roadmap

### Phase 1: MVP (Complete)
- [x] REST API for server management
- [x] Basic MCP proxy endpoint
- [x] SQLite persistence
- [x] Admin authentication
- [x] Docker support
- [x] Security features (SSRF, rate limiting)

### Phase 2: Advanced Features (Complete)
- [x] STDIO MCP server support
- [x] Process supervision for stdio servers
- [x] Automatic tool discovery and merging
- [x] Health checks for downstream servers
- [x] Auto-disable failed servers
- [x] Environment variable protection
- [x] Stderr logging and debugging

### Phase 3: UI & Integration (Planned)
- [ ] Web dashboard for server management
- [ ] Visual tool explorer
- [ ] Per-server environment editor
- [ ] Metrics and monitoring dashboard
- [ ] WebSocket MCP transport
- [ ] Advanced health check configuration UI

### Phase 4: Enterprise Features (Future)
- [ ] Multi-user support with ACLs
- [ ] PostgreSQL backend option
- [ ] Redis caching layer
- [ ] Multi-node clustering
- [ ] Advanced routing logic
- [ ] Plugin system
- [ ] Custom health check scripts
- [ ] Alerting and notifications

---

## FAQ

### Q: What is the Model Context Protocol (MCP)?
**A:** MCP is an open standard for connecting AI assistants to external tools and data sources. It enables Claude and other AI systems to interact with APIs, databases, and services in a standardized way.

### Q: Why use OneRing instead of connecting to MCP servers directly?
**A:** OneRing simplifies management by providing a single endpoint for all MCP servers. You can add/remove servers without reconfiguring clients, avoid tool name collisions with automatic prefixing, and get centralized security and monitoring.

### Q: What's the difference between HTTP and STDIO servers?
**A:**
- **HTTP servers** are remote servers accessible via HTTP/HTTPS. They run independently and OneRing just proxies requests.
- **STDIO servers** are local processes that OneRing spawns and manages. They communicate via stdin/stdout and are automatically supervised.

### Q: How do I secure OneRing in production?
**A:** Use a strong `ADMIN_TOKEN`, enable `ALLOWED_ORIGINS`, deploy behind HTTPS reverse proxy, keep software updated, and follow the [Security Best Practices](#security-best-practices) checklist. For stdio servers, review commands and environment variables carefully.

### Q: Can I run multiple OneRing instances?
**A:** Yes, but they will have independent server registries. Multi-node clustering with shared state is planned for Phase 4.

### Q: What happens if a downstream MCP server is offline?
**A:** OneRing's health check system detects failures. After 3 consecutive failures (configurable), the server is automatically disabled. HTTP tools return errors; stdio processes are automatically restarted.

### Q: How do I back up my server registry?
**A:** The registry is stored in `./data/onering.sqlite`. Use `make backup` or manually copy the file. Backups are stored in `./data/backups/`.

### Q: Can I use OneRing with MCP clients other than Claude?
**A:** Yes! OneRing implements the standard MCP protocol and works with any MCP-compatible client.

### Q: How many STDIO servers can I run?
**A:** Default limit is 50 concurrent processes. Each process can have up to 100 pending requests. These limits are configurable in `src/stdioProxy.ts`.

### Q: My STDIO server keeps crashing, what should I do?
**A:**
1. Check stderr output via health API: `/api/health/servers/:name`
2. Test the command manually outside OneRing
3. Verify all dependencies are installed
4. Check environment variables are correct
5. Enable debug logging in your server
6. Review OneRing logs for startup errors

---

## Testing

OneRing includes a comprehensive test suite covering security features, health monitoring, and core functionality.

### Running Tests

```bash
# Run all tests
npm test

# Run with coverage report
npm run test:coverage

# Run in watch mode (for development)
npm run test:watch
```

### Test Coverage

The test suite includes:

**Security Tests** (`tests/stdioProxy.unit.test.ts`):
- Environment variable validation (blocking dangerous vars like `PATH`, `LD_PRELOAD`)
- Command argument validation (preventing injection via `-e`, `--eval`, etc.)
- Process limits enforcement (MAX_PROCESSES, MAX_PENDING_REQUESTS)
- Server configuration validation
- JSON-RPC request/response structure
- Error handling and sanitization

**Health Check Tests** (`tests/healthCheck.test.ts`):
- HTTP and STDIO server health monitoring
- Consecutive failure tracking
- Auto-disable on repeated failures
- Server recovery detection
- Event emitter safety and error handling
- Memory management (cleanup of stale entries)
- Configuration updates

### Test Results

```
Test Suites: 2 passed
Tests:       41 passed
Time:        ~0.8s
```

All critical security features are validated:
✅ Environment variable protection
✅ Command injection prevention
✅ Resource exhaustion limits
✅ Health monitoring and recovery
✅ Error handling and logging

### Adding New Tests

When adding new features:
1. Add unit tests in `tests/` directory
2. Mock external dependencies
3. Test both success and failure paths
4. Validate security implications
5. Run `npm test` to verify

---

## License

**ISC License**

Copyright (c) 2025 OneRing MCP Contributors

Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

---

## Acknowledgments

- [Model Context Protocol](https://modelcontextprotocol.io) - The open standard for AI-tool integration
- [Anthropic](https://anthropic.com) - For Claude and MCP innovation
- [Express.js](https://expressjs.com) - Fast, unopinionated web framework
- [better-sqlite3](https://github.com/WiseLibs/better-sqlite3) - Fast SQLite library for Node.js

---

## Support

### Documentation
- [DOCKER_README.md](DOCKER_README.md) - Comprehensive Docker deployment guide
- [DOCKER_DEPLOYMENT.md](DOCKER_DEPLOYMENT.md) - Production deployment instructions
- [.env.example](.env.example) - Environment configuration template

### Community
- **Issues**: [GitHub Issues](https://github.com/yourusername/onering-mcp/issues)
- **Discussions**: [GitHub Discussions](https://github.com/yourusername/onering-mcp/discussions)
- **MCP Documentation**: [https://modelcontextprotocol.io](https://modelcontextprotocol.io)

### Quick Help Commands
```bash
make help           # Show all available commands
make debug          # Display debug information
make test-health    # Test health endpoint
docker compose logs -f  # View live logs
```

---

**Created:** 2025-10-05
**Version:** 1.0.0
**Node.js:** 22+
**Docker:** 20.10+
**Docker Compose:** 2.0+

---

<p align="center">
  <strong>One MCP to rule them all 🔥</strong>
</p>
