import express, { Express, Request, Response, NextFunction } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { createServer, Server as HttpServer } from 'http';
import { initDatabase, closeDatabase } from './db';
import serversRouter from './routes/servers';
import healthRouter from './routes/health';
import secretsRouter from './routes/secrets';
import analyticsRouter from './routes/analytics';
import logsRouter from './routes/logs';
import pluginsRouter from './routes/plugins';
import mcpRouter from './mcpHub';
import { validateEnv } from './config/env';
import { getHealthCheckManager, shutdownHealthCheckManager } from './healthCheck';
import { getLogManager, shutdownLogManager } from './logging';
import { mcpRequestLogger } from './middleware/requestLogger';
import { initializeWebSocket, shutdownWebSocket } from './websocket';
import { initializePluginManager, shutdownPluginManager } from './plugins/PluginManager';

// Load environment variables
dotenv.config();

// Validate environment configuration
const config = validateEnv();

const app: Express = express();
const PORT = config.port;

// Security middleware
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", 'data:', 'https:'],
    },
  },
  hsts: {
    maxAge: 31536000,
    includeSubDomains: true,
    preload: true
  },
}));

// CORS configuration
app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (like curl, Postman, mobile apps)
    if (!origin) return callback(null, true);

    // Allow if in whitelist or if no whitelist configured (development)
    if (config.allowedOrigins.length === 0 || config.allowedOrigins.indexOf(origin) !== -1) {
      return callback(null, true);
    }

    return callback(new Error('Not allowed by CORS policy'), false);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PATCH', 'DELETE'],
  allowedHeaders: ['Content-Type', 'X-Admin-Token'],
  maxAge: 86400
}));

// Request size limits
app.use(express.json({
  limit: '1mb',
  strict: true
}));

// Rate limiting
const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100,
  message: 'Too many requests from this IP, please try again later.',
  standardHeaders: true,
  legacyHeaders: false,
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  skipSuccessfulRequests: true,
  message: 'Too many authentication attempts, please try again later.',
});

const mcpLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute
  max: 60,
});

// Request logging middleware
app.use((req: Request, _res: Response, next: NextFunction) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
  next();
});

// Apply rate limiters to routes
app.use('/api/', generalLimiter);
app.use('/api/servers', authLimiter);
app.use('/mcp', mcpLimiter);

// Routes
app.use('/api/servers', serversRouter);
app.use('/api/health', healthRouter);
app.use('/api/secrets', secretsRouter);
app.use('/api/analytics', analyticsRouter);
app.use('/api/logs', logsRouter);
app.use('/api/plugins', pluginsRouter);

// MCP endpoint with request logging
app.use('/mcp', mcpRequestLogger, mcpRouter);

// Health check endpoint
app.get('/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    service: 'OneRing MCP Hub',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
  });
});

// Root endpoint
app.get('/', (_req: Request, res: Response) => {
  res.json({
    service: 'OneRing MCP Hub',
    version: '1.0.0',
    endpoints: {
      mcp: 'POST /mcp',
      management: {
        servers: 'GET/POST /api/servers',
        serverDetails: 'GET /api/servers/:name',
        deleteServer: 'DELETE /api/servers/:name',
        enableServer: 'PATCH /api/servers/:name/enable',
        disableServer: 'PATCH /api/servers/:name/disable',
        secrets: 'GET/POST /api/secrets',
        secretDetails: 'GET /api/secrets/:name',
        deleteSecret: 'DELETE /api/secrets/:name',
        rotateSecret: 'PUT /api/secrets/:name',
        auditLog: 'GET /api/secrets/audit/log',
      },
      analytics: {
        summary: 'GET /api/analytics/summary',
        servers: 'GET /api/analytics/servers',
        serverDetails: 'GET /api/analytics/servers/:name',
        tools: 'GET /api/analytics/tools',
        errors: 'GET /api/analytics/errors',
        performance: 'GET /api/analytics/performance',
        cleanup: 'DELETE /api/analytics/cleanup',
      },
      logs: {
        query: 'GET /api/logs',
        stream: 'GET /api/logs/stream',
        export: 'GET /api/logs/export/csv',
        details: 'GET /api/logs/:id',
      },
      health: 'GET /health',
    },
  });
});

// 404 handler
app.use((req: Request, res: Response, _next: NextFunction) => {
  res.status(404).json({
    error: 'Not Found',
    path: req.path,
  });
});

// Error handler
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[Server] Error:', err);

  const isDevelopment = config.nodeEnv === 'development';

  res.status(500).json({
    error: 'Internal Server Error',
    message: isDevelopment ? err.message : 'An unexpected error occurred',
    ...(isDevelopment && { stack: err.stack })
  });
});

// Initialize database and start server
async function startServer() {
  try {
    // Initialize database
    initDatabase(config.dbPath);

    // Initialize log manager
    getLogManager();
    console.log('[Server] Log manager initialized');

    // Initialize plugin system
    const pluginManager = initializePluginManager({
      enabled: config.pluginsEnabled,
      pluginsDir: config.pluginsDir,
      hotReload: config.pluginsHotReload,
      configPath: config.pluginsConfigPath,
      allowUnsafe: false,
      maxLoadTime: 5000,
    });

    await pluginManager.initialize(app, {
      name: 'OneRing MCP Hub',
      version: '1.0.0',
      env: config.nodeEnv,
    });

    // Apply plugin middleware for beforeRequest hooks
    if (config.pluginsEnabled) {
      app.use(pluginManager.getBeforeRequestMiddleware());
    }

    // Initialize health check manager
    const healthCheck = getHealthCheckManager({
      checkInterval: 60000, // 60 seconds
      timeout: 10000, // 10 seconds
      maxConsecutiveFailures: 3,
      autoDisable: true,
    });
    healthCheck.start();
    console.log('[Server] Health check manager started');

    // Create HTTP server
    const httpServer: HttpServer = createServer(app);

    // Initialize WebSocket server
    initializeWebSocket(httpServer, {
      adminToken: config.adminToken,
      maxConnectionsPerIP: config.wsMaxConnectionsPerIP,
      authTimeoutMs: 5000,
      heartbeatIntervalMs: config.wsHeartbeatInterval,
      heartbeatTimeoutMs: config.wsHeartbeatInterval + 5000,
    });
    console.log('[Server] WebSocket server initialized');

    // Start listening
    httpServer.listen(PORT, () => {
      console.log('');
      console.log('═══════════════════════════════════════════════════════');
      console.log('  🔗 OneRing MCP Hub - Started Successfully');
      console.log('═══════════════════════════════════════════════════════');
      console.log(`  📍 Server running on: http://localhost:${PORT}`);
      console.log(`  🔌 MCP Endpoint:      http://localhost:${PORT}/mcp`);
      console.log(`  ⚙️  Management API:    http://localhost:${PORT}/api/servers`);
      console.log(`  🏥 Health API:        http://localhost:${PORT}/api/health`);
      console.log(`  📊 Analytics API:     http://localhost:${PORT}/api/analytics`);
      console.log(`  📋 Logs API:          http://localhost:${PORT}/api/logs`);
      console.log(`  🌐 WebSocket:         ws://localhost:${PORT}/ws`);
      console.log(`  💚 Health Check:      http://localhost:${PORT}/health`);
      console.log('═══════════════════════════════════════════════════════');
      console.log('');
    });
  } catch (error) {
    console.error('[Server] Failed to start:', error);
    process.exit(1);
  }
}

// Graceful shutdown
async function gracefulShutdown(signal: string) {
  console.log(`\n[Server] Received ${signal}, shutting down gracefully...`);

  try {
    await shutdownPluginManager();
    await shutdownWebSocket();
    shutdownLogManager();
    shutdownHealthCheckManager();
    closeDatabase();
    console.log('[Server] Shutdown complete');
    process.exit(0);
  } catch (error) {
    console.error('[Server] Error during shutdown:', error);
    process.exit(1);
  }
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

// Start the server
startServer();
