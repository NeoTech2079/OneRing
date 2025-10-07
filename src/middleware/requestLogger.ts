import { Request, Response, NextFunction } from 'express';
import { getLogManager } from '../logging';

/**
 * Calculate size of JSON object in bytes
 */
function getJsonSize(obj: any): number {
  try {
    return Buffer.byteLength(JSON.stringify(obj), 'utf8');
  } catch {
    return 0;
  }
}

/**
 * Extract server name from tool name (format: "server.tool")
 */
function extractServerName(toolName: string): string {
  const parts = toolName.split('.');
  return parts.length >= 2 ? parts[0] : 'unknown';
}

/**
 * Express middleware to log MCP requests and responses
 */
export function mcpRequestLogger(req: Request, res: Response, next: NextFunction): void {
  const startTime = Date.now();
  const requestBody = req.body;
  const requestSize = getJsonSize(requestBody);
  const clientIp = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
                   req.socket.remoteAddress ||
                   'unknown';

  // Store original json method
  const originalJson = res.json.bind(res);

  // Override res.json to capture response
  res.json = function (body: any): Response {
    const executionTime = Date.now() - startTime;
    const responseSize = getJsonSize(body);

    // Extract request details
    const method = requestBody?.method || 'unknown';
    let serverName = 'hub'; // Default to hub for general methods
    let toolName: string | undefined;
    let success = true;
    let errorCode: number | undefined;
    let errorMessage: string | undefined;

    // For tools/call, extract server and tool name
    if (method === 'tools/call' && requestBody?.params?.name) {
      toolName = requestBody.params.name as string;
      serverName = extractServerName(toolName);
    }

    // Check if response indicates error
    if (body?.error) {
      success = false;
      errorCode = body.error.code;
      errorMessage = body.error.message;
    }

    // Log asynchronously (non-blocking)
    setImmediate(() => {
      try {
        const logManager = getLogManager();
        logManager.logRequest({
          server_name: serverName,
          method,
          tool_name: toolName,
          execution_time_ms: executionTime,
          success,
          error_code: errorCode,
          error_message: errorMessage,
          request_size: requestSize,
          response_size: responseSize,
          client_ip: clientIp,
        }).catch(err => {
          console.error('[RequestLogger] Failed to log request:', err);
        });
      } catch (err) {
        console.error('[RequestLogger] Failed to get log manager:', err);
      }
    });

    // Call original json method
    return originalJson(body);
  };

  next();
}

/**
 * General request logger for non-MCP endpoints (optional)
 */
export function generalRequestLogger(req: Request, res: Response, next: NextFunction): void {
  const startTime = Date.now();

  // Log after response is sent
  res.on('finish', () => {
    const executionTime = Date.now() - startTime;
    const method = req.method;
    const path = req.path;
    const statusCode = res.statusCode;

    console.log(
      `[${new Date().toISOString()}] ${method} ${path} - ${statusCode} - ${executionTime}ms`
    );

    // For API endpoints (non-MCP), could log to a separate table if needed
    // This is optional and can be expanded based on requirements
  });

  next();
}
