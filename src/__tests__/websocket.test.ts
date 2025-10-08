import WebSocket from 'ws';
import { Server as HttpServer, createServer } from 'http';
import express from 'express';
import { WebSocketManager, WSEvent, AuthMessage, PongMessage } from '../websocket';
import { LogEntry } from '../logging';
import { HealthStatus } from '../healthCheck';
import { MCPServer } from '../db';

describe('WebSocketManager', () => {
  let httpServer: HttpServer;
  let wsManager: WebSocketManager;
  let serverPort: number;
  const TEST_TOKEN = 'test-admin-token-12345678901234567890';

  beforeAll((done) => {
    // Create HTTP server
    const app = express();
    httpServer = createServer(app);
    httpServer.listen(0, () => {
      serverPort = (httpServer.address() as any).port;
      done();
    });
  });

  afterAll((done) => {
    httpServer.close(done);
  });

  beforeEach(() => {
    wsManager = new WebSocketManager({
      adminToken: TEST_TOKEN,
      maxConnectionsPerIP: 5,
      authTimeoutMs: 2000,
      heartbeatIntervalMs: 10000,
    });
  });

  afterEach(async () => {
    if (wsManager.isRunning()) {
      await wsManager.shutdown();
    }
  });

  describe('Initialization', () => {
    test('should initialize WebSocket server', () => {
      wsManager.initialize(httpServer, '/ws');
      expect(wsManager.isRunning()).toBe(true);
    });

    test('should not initialize twice', () => {
      wsManager.initialize(httpServer, '/ws');
      wsManager.initialize(httpServer, '/ws'); // Should warn but not throw
      expect(wsManager.isRunning()).toBe(true);
    });
  });

  describe('Authentication', () => {
    beforeEach(() => {
      wsManager.initialize(httpServer, '/ws');
    });

    test('should authenticate with valid token', (done) => {
      const ws = new WebSocket(`ws://localhost:${serverPort}/ws`);

      ws.on('open', () => {
        const authMsg: AuthMessage = {
          type: 'auth',
          token: TEST_TOKEN,
        };
        ws.send(JSON.stringify(authMsg));
      });

      ws.on('message', (data: WebSocket.Data) => {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'auth:success') {
          ws.close();
          done();
        }
      });

      ws.on('error', done);
    });

    test('should reject invalid token', (done) => {
      const ws = new WebSocket(`ws://localhost:${serverPort}/ws`);

      ws.on('open', () => {
        const authMsg: AuthMessage = {
          type: 'auth',
          token: 'invalid-token',
        };
        ws.send(JSON.stringify(authMsg));
      });

      ws.on('close', (code) => {
        expect(code).toBe(1008); // Authentication failed
        done();
      });

      ws.on('error', done);
    });

    test('should timeout if not authenticated', (done) => {
      const ws = new WebSocket(`ws://localhost:${serverPort}/ws`);

      ws.on('close', (code) => {
        expect(code).toBe(1008); // Authentication timeout
        done();
      });

      ws.on('error', done);
    }, 5000);
  });

  describe('Connection Limits', () => {
    beforeEach(() => {
      wsManager.initialize(httpServer, '/ws');
    });

    test('should enforce connection limit per IP', (done) => {
      const connections: WebSocket[] = [];
      let connectionsOpened = 0;
      let limitReached = false;

      // Try to open 6 connections (limit is 5)
      for (let i = 0; i < 6; i++) {
        const ws = new WebSocket(`ws://localhost:${serverPort}/ws`);

        ws.on('open', () => {
          connectionsOpened++;
          // Authenticate
          const authMsg: AuthMessage = { type: 'auth', token: TEST_TOKEN };
          ws.send(JSON.stringify(authMsg));
        });

        ws.on('close', (code) => {
          if (code === 1008 && connectionsOpened === 5) {
            limitReached = true;
            // Clean up
            connections.forEach(c => c.close());
            done();
          }
        });

        connections.push(ws);
      }
    }, 10000);
  });

  describe('Heartbeat', () => {
    beforeEach(() => {
      wsManager.initialize(httpServer, '/ws');
    });

    test('should respond to ping with pong', (done) => {
      const ws = new WebSocket(`ws://localhost:${serverPort}/ws`);

      ws.on('open', () => {
        const authMsg: AuthMessage = { type: 'auth', token: TEST_TOKEN };
        ws.send(JSON.stringify(authMsg));
      });

      ws.on('message', (data: WebSocket.Data) => {
        const msg = JSON.parse(data.toString());

        if (msg.type === 'auth:success') {
          // Send ping
          ws.send(JSON.stringify({ type: 'ping' }));
        } else if (msg.type === 'pong') {
          expect(msg.timestamp).toBeDefined();
          ws.close();
          done();
        }
      });

      ws.on('error', done);
    });
  });

  describe('Broadcasting', () => {
    beforeEach(() => {
      wsManager.initialize(httpServer, '/ws');
    });

    test('should broadcast events to authenticated clients', (done) => {
      const ws = new WebSocket(`ws://localhost:${serverPort}/ws`);
      let authenticated = false;

      ws.on('open', () => {
        const authMsg: AuthMessage = { type: 'auth', token: TEST_TOKEN };
        ws.send(JSON.stringify(authMsg));
      });

      ws.on('message', (data: WebSocket.Data) => {
        const msg = JSON.parse(data.toString());

        if (msg.type === 'auth:success') {
          authenticated = true;
          // Broadcast a test event
          const event: WSEvent = {
            type: 'server:added',
            timestamp: new Date().toISOString(),
            data: { name: 'test-server' },
          };
          wsManager.broadcast(event);
        } else if (authenticated && msg.type === 'server:added') {
          expect(msg.data.name).toBe('test-server');
          ws.close();
          done();
        }
      });

      ws.on('error', done);
    });

    test('should not broadcast to unauthenticated clients', (done) => {
      const ws = new WebSocket(`ws://localhost:${serverPort}/ws`);
      let receivedEvent = false;

      ws.on('open', () => {
        // Don't authenticate, just broadcast
        const event: WSEvent = {
          type: 'server:added',
          timestamp: new Date().toISOString(),
          data: { name: 'test-server' },
        };
        wsManager.broadcast(event);

        // Wait a bit, then check
        setTimeout(() => {
          expect(receivedEvent).toBe(false);
          ws.close();
          done();
        }, 500);
      });

      ws.on('message', (data: WebSocket.Data) => {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'server:added') {
          receivedEvent = true;
        }
      });

      ws.on('error', done);
    });
  });

  describe('Specialized Broadcasting', () => {
    beforeEach(() => {
      wsManager.initialize(httpServer, '/ws');
    });

    test('should broadcast server events', (done) => {
      const ws = new WebSocket(`ws://localhost:${serverPort}/ws`);
      let authenticated = false;

      ws.on('open', () => {
        const authMsg: AuthMessage = { type: 'auth', token: TEST_TOKEN };
        ws.send(JSON.stringify(authMsg));
      });

      ws.on('message', (data: WebSocket.Data) => {
        const msg = JSON.parse(data.toString());

        if (msg.type === 'auth:success') {
          authenticated = true;
          const server: MCPServer = {
            name: 'test-server',
            type: 'http',
            url: 'http://example.com',
            command: null,
            args: null,
            env_json: null,
            enabled: 1,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };
          wsManager.broadcastServerEvent('server:added', server);
        } else if (authenticated && msg.type === 'server:added') {
          expect(msg.data.name).toBe('test-server');
          ws.close();
          done();
        }
      });

      ws.on('error', done);
    });

    test('should broadcast health updates', (done) => {
      const ws = new WebSocket(`ws://localhost:${serverPort}/ws`);
      let authenticated = false;

      ws.on('open', () => {
        const authMsg: AuthMessage = { type: 'auth', token: TEST_TOKEN };
        ws.send(JSON.stringify(authMsg));
      });

      ws.on('message', (data: WebSocket.Data) => {
        const msg = JSON.parse(data.toString());

        if (msg.type === 'auth:success') {
          authenticated = true;
          const status: HealthStatus = {
            serverName: 'test-server',
            type: 'http',
            healthy: true,
            lastCheck: new Date(),
            consecutiveFailures: 0,
          };
          wsManager.broadcastHealthUpdate(status);
        } else if (authenticated && msg.type === 'health:update') {
          expect(msg.data.serverName).toBe('test-server');
          ws.close();
          done();
        }
      });

      ws.on('error', done);
    });

    test('should broadcast new logs', (done) => {
      const ws = new WebSocket(`ws://localhost:${serverPort}/ws`);
      let authenticated = false;

      ws.on('open', () => {
        const authMsg: AuthMessage = { type: 'auth', token: TEST_TOKEN };
        ws.send(JSON.stringify(authMsg));
      });

      ws.on('message', (data: WebSocket.Data) => {
        const msg = JSON.parse(data.toString());

        if (msg.type === 'auth:success') {
          authenticated = true;
          const log: LogEntry = {
            request_id: 'test-123',
            timestamp: new Date().toISOString(),
            server_name: 'test-server',
            method: 'test_method',
            execution_time_ms: 100,
            success: true,
            request_size: 1000,
            response_size: 2000,
          };
          wsManager.broadcastNewLog(log);
        } else if (authenticated && msg.type === 'log:new') {
          expect(msg.data.request_id).toBe('test-123');
          ws.close();
          done();
        }
      });

      ws.on('error', done);
    });
  });

  describe('Statistics', () => {
    beforeEach(() => {
      wsManager.initialize(httpServer, '/ws');
    });

    test('should return connection statistics', (done) => {
      const stats1 = wsManager.getStats();
      expect(stats1.totalConnections).toBe(0);

      const ws = new WebSocket(`ws://localhost:${serverPort}/ws`);

      ws.on('open', () => {
        const stats2 = wsManager.getStats();
        expect(stats2.totalConnections).toBe(1);
        expect(stats2.unauthenticatedConnections).toBe(1);

        const authMsg: AuthMessage = { type: 'auth', token: TEST_TOKEN };
        ws.send(JSON.stringify(authMsg));
      });

      ws.on('message', (data: WebSocket.Data) => {
        const msg = JSON.parse(data.toString());

        if (msg.type === 'auth:success') {
          const stats3 = wsManager.getStats();
          expect(stats3.totalConnections).toBe(1);
          expect(stats3.authenticatedConnections).toBe(1);
          ws.close();
          done();
        }
      });

      ws.on('error', done);
    });
  });

  describe('Graceful Shutdown', () => {
    test('should close all connections gracefully', async () => {
      wsManager.initialize(httpServer, '/ws');

      const ws = new WebSocket(`ws://localhost:${serverPort}/ws`);

      await new Promise<void>((resolve) => {
        ws.on('open', () => {
          const authMsg: AuthMessage = { type: 'auth', token: TEST_TOKEN };
          ws.send(JSON.stringify(authMsg));
        });

        ws.on('message', (data: WebSocket.Data) => {
          const msg = JSON.parse(data.toString());
          if (msg.type === 'auth:success') {
            resolve();
          }
        });
      });

      const stats = wsManager.getStats();
      expect(stats.totalConnections).toBe(1);

      await wsManager.shutdown();

      expect(wsManager.isRunning()).toBe(false);
      expect(ws.readyState).toBe(WebSocket.CLOSED);
    });
  });
});
