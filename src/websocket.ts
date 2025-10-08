import WebSocket from 'ws';
import { Server as HttpServer } from 'http';
import { EventEmitter } from 'events';
import { LogEntry } from './logging';
import { HealthStatus } from './healthCheck';
import { MCPServer } from './db';

/**
 * WebSocket event types for real-time updates
 */
export type WSEventType =
  | 'server:added'
  | 'server:updated'
  | 'server:deleted'
  | 'server:enabled'
  | 'server:disabled'
  | 'health:update'
  | 'tool:registered'
  | 'tool:unregistered'
  | 'log:new';

export interface WSEvent {
  type: WSEventType;
  timestamp: string;
  data: any;
}

export interface AuthMessage {
  type: 'auth';
  token: string;
}

export interface PingMessage {
  type: 'ping';
}

export interface PongMessage {
  type: 'pong';
  timestamp: string;
}

export interface AuthSuccessMessage {
  type: 'auth:success';
  message: string;
}

export interface ErrorMessage {
  type: 'error';
  message: string;
}

interface AuthenticatedWebSocket extends WebSocket {
  authenticated?: boolean;
  clientIp?: string;
  authTimeout?: NodeJS.Timeout;
  heartbeatTimeout?: NodeJS.Timeout;
  isAlive?: boolean;
}

export interface WebSocketServerConfig {
  adminToken: string;
  maxConnectionsPerIP?: number;
  authTimeoutMs?: number;
  heartbeatIntervalMs?: number;
  heartbeatTimeoutMs?: number;
}

const DEFAULT_CONFIG = {
  maxConnectionsPerIP: 10,
  authTimeoutMs: 5000, // 5 seconds to authenticate
  heartbeatIntervalMs: 30000, // 30 seconds between heartbeats
  heartbeatTimeoutMs: 35000, // 35 seconds timeout (slightly longer than interval)
};

/**
 * WebSocket Manager for real-time event broadcasting
 *
 * Security Features:
 * - Message-based authentication (not URL query params)
 * - IP-based rate limiting
 * - Heartbeat/ping-pong mechanism
 * - Automatic cleanup of stale connections
 * - Authentication timeout
 */
export class WebSocketManager extends EventEmitter {
  private wss: WebSocket.Server | null = null;
  private config: Required<WebSocketServerConfig>;
  private connectionsByIP: Map<string, Set<AuthenticatedWebSocket>>;
  private heartbeatInterval: NodeJS.Timeout | null = null;

  constructor(config: WebSocketServerConfig) {
    super();
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.connectionsByIP = new Map();
  }

  /**
   * Initialize WebSocket server
   */
  public initialize(httpServer: HttpServer, path: string = '/ws'): void {
    if (this.wss) {
      console.warn('[WebSocket] Server already initialized');
      return;
    }

    // Create WebSocket server with HTTP upgrade
    this.wss = new WebSocket.Server({
      server: httpServer,
      path,
      perMessageDeflate: false, // Disable compression for lower latency
    });

    console.log(`[WebSocket] Server initialized on path: ${path}`);

    // Set up connection handler
    this.wss.on('connection', (ws: AuthenticatedWebSocket, req) => {
      this.handleConnection(ws, req);
    });

    // Set up heartbeat mechanism
    this.startHeartbeat();

    // Log server errors
    this.wss.on('error', (error: Error) => {
      console.error('[WebSocket] Server error:', error);
    });
  }

  /**
   * Handle new WebSocket connection
   */
  private handleConnection(ws: AuthenticatedWebSocket, req: any): void {
    const clientIp = this.getClientIP(req);
    ws.clientIp = clientIp;
    ws.authenticated = false;
    ws.isAlive = true;

    console.log(`[WebSocket] New connection from ${clientIp}`);

    // Check connection limit per IP
    if (!this.checkConnectionLimit(clientIp)) {
      console.warn(`[WebSocket] Connection limit exceeded for ${clientIp}`);
      ws.send(JSON.stringify({
        type: 'error',
        message: 'Connection limit exceeded for your IP address',
      } as ErrorMessage));
      ws.close(1008, 'Connection limit exceeded');
      return;
    }

    // Track connection
    this.trackConnection(ws, clientIp);

    // Set authentication timeout
    ws.authTimeout = setTimeout(() => {
      if (!ws.authenticated) {
        console.warn(`[WebSocket] Authentication timeout for ${clientIp}`);
        ws.send(JSON.stringify({
          type: 'error',
          message: 'Authentication timeout',
        } as ErrorMessage));
        ws.close(1008, 'Authentication timeout');
      }
    }, this.config.authTimeoutMs);

    // Handle incoming messages
    ws.on('message', (data: WebSocket.Data) => {
      this.handleMessage(ws, data);
    });

    // Handle pong responses (for heartbeat)
    ws.on('pong', () => {
      ws.isAlive = true;
    });

    // Handle connection close
    ws.on('close', () => {
      this.handleDisconnection(ws);
    });

    // Handle errors
    ws.on('error', (error: Error) => {
      console.error(`[WebSocket] Connection error for ${clientIp}:`, error);
      this.handleDisconnection(ws);
    });
  }

  /**
   * Handle incoming WebSocket messages
   */
  private handleMessage(ws: AuthenticatedWebSocket, data: WebSocket.Data): void {
    try {
      const message = JSON.parse(data.toString());

      // Handle authentication
      if (message.type === 'auth' && !ws.authenticated) {
        this.handleAuth(ws, message as AuthMessage);
        return;
      }

      // Handle ping (manual application-level ping)
      if (message.type === 'ping') {
        if (ws.authenticated) {
          ws.send(JSON.stringify({
            type: 'pong',
            timestamp: new Date().toISOString(),
          } as PongMessage));
        }
        return;
      }

      // Require authentication for other messages
      if (!ws.authenticated) {
        ws.send(JSON.stringify({
          type: 'error',
          message: 'Not authenticated',
        } as ErrorMessage));
        return;
      }

      // Handle other message types (future extensibility)
      console.log(`[WebSocket] Received message type: ${message.type}`);

    } catch (error: any) {
      console.error('[WebSocket] Error parsing message:', error);
      ws.send(JSON.stringify({
        type: 'error',
        message: 'Invalid message format',
      } as ErrorMessage));
    }
  }

  /**
   * Handle authentication message
   */
  private handleAuth(ws: AuthenticatedWebSocket, message: AuthMessage): void {
    const { token } = message;

    // Validate token
    if (token === this.config.adminToken) {
      ws.authenticated = true;

      // Clear authentication timeout
      if (ws.authTimeout) {
        clearTimeout(ws.authTimeout);
        ws.authTimeout = undefined;
      }

      // Send success message
      ws.send(JSON.stringify({
        type: 'auth:success',
        message: 'Authentication successful',
      } as AuthSuccessMessage));

      console.log(`[WebSocket] Client ${ws.clientIp} authenticated successfully`);
      this.emit('clientAuthenticated', { clientIp: ws.clientIp });

    } else {
      console.warn(`[WebSocket] Authentication failed for ${ws.clientIp}`);
      ws.send(JSON.stringify({
        type: 'error',
        message: 'Authentication failed',
      } as ErrorMessage));
      ws.close(1008, 'Authentication failed');
    }
  }

  /**
   * Handle client disconnection
   */
  private handleDisconnection(ws: AuthenticatedWebSocket): void {
    if (ws.authTimeout) {
      clearTimeout(ws.authTimeout);
    }
    if (ws.heartbeatTimeout) {
      clearTimeout(ws.heartbeatTimeout);
    }

    this.untrackConnection(ws);

    console.log(`[WebSocket] Client ${ws.clientIp} disconnected`);
    this.emit('clientDisconnected', { clientIp: ws.clientIp });
  }

  /**
   * Get client IP from request
   */
  private getClientIP(req: any): string {
    // Try to get real IP from proxy headers
    const xForwardedFor = req.headers['x-forwarded-for'];
    if (xForwardedFor) {
      const ips = xForwardedFor.split(',');
      return ips[0].trim();
    }

    const xRealIp = req.headers['x-real-ip'];
    if (xRealIp) {
      return xRealIp;
    }

    // Fallback to socket IP
    return req.socket.remoteAddress || 'unknown';
  }

  /**
   * Check if IP has reached connection limit
   */
  private checkConnectionLimit(ip: string): boolean {
    const connections = this.connectionsByIP.get(ip);
    if (!connections) {
      return true;
    }

    return connections.size < this.config.maxConnectionsPerIP;
  }

  /**
   * Track connection by IP
   */
  private trackConnection(ws: AuthenticatedWebSocket, ip: string): void {
    if (!this.connectionsByIP.has(ip)) {
      this.connectionsByIP.set(ip, new Set());
    }

    this.connectionsByIP.get(ip)!.add(ws);
  }

  /**
   * Untrack connection by IP
   */
  private untrackConnection(ws: AuthenticatedWebSocket): void {
    if (!ws.clientIp) return;

    const connections = this.connectionsByIP.get(ws.clientIp);
    if (connections) {
      connections.delete(ws);

      // Clean up empty sets
      if (connections.size === 0) {
        this.connectionsByIP.delete(ws.clientIp);
      }
    }
  }

  /**
   * Start heartbeat mechanism
   * Sends ping frames and checks for pong responses
   */
  private startHeartbeat(): void {
    if (this.heartbeatInterval) {
      return;
    }

    this.heartbeatInterval = setInterval(() => {
      if (!this.wss) return;

      this.wss.clients.forEach((ws: WebSocket) => {
        const aws = ws as AuthenticatedWebSocket;

        // Terminate dead connections
        if (aws.isAlive === false) {
          console.warn(`[WebSocket] Terminating dead connection: ${aws.clientIp}`);
          return aws.terminate();
        }

        // Only ping authenticated clients
        if (aws.authenticated) {
          aws.isAlive = false;
          aws.ping();
        }
      });
    }, this.config.heartbeatIntervalMs);

    console.log('[WebSocket] Heartbeat mechanism started');
  }

  /**
   * Stop heartbeat mechanism
   */
  private stopHeartbeat(): void {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
      console.log('[WebSocket] Heartbeat mechanism stopped');
    }
  }

  /**
   * Broadcast event to all authenticated clients
   */
  public broadcast(event: WSEvent): void {
    if (!this.wss) {
      console.warn('[WebSocket] Cannot broadcast - server not initialized');
      return;
    }

    const message = JSON.stringify(event);
    let successCount = 0;
    let failureCount = 0;

    this.wss.clients.forEach((ws: WebSocket) => {
      const aws = ws as AuthenticatedWebSocket;

      // Only send to authenticated clients
      if (aws.authenticated && aws.readyState === WebSocket.OPEN) {
        try {
          aws.send(message);
          successCount++;
        } catch (error) {
          console.error(`[WebSocket] Error sending to client ${aws.clientIp}:`, error);
          failureCount++;
        }
      }
    });

    if (successCount > 0 || failureCount > 0) {
      console.log(`[WebSocket] Broadcast: ${event.type} - ${successCount} success, ${failureCount} failed`);
    }
  }

  /**
   * Broadcast server event
   */
  public broadcastServerEvent(type: WSEventType, server: MCPServer): void {
    this.broadcast({
      type,
      timestamp: new Date().toISOString(),
      data: server,
    });
  }

  /**
   * Broadcast health status update
   */
  public broadcastHealthUpdate(status: HealthStatus): void {
    this.broadcast({
      type: 'health:update',
      timestamp: new Date().toISOString(),
      data: status,
    });
  }

  /**
   * Broadcast new log entry
   */
  public broadcastNewLog(log: LogEntry): void {
    this.broadcast({
      type: 'log:new',
      timestamp: new Date().toISOString(),
      data: log,
    });
  }

  /**
   * Get connection statistics
   */
  public getStats(): {
    totalConnections: number;
    authenticatedConnections: number;
    unauthenticatedConnections: number;
    connectionsByIP: Record<string, number>;
  } {
    if (!this.wss) {
      return {
        totalConnections: 0,
        authenticatedConnections: 0,
        unauthenticatedConnections: 0,
        connectionsByIP: {},
      };
    }

    let authenticated = 0;
    let unauthenticated = 0;

    this.wss.clients.forEach((ws: WebSocket) => {
      const aws = ws as AuthenticatedWebSocket;
      if (aws.authenticated) {
        authenticated++;
      } else {
        unauthenticated++;
      }
    });

    const connectionsByIP: Record<string, number> = {};
    this.connectionsByIP.forEach((connections, ip) => {
      connectionsByIP[ip] = connections.size;
    });

    return {
      totalConnections: this.wss.clients.size,
      authenticatedConnections: authenticated,
      unauthenticatedConnections: unauthenticated,
      connectionsByIP,
    };
  }

  /**
   * Graceful shutdown
   */
  public async shutdown(): Promise<void> {
    console.log('[WebSocket] Shutting down gracefully...');

    this.stopHeartbeat();

    if (!this.wss) {
      return;
    }

    // Close all client connections
    const closePromises: Promise<void>[] = [];

    this.wss.clients.forEach((ws: WebSocket) => {
      closePromises.push(
        new Promise((resolve) => {
          ws.on('close', () => resolve());
          ws.close(1001, 'Server shutting down');

          // Force close after 5 seconds
          setTimeout(() => {
            if (ws.readyState !== WebSocket.CLOSED) {
              ws.terminate();
            }
            resolve();
          }, 5000);
        })
      );
    });

    await Promise.all(closePromises);

    // Close server
    await new Promise<void>((resolve, reject) => {
      this.wss!.close((error) => {
        if (error) {
          console.error('[WebSocket] Error during shutdown:', error);
          reject(error);
        } else {
          console.log('[WebSocket] Server closed successfully');
          resolve();
        }
      });
    });

    this.wss = null;
    this.connectionsByIP.clear();
    this.removeAllListeners();
  }

  /**
   * Check if server is running
   */
  public isRunning(): boolean {
    return this.wss !== null;
  }
}

// Singleton instance
let webSocketManager: WebSocketManager | null = null;

/**
 * Get or create the global WebSocket manager
 */
export function getWebSocketManager(config?: WebSocketServerConfig): WebSocketManager {
  if (!webSocketManager && config) {
    webSocketManager = new WebSocketManager(config);
  }

  if (!webSocketManager) {
    throw new Error('WebSocketManager not initialized - call getWebSocketManager with config first');
  }

  return webSocketManager;
}

/**
 * Initialize WebSocket server
 */
export function initializeWebSocket(httpServer: HttpServer, config: WebSocketServerConfig): WebSocketManager {
  const manager = getWebSocketManager(config);
  manager.initialize(httpServer, '/ws');
  return manager;
}

/**
 * Shutdown WebSocket server
 */
export async function shutdownWebSocket(): Promise<void> {
  if (webSocketManager) {
    await webSocketManager.shutdown();
    webSocketManager = null;
  }
}

/**
 * Broadcast event helper (throws if not initialized)
 */
export function broadcastEvent(type: WSEventType, data: any): void {
  try {
    const manager = getWebSocketManager();
    manager.broadcast({
      type,
      timestamp: new Date().toISOString(),
      data,
    });
  } catch (error) {
    // Silently fail if WebSocket not initialized (e.g., during tests)
    // console.warn('[WebSocket] Cannot broadcast event - manager not initialized');
  }
}
