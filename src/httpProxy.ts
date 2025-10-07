import { MCPServer } from './db';

export interface JSONRPCRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: any;
}

export interface JSONRPCResponse {
  jsonrpc: '2.0';
  id?: string | number | null;
  result?: any;
  error?: {
    code: number;
    message: string;
    data?: any;
  };
}

export interface ProxyOptions {
  timeout?: number; // in milliseconds
}

const DEFAULT_TIMEOUT = 30000; // 30 seconds

export async function proxyHttpRequest(
  server: MCPServer,
  request: JSONRPCRequest,
  options?: ProxyOptions
): Promise<JSONRPCResponse> {
  if (!server.url) {
    throw new Error(`Server "${server.name}" has no URL configured`);
  }

  const timeout = options?.timeout || DEFAULT_TIMEOUT;

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);

    const response = await fetch(server.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(request),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      return {
        jsonrpc: '2.0',
        id: request.id,
        error: {
          code: -32603,
          message: `HTTP error ${response.status}: ${response.statusText}`,
          data: {
            server: server.name,
            status: response.status,
            statusText: response.statusText,
          },
        },
      };
    }

    const contentType = response.headers.get('content-type');
    if (!contentType || !contentType.includes('application/json')) {
      return {
        jsonrpc: '2.0',
        id: request.id,
        error: {
          code: -32603,
          message: 'Invalid response: expected JSON content-type',
          data: {
            server: server.name,
            contentType,
          },
        },
      };
    }

    const jsonResponse = await response.json() as JSONRPCResponse;

    // Validate JSON-RPC response format
    if (!jsonResponse.jsonrpc || jsonResponse.jsonrpc !== '2.0') {
      return {
        jsonrpc: '2.0',
        id: request.id,
        error: {
          code: -32603,
          message: 'Invalid JSON-RPC response format',
          data: {
            server: server.name,
          },
        },
      };
    }

    return jsonResponse;
  } catch (error: any) {
    // Handle timeout
    if (error.name === 'AbortError') {
      return {
        jsonrpc: '2.0',
        id: request.id,
        error: {
          code: -32603,
          message: `Request timeout after ${timeout}ms`,
          data: {
            server: server.name,
            timeout,
          },
        },
      };
    }

    // Handle network errors
    return {
      jsonrpc: '2.0',
      id: request.id,
      error: {
        code: -32603,
        message: `Network error: ${error.message}`,
        data: {
          server: server.name,
          originalError: error.message,
        },
      },
    };
  }
}
