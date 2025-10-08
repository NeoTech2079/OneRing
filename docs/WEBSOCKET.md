# WebSocket Real-Time Updates

OneRing MCP Hub provides WebSocket support for real-time event streaming. This allows clients to receive instant notifications when servers are added/updated/deleted, health status changes, or new logs are generated.

## Table of Contents

- [Overview](#overview)
- [Connection](#connection)
- [Authentication](#authentication)
- [Event Types](#event-types)
- [Client Examples](#client-examples)
- [Security](#security)
- [Configuration](#configuration)
- [Rate Limiting](#rate-limiting)
- [Troubleshooting](#troubleshooting)

## Overview

The WebSocket server provides real-time updates for:

- **Server Events**: Added, updated, deleted, enabled, disabled
- **Health Updates**: Real-time health check results (every 30-60s)
- **Tool Registration**: When MCP servers add/remove tools (future)
- **Request Logs**: Stream new log entries as they happen

### Features

- Message-based authentication (secure, no tokens in URLs)
- Automatic heartbeat/ping-pong mechanism
- Per-IP connection limits
- Exponential backoff reconnection
- Graceful shutdown support

## Connection

### WebSocket Endpoint

```
ws://localhost:9000/ws
```

Or for secure connections:

```
wss://your-domain.com/ws
```

### Connection Flow

```mermaid
sequenceDiagram
    Client->>Server: Connect to ws://localhost:9000/ws
    Server->>Client: Connection established
    Client->>Server: {"type": "auth", "token": "YOUR_ADMIN_TOKEN"}
    Server->>Client: {"type": "auth:success", "message": "..."}
    Server->>Client: Event broadcasts...
    Client->>Server: {"type": "ping"} (every 30s)
    Server->>Client: {"type": "pong", "timestamp": "..."}
```

## Authentication

**IMPORTANT**: Authentication happens via WebSocket messages, NOT query parameters. This follows security best practices.

### Authentication Message

After connecting, send an authentication message within 5 seconds:

```javascript
{
  "type": "auth",
  "token": "your-admin-token-here"
}
```

### Success Response

```javascript
{
  "type": "auth:success",
  "message": "Authentication successful"
}
```

### Failure Response

If authentication fails, the connection will be closed with code `1008`:

```javascript
{
  "type": "error",
  "message": "Authentication failed"
}
```

### Timeout

If you don't authenticate within **5 seconds**, the connection will be closed automatically.

## Event Types

All events follow this structure:

```typescript
{
  "type": string,        // Event type (see below)
  "timestamp": string,   // ISO 8601 timestamp
  "data": any           // Event-specific data
}
```

### Server Events

#### `server:added`

Triggered when a new server is registered.

```json
{
  "type": "server:added",
  "timestamp": "2025-10-07T12:34:56.789Z",
  "data": {
    "name": "archon",
    "type": "http",
    "url": "http://localhost:8080",
    "enabled": true,
    "created_at": "2025-10-07T12:34:56.789Z",
    "updated_at": "2025-10-07T12:34:56.789Z"
  }
}
```

#### `server:updated`

Triggered when a server configuration is updated.

```json
{
  "type": "server:updated",
  "timestamp": "2025-10-07T12:35:00.000Z",
  "data": {
    "name": "archon",
    "type": "http",
    "url": "http://localhost:8080",
    "enabled": true,
    "updated_at": "2025-10-07T12:35:00.000Z"
  }
}
```

#### `server:deleted`

Triggered when a server is removed.

```json
{
  "type": "server:deleted",
  "timestamp": "2025-10-07T12:36:00.000Z",
  "data": {
    "name": "archon"
  }
}
```

#### `server:enabled` / `server:disabled`

Triggered when a server is enabled or disabled.

```json
{
  "type": "server:enabled",
  "timestamp": "2025-10-07T12:37:00.000Z",
  "data": {
    "name": "archon",
    "enabled": true
  }
}
```

### Health Events

#### `health:update`

Triggered every 30-60 seconds for each enabled server.

```json
{
  "type": "health:update",
  "timestamp": "2025-10-07T12:38:00.000Z",
  "data": {
    "serverName": "archon",
    "type": "http",
    "healthy": true,
    "lastCheck": "2025-10-07T12:38:00.000Z",
    "consecutiveFailures": 0,
    "metadata": {
      "serverInfo": {
        "name": "Archon MCP Server",
        "version": "1.0.0"
      }
    }
  }
}
```

**Unhealthy Example:**

```json
{
  "type": "health:update",
  "timestamp": "2025-10-07T12:39:00.000Z",
  "data": {
    "serverName": "broken-server",
    "type": "http",
    "healthy": false,
    "lastCheck": "2025-10-07T12:39:00.000Z",
    "consecutiveFailures": 3,
    "lastError": "Connection timeout after 10000ms"
  }
}
```

### Log Events

#### `log:new`

Triggered when a new request log is created.

```json
{
  "type": "log:new",
  "timestamp": "2025-10-07T12:40:00.000Z",
  "data": {
    "request_id": "550e8400-e29b-41d4-a716-446655440000",
    "timestamp": "2025-10-07T12:40:00.000Z",
    "server_name": "archon",
    "method": "tools/list",
    "tool_name": null,
    "execution_time_ms": 45,
    "success": true,
    "request_size": 256,
    "response_size": 1024,
    "client_ip": "192.168.1.100"
  }
}
```

### Tool Events (Future)

#### `tool:registered` / `tool:unregistered`

These events will be implemented in future versions when dynamic tool registration is supported.

## Client Examples

### Browser (JavaScript)

See `examples/websocket-client.html` for a complete browser implementation.

**Basic Example:**

```javascript
const ws = new WebSocket('ws://localhost:9000/ws');

ws.onopen = () => {
  console.log('Connected');

  // Authenticate
  ws.send(JSON.stringify({
    type: 'auth',
    token: 'your-admin-token'
  }));
};

ws.onmessage = (event) => {
  const message = JSON.parse(event.data);

  switch (message.type) {
    case 'auth:success':
      console.log('Authenticated!');
      break;

    case 'server:added':
      console.log('Server added:', message.data.name);
      break;

    case 'health:update':
      console.log('Health update:', message.data.serverName, message.data.healthy);
      break;

    case 'log:new':
      console.log('New log:', message.data);
      break;
  }
};

ws.onerror = (error) => {
  console.error('WebSocket error:', error);
};

ws.onclose = (event) => {
  console.log('Disconnected:', event.code);
};
```

### Node.js (TypeScript)

See `examples/websocket-client.ts` for a complete implementation with reconnection logic.

**Basic Example:**

```typescript
import WebSocket from 'ws';

const ws = new WebSocket('ws://localhost:9000/ws');

ws.on('open', () => {
  console.log('Connected');

  // Authenticate
  ws.send(JSON.stringify({
    type: 'auth',
    token: process.env.ADMIN_TOKEN
  }));
});

ws.on('message', (data: WebSocket.Data) => {
  const message = JSON.parse(data.toString());

  if (message.type === 'auth:success') {
    console.log('Authenticated successfully');
  } else if (message.type === 'server:added') {
    console.log('Server added:', message.data);
  } else if (message.type === 'health:update') {
    console.log('Health update:', message.data);
  }
});
```

### Python

```python
import websockets
import json
import asyncio

async def connect():
    uri = "ws://localhost:9000/ws"

    async with websockets.connect(uri) as websocket:
        # Authenticate
        await websocket.send(json.dumps({
            "type": "auth",
            "token": "your-admin-token"
        }))

        # Receive messages
        async for message in websocket:
            data = json.loads(message)

            if data["type"] == "auth:success":
                print("Authenticated!")
            elif data["type"] == "server:added":
                print(f"Server added: {data['data']['name']}")
            elif data["type"] == "health:update":
                print(f"Health: {data['data']['serverName']} - {data['data']['healthy']}")

asyncio.run(connect())
```

## Security

### Authentication Security

**DO NOT** pass tokens in URL query parameters:

```javascript
// ❌ WRONG - Token exposed in logs
ws = new WebSocket('ws://localhost:9000/ws?token=SECRET');

// ✅ CORRECT - Token sent via message
ws = new WebSocket('ws://localhost:9000/ws');
ws.send(JSON.stringify({ type: 'auth', token: 'SECRET' }));
```

### Connection Limits

- **Per-IP Limit**: Maximum 10 concurrent connections per IP (configurable)
- **Authentication Timeout**: 5 seconds to authenticate or connection closes
- **Unauthenticated Access**: Only authenticated clients receive broadcasts

### Heartbeat Mechanism

The server automatically pings clients every 30 seconds. Clients that don't respond to pings are terminated.

**Manual Ping (Optional):**

```javascript
// Send application-level ping
ws.send(JSON.stringify({ type: 'ping' }));

// Server responds with
{
  "type": "pong",
  "timestamp": "2025-10-07T12:45:00.000Z"
}
```

## Configuration

### Environment Variables

```bash
# Maximum WebSocket connections per IP (default: 10)
WS_MAX_CONNECTIONS_PER_IP=10

# Heartbeat interval in milliseconds (default: 30000)
WS_HEARTBEAT_INTERVAL=30000
```

### Programmatic Configuration

When initializing the WebSocket server:

```typescript
initializeWebSocket(httpServer, {
  adminToken: config.adminToken,
  maxConnectionsPerIP: 10,
  authTimeoutMs: 5000,
  heartbeatIntervalMs: 30000,
  heartbeatTimeoutMs: 35000,
});
```

## Rate Limiting

### Connection Limits

- **Per-IP Concurrent Connections**: 10 (default)
- **Global Connection Limit**: Unlimited (but bound by system resources)

### Message Rate Limits

WebSocket messages are not rate-limited once authenticated, but very high message rates may trigger OS-level throttling.

## Troubleshooting

### Connection Closes Immediately

**Problem**: Connection closes with code `1008` immediately.

**Solution**: Check that you're sending the authentication message within 5 seconds:

```javascript
ws.onopen = () => {
  // MUST send auth within 5 seconds
  ws.send(JSON.stringify({ type: 'auth', token: 'YOUR_TOKEN' }));
};
```

### "Connection limit exceeded"

**Problem**: Cannot establish new connection.

**Solution**: You have too many connections from the same IP. Close unused connections or increase the limit:

```bash
WS_MAX_CONNECTIONS_PER_IP=20
```

### Not Receiving Events

**Problem**: Connected and authenticated but not receiving events.

**Checklist**:
1. Verify authentication succeeded (received `auth:success`)
2. Check that servers are registered and enabled
3. Verify health checks are running
4. Test with a manual server addition:
   ```bash
   curl -X POST http://localhost:9000/api/servers \
     -H "X-Admin-Token: YOUR_TOKEN" \
     -H "Content-Type: application/json" \
     -d '{"name": "test", "type": "http", "url": "http://example.com"}'
   ```

### Reconnection Issues

**Problem**: Client doesn't reconnect after disconnect.

**Solution**: Implement exponential backoff:

```javascript
let reconnectDelay = 1000;
const maxDelay = 30000;

function reconnect() {
  setTimeout(() => {
    connect();
    reconnectDelay = Math.min(reconnectDelay * 2, maxDelay);
  }, reconnectDelay);
}

ws.onclose = () => {
  console.log('Disconnected, reconnecting...');
  reconnect();
};

ws.onopen = () => {
  reconnectDelay = 1000; // Reset on successful connection
};
```

## Best Practices

### 1. Always Authenticate Immediately

```javascript
ws.onopen = () => {
  // Send auth as first message
  ws.send(JSON.stringify({
    type: 'auth',
    token: process.env.ADMIN_TOKEN
  }));
};
```

### 2. Implement Reconnection Logic

Use exponential backoff to avoid hammering the server:

```javascript
const backoff = new ExponentialBackoff({
  min: 1000,
  max: 30000,
  factor: 2
});
```

### 3. Handle All Event Types

```javascript
ws.onmessage = (event) => {
  const msg = JSON.parse(event.data);

  switch (msg.type) {
    case 'auth:success':
    case 'error':
    case 'server:added':
    case 'server:updated':
    case 'server:deleted':
    case 'health:update':
    case 'log:new':
      // Handle each type
      break;
    default:
      console.warn('Unknown event type:', msg.type);
  }
};
```

### 4. Store Token Securely

**Browser:**
```javascript
// Use sessionStorage (not localStorage for production)
sessionStorage.setItem('adminToken', token);
```

**Node.js:**
```javascript
// Use environment variables
const token = process.env.ADMIN_TOKEN;
```

### 5. Monitor Connection Health

```javascript
setInterval(() => {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'ping' }));
  } else {
    console.warn('WebSocket not open:', ws.readyState);
  }
}, 30000);
```

## Performance Considerations

### Broadcasting to Many Clients

The WebSocket server is optimized for broadcasting to 100+ concurrent clients:

- Events are serialized once and sent to all clients
- Failed sends don't block other clients
- Automatic cleanup of dead connections

### Memory Usage

- Each connection uses approximately 50KB of memory
- Default limit of 10 connections per IP = ~500KB per IP
- 100 concurrent clients = ~5MB memory usage

### Network Bandwidth

- Server events: ~500 bytes per event
- Health updates: ~300 bytes per update (every 30-60s per server)
- Log events: ~200 bytes per log entry

**Example**: 10 servers with 1000 requests/day:
- Health updates: 10 servers × 1440 updates/day = 4.2MB/day
- Log events: 1000 logs × 200 bytes = 195KB/day
- **Total**: ~4.4MB/day per client

## API Reference

### WebSocket URL

```
ws://localhost:9000/ws
```

### Message Types (Client → Server)

| Type | Description | Payload |
|------|-------------|---------|
| `auth` | Authenticate connection | `{ type: "auth", token: string }` |
| `ping` | Manual heartbeat | `{ type: "ping" }` |

### Event Types (Server → Client)

| Type | Description | Data Schema |
|------|-------------|-------------|
| `auth:success` | Authentication succeeded | `{ type, message }` |
| `error` | Error message | `{ type, message }` |
| `pong` | Heartbeat response | `{ type, timestamp }` |
| `server:added` | Server registered | `{ type, timestamp, data: MCPServer }` |
| `server:updated` | Server updated | `{ type, timestamp, data: MCPServer }` |
| `server:deleted` | Server removed | `{ type, timestamp, data: { name } }` |
| `server:enabled` | Server enabled | `{ type, timestamp, data: MCPServer }` |
| `server:disabled` | Server disabled | `{ type, timestamp, data: MCPServer }` |
| `health:update` | Health check result | `{ type, timestamp, data: HealthStatus }` |
| `log:new` | New request log | `{ type, timestamp, data: LogEntry }` |

### Close Codes

| Code | Reason |
|------|--------|
| `1000` | Normal closure |
| `1001` | Server shutting down |
| `1008` | Authentication failed/timeout |

## Examples

See the `/examples` directory for complete implementations:

- **`websocket-client.html`** - Browser client with UI
- **`websocket-client.ts`** - Node.js client with reconnection

## Related Documentation

- [API Documentation](./API.md)
- [Security Audit](../dashboard/SECURITY_AUDIT.md)
- [Docker Deployment](../DOCKER_README.md)
