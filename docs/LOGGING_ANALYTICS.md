# Logging and Analytics System

## Overview

OneRing MCP Hub includes a comprehensive request/response logging and analytics system that tracks all MCP requests, providing detailed insights into server performance, tool usage, and error patterns.

## Features

- **Automatic Request Logging**: All MCP requests are automatically logged with minimal performance overhead
- **Batch Processing**: Logs are batched and written asynchronously for optimal performance
- **Automatic Retention**: Old logs are automatically cleaned up (default: 7 days)
- **Real-time Streaming**: Server-Sent Events (SSE) for real-time log monitoring
- **Comprehensive Analytics**: Summary statistics, per-server metrics, tool usage, and error trends
- **CSV Export**: Export logs for external analysis
- **Admin Protected**: All endpoints require admin authentication

## Architecture

### Components

1. **LogManager** (`src/logging.ts`)
   - Singleton pattern for centralized log management
   - Batch insertion with configurable batch size (default: 50)
   - Automatic flush every 5 seconds
   - Configurable retention policy

2. **Request Logger Middleware** (`src/middleware/requestLogger.ts`)
   - Captures MCP requests and responses
   - Extracts server name, tool name, execution time, and error details
   - Non-blocking async logging

3. **Analytics API** (`src/routes/analytics.ts`)
   - Summary statistics endpoint
   - Per-server performance metrics
   - Tool usage statistics
   - Error rate trends
   - Manual cleanup trigger

4. **Logs API** (`src/routes/logs.ts`)
   - Paginated log viewing
   - Real-time SSE streaming
   - CSV export
   - Individual log retrieval

## Database Schema

```sql
CREATE TABLE request_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id TEXT NOT NULL,
  timestamp TEXT NOT NULL,
  server_name TEXT NOT NULL,
  method TEXT NOT NULL,
  tool_name TEXT,
  execution_time_ms INTEGER NOT NULL,
  success INTEGER NOT NULL,
  error_code INTEGER,
  error_message TEXT,
  request_size INTEGER NOT NULL,
  response_size INTEGER NOT NULL,
  client_ip TEXT
);

-- Indexes for efficient queries
CREATE INDEX idx_request_logs_timestamp ON request_logs(timestamp DESC);
CREATE INDEX idx_request_logs_server ON request_logs(server_name, timestamp DESC);
CREATE INDEX idx_request_logs_success ON request_logs(success, timestamp DESC);
CREATE INDEX idx_request_logs_method ON request_logs(method, timestamp DESC);
CREATE INDEX idx_request_logs_tool ON request_logs(tool_name, timestamp DESC) WHERE tool_name IS NOT NULL;

-- Automatic cleanup trigger (7 days retention)
CREATE TRIGGER cleanup_old_request_logs
AFTER INSERT ON request_logs
BEGIN
  DELETE FROM request_logs WHERE timestamp < datetime('now', '-7 days');
END;
```

## API Endpoints

All endpoints require the `X-Admin-Token` header for authentication.

### Analytics Endpoints

#### GET /api/analytics/summary

Get overall analytics summary.

**Query Parameters:**
- `start_date` (optional): ISO 8601 date string
- `end_date` (optional): ISO 8601 date string

**Response:**
```json
{
  "success": true,
  "data": {
    "total_requests": 1234,
    "successful_requests": 1200,
    "failed_requests": 34,
    "avg_execution_time_ms": 145,
    "total_data_transferred_bytes": 5242880,
    "unique_servers": 5,
    "unique_tools": 23,
    "period_start": "2025-10-01T00:00:00.000Z",
    "period_end": "2025-10-06T14:38:00.000Z"
  },
  "filters": {
    "start_date": null,
    "end_date": null
  }
}
```

#### GET /api/analytics/servers

Get metrics for all servers.

**Query Parameters:**
- `start_date` (optional): ISO 8601 date string
- `end_date` (optional): ISO 8601 date string

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "server_name": "archon",
      "total_requests": 450,
      "successful_requests": 445,
      "failed_requests": 5,
      "avg_execution_time_ms": 120,
      "total_request_size": 102400,
      "total_response_size": 512000,
      "error_rate": 1.11
    }
  ],
  "count": 5
}
```

#### GET /api/analytics/servers/:name

Get metrics for a specific server.

**Path Parameters:**
- `name`: Server name

**Query Parameters:**
- `start_date` (optional): ISO 8601 date string
- `end_date` (optional): ISO 8601 date string

#### GET /api/analytics/tools

Get most used tools.

**Query Parameters:**
- `start_date` (optional): ISO 8601 date string
- `end_date` (optional): ISO 8601 date string
- `limit` (optional): Number of tools to return (default: 20, max: 100)

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "tool_name": "archon.find_tasks",
      "server_name": "archon",
      "call_count": 156,
      "success_count": 155,
      "failure_count": 1,
      "avg_execution_time_ms": 98
    }
  ],
  "count": 20
}
```

#### GET /api/analytics/errors

Get error rate trends over time.

**Query Parameters:**
- `days` (optional): Number of days to look back (default: 7, max: 90)

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "date": "2025-10-06",
      "total_requests": 234,
      "failed_requests": 12,
      "error_rate": 5.13,
      "most_common_error": "Server timeout"
    }
  ],
  "count": 7
}
```

#### GET /api/analytics/performance

Get performance metrics with execution time statistics.

**Query Parameters:**
- `server_name` (optional): Filter by server
- `start_date` (optional): ISO 8601 date string
- `end_date` (optional): ISO 8601 date string

#### DELETE /api/analytics/cleanup

Manually trigger cleanup of old logs.

**Query Parameters:**
- `retention_days` (optional): Number of days to keep

**Response:**
```json
{
  "success": true,
  "message": "Log cleanup completed",
  "deleted_count": 1523,
  "retention_days": 7
}
```

### Logs Endpoints

#### GET /api/logs

Get paginated logs with filtering.

**Query Parameters:**
- `server_name` (optional): Filter by server
- `method` (optional): Filter by method
- `success` (optional): Filter by success status (true/false)
- `start_date` (optional): ISO 8601 date string
- `end_date` (optional): ISO 8601 date string
- `page` (optional): Page number (default: 1)
- `limit` (optional): Items per page (default: 50, max: 500)

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "id": 12345,
      "request_id": "550e8400-e29b-41d4-a716-446655440000",
      "timestamp": "2025-10-06T14:30:00.000Z",
      "server_name": "archon",
      "method": "tools/call",
      "tool_name": "archon.find_tasks",
      "execution_time_ms": 145,
      "success": 1,
      "error_code": null,
      "error_message": null,
      "request_size": 256,
      "response_size": 1024,
      "client_ip": "192.168.1.100"
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 50,
    "total_count": 1234,
    "total_pages": 25,
    "has_next": true,
    "has_prev": false
  },
  "filters": {
    "server_name": null,
    "method": null,
    "success": null,
    "start_date": null,
    "end_date": null
  }
}
```

#### GET /api/logs/stream

Real-time log streaming using Server-Sent Events (SSE).

**Query Parameters:**
- `server_name` (optional): Filter by server
- `method` (optional): Filter by method
- `success` (optional): Filter by success status (true/false)

**SSE Events:**
- `connected`: Initial connection event
- `initial`: Recent logs sent on connection
- `log`: New log entry
- `heartbeat`: Keep-alive heartbeat (every 30 seconds)

**Example (curl):**
```bash
curl -N -H "X-Admin-Token: your-token" \
  "http://localhost:9000/api/logs/stream?server_name=archon"
```

**Example (JavaScript):**
```javascript
const eventSource = new EventSource('/api/logs/stream?server_name=archon', {
  headers: { 'X-Admin-Token': 'your-token' }
});

eventSource.addEventListener('log', (event) => {
  const log = JSON.parse(event.data);
  console.log('New log:', log);
});

eventSource.addEventListener('heartbeat', (event) => {
  console.log('Heartbeat:', event.data);
});
```

#### GET /api/logs/:id

Get a specific log entry by ID.

**Path Parameters:**
- `id`: Log entry ID

#### GET /api/logs/export/csv

Export logs as CSV file.

**Query Parameters:** Same as GET /api/logs (except page)
- `limit` (optional): Max records (default: 1000, max: 10000)

**Response:** CSV file download

## Usage Examples

### Get Overall Statistics

```bash
curl -H "X-Admin-Token: your-token" \
  "http://localhost:9000/api/analytics/summary"
```

### Get Statistics for Last 24 Hours

```bash
START_DATE=$(date -u -d '24 hours ago' +%Y-%m-%dT%H:%M:%S.000Z)
END_DATE=$(date -u +%Y-%m-%dT%H:%M:%S.000Z)

curl -H "X-Admin-Token: your-token" \
  "http://localhost:9000/api/analytics/summary?start_date=${START_DATE}&end_date=${END_DATE}"
```

### Get Server-Specific Metrics

```bash
curl -H "X-Admin-Token: your-token" \
  "http://localhost:9000/api/analytics/servers/archon"
```

### Get Most Used Tools

```bash
curl -H "X-Admin-Token: your-token" \
  "http://localhost:9000/api/analytics/tools?limit=10"
```

### View Recent Errors

```bash
curl -H "X-Admin-Token: your-token" \
  "http://localhost:9000/api/logs?success=false&limit=20"
```

### Export Logs to CSV

```bash
curl -H "X-Admin-Token: your-token" \
  "http://localhost:9000/api/logs/export/csv?limit=5000" \
  -o logs.csv
```

### Stream Real-time Logs

```bash
curl -N -H "X-Admin-Token: your-token" \
  "http://localhost:9000/api/logs/stream"
```

## Performance Considerations

### Batch Processing

Logs are batched with a default size of 50 entries and flushed every 5 seconds. This significantly reduces database write operations.

```typescript
// Default configuration
batchSize: 50
flushInterval: 5000ms (5 seconds)
```

### Async Logging

Logging is performed asynchronously using `setImmediate()` to ensure zero blocking of the main request/response cycle.

### Database Indexes

Multiple indexes are created to optimize query performance:
- Timestamp (for time-range queries)
- Server name + timestamp (for server-specific queries)
- Success status + timestamp (for error filtering)
- Method + timestamp (for method filtering)
- Tool name + timestamp (for tool-specific queries)

### Automatic Cleanup

A database trigger automatically deletes logs older than 7 days on each insert, preventing unbounded growth.

## Configuration

### Retention Period

The default retention period is 7 days. To manually clean up with a different retention:

```bash
curl -X DELETE -H "X-Admin-Token: your-token" \
  "http://localhost:9000/api/analytics/cleanup?retention_days=30"
```

### Batch Size and Flush Interval

These are configured in the LogManager constructor in `src/logging.ts`:

```typescript
private batchSize = 50;
private flushInterval = 5000; // 5 seconds
```

## Monitoring and Troubleshooting

### Check Log Manager Status

The log manager automatically initializes on server startup. Check the console for:

```
[Server] Log manager initialized
```

### Monitor Batch Flushes

Each batch flush is logged:

```
[LogManager] Flushed 50 log entries
```

### Error Handling

If logging fails, errors are logged but do not interrupt request processing:

```
[RequestLogger] Failed to log request: <error>
[LogManager] Error flushing logs: <error>
```

### Graceful Shutdown

On server shutdown (SIGINT/SIGTERM), the log manager flushes remaining logs:

```
[LogManager] Shutdown complete
```

## Security

- All analytics and logs endpoints require admin authentication via `X-Admin-Token`
- Client IP addresses are logged for audit purposes
- Error messages are sanitized before storage
- Rate limiting is applied to all API endpoints

## Best Practices

1. **Regular Monitoring**: Check analytics daily to identify performance issues
2. **Error Tracking**: Monitor error trends to catch issues early
3. **Capacity Planning**: Use server metrics to plan for scaling
4. **Tool Optimization**: Identify frequently used tools for optimization
5. **Retention Policy**: Adjust retention based on compliance requirements
6. **Export Regularly**: Export logs for long-term archival if needed

## Troubleshooting

### High Database Size

If the database grows too large:
1. Check if automatic cleanup is working
2. Manually trigger cleanup with shorter retention
3. Consider adjusting the default retention period

### Missing Logs

If logs are not appearing:
1. Check log manager initialization in server console
2. Verify database write permissions
3. Check for error messages in console
4. Ensure batch flush is occurring

### SSE Stream Disconnects

If the SSE stream disconnects frequently:
1. Check network timeout settings
2. Verify heartbeat messages are being received
3. Check for proxy/load balancer timeout settings

## Future Enhancements

Potential improvements for future versions:
- Percentile-based performance metrics (p50, p95, p99)
- Alert configuration for error thresholds
- Custom retention policies per server
- Log aggregation and sampling for high-volume scenarios
- Integration with external monitoring systems (Prometheus, Grafana)
- Dashboard UI for visualizing analytics
