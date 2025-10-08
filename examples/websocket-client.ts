/**
 * WebSocket Client Example for OneRing MCP Hub
 *
 * This example demonstrates how to connect to the OneRing WebSocket server,
 * authenticate, and receive real-time updates.
 */

import WebSocket from 'ws';

// Configuration
const WS_URL = 'ws://localhost:9000/ws';
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || 'your-admin-token';

// Event types
type WSEventType =
  | 'server:added'
  | 'server:updated'
  | 'server:deleted'
  | 'server:enabled'
  | 'server:disabled'
  | 'health:update'
  | 'tool:registered'
  | 'tool:unregistered'
  | 'log:new';

interface WSEvent {
  type: WSEventType;
  timestamp: string;
  data: any;
}

/**
 * OneRing WebSocket Client with automatic reconnection
 */
class OneRingWSClient {
  private ws: WebSocket | null = null;
  private authenticated = false;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 10;
  private reconnectDelay = 1000; // Start with 1 second
  private maxReconnectDelay = 30000; // Max 30 seconds
  private pingInterval: NodeJS.Timeout | null = null;

  constructor(
    private url: string,
    private token: string
  ) {}

  /**
   * Connect to WebSocket server
   */
  public connect(): void {
    console.log(`[WS] Connecting to ${this.url}...`);

    this.ws = new WebSocket(this.url);

    this.ws.on('open', () => {
      console.log('[WS] Connected successfully');
      this.reconnectAttempts = 0;
      this.reconnectDelay = 1000;
      this.authenticate();
    });

    this.ws.on('message', (data: WebSocket.Data) => {
      this.handleMessage(data);
    });

    this.ws.on('close', (code, reason) => {
      console.log(`[WS] Connection closed: ${code} - ${reason}`);
      this.authenticated = false;
      this.stopPing();
      this.attemptReconnect();
    });

    this.ws.on('error', (error) => {
      console.error('[WS] Connection error:', error.message);
    });
  }

  /**
   * Authenticate with the server
   */
  private authenticate(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      console.error('[WS] Cannot authenticate - not connected');
      return;
    }

    console.log('[WS] Authenticating...');
    this.ws.send(JSON.stringify({
      type: 'auth',
      token: this.token,
    }));
  }

  /**
   * Handle incoming messages
   */
  private handleMessage(data: WebSocket.Data): void {
    try {
      const message = JSON.parse(data.toString());

      switch (message.type) {
        case 'auth:success':
          console.log('[WS] Authentication successful');
          this.authenticated = true;
          this.startPing();
          break;

        case 'error':
          console.error('[WS] Server error:', message.message);
          break;

        case 'pong':
          // Heartbeat response
          break;

        case 'server:added':
          console.log('[WS] Server added:', message.data.name);
          this.onServerAdded(message.data);
          break;

        case 'server:updated':
          console.log('[WS] Server updated:', message.data.name);
          this.onServerUpdated(message.data);
          break;

        case 'server:deleted':
          console.log('[WS] Server deleted:', message.data.name);
          this.onServerDeleted(message.data);
          break;

        case 'server:enabled':
          console.log('[WS] Server enabled:', message.data.name);
          this.onServerEnabled(message.data);
          break;

        case 'server:disabled':
          console.log('[WS] Server disabled:', message.data.name);
          this.onServerDisabled(message.data);
          break;

        case 'health:update':
          console.log('[WS] Health update:', message.data.serverName, '-', message.data.healthy ? 'healthy' : 'unhealthy');
          this.onHealthUpdate(message.data);
          break;

        case 'log:new':
          console.log('[WS] New log:', message.data.server_name, '-', message.data.method);
          this.onNewLog(message.data);
          break;

        default:
          console.log('[WS] Unknown message type:', message.type);
      }
    } catch (error) {
      console.error('[WS] Error parsing message:', error);
    }
  }

  /**
   * Start sending periodic pings
   */
  private startPing(): void {
    this.stopPing();

    this.pingInterval = setInterval(() => {
      if (this.authenticated && this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'ping' }));
      }
    }, 30000); // Ping every 30 seconds
  }

  /**
   * Stop sending pings
   */
  private stopPing(): void {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
  }

  /**
   * Attempt to reconnect with exponential backoff
   */
  private attemptReconnect(): void {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.error('[WS] Max reconnection attempts reached');
      return;
    }

    this.reconnectAttempts++;
    const delay = Math.min(
      this.reconnectDelay * Math.pow(2, this.reconnectAttempts - 1),
      this.maxReconnectDelay
    );

    console.log(`[WS] Reconnecting in ${delay}ms (attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts})...`);

    setTimeout(() => {
      this.connect();
    }, delay);
  }

  /**
   * Disconnect from server
   */
  public disconnect(): void {
    if (this.ws) {
      this.stopPing();
      this.ws.close();
      this.ws = null;
      this.authenticated = false;
    }
  }

  // Event handlers (override these in your application)

  protected onServerAdded(server: any): void {
    // Handle server added event
  }

  protected onServerUpdated(server: any): void {
    // Handle server updated event
  }

  protected onServerDeleted(data: { name: string }): void {
    // Handle server deleted event
  }

  protected onServerEnabled(server: any): void {
    // Handle server enabled event
  }

  protected onServerDisabled(server: any): void {
    // Handle server disabled event
  }

  protected onHealthUpdate(status: any): void {
    // Handle health update event
  }

  protected onNewLog(log: any): void {
    // Handle new log event
  }
}

/**
 * Example usage
 */
class ExampleClient extends OneRingWSClient {
  protected onServerAdded(server: any): void {
    console.log('==> Server added:', JSON.stringify(server, null, 2));
  }

  protected onHealthUpdate(status: any): void {
    console.log('==> Health update:', {
      server: status.serverName,
      healthy: status.healthy,
      consecutiveFailures: status.consecutiveFailures,
    });
  }

  protected onNewLog(log: any): void {
    console.log('==> New log:', {
      server: log.server_name,
      method: log.method,
      success: log.success,
      executionTime: log.execution_time_ms,
    });
  }
}

// Run the example
if (require.main === module) {
  const client = new ExampleClient(WS_URL, ADMIN_TOKEN);

  // Handle process termination
  process.on('SIGINT', () => {
    console.log('\n[WS] Disconnecting...');
    client.disconnect();
    process.exit(0);
  });

  // Connect
  client.connect();

  console.log(`
╔══════════════════════════════════════════════════════╗
║  OneRing WebSocket Client - Running                 ║
╚══════════════════════════════════════════════════════╝

Press Ctrl+C to disconnect and exit.
  `);
}

export default OneRingWSClient;
