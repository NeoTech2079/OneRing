interface EnvConfig {
  port: number;
  adminToken: string;
  dbPath: string;
  nodeEnv: string;
  allowedOrigins: string[];
  secretsMasterPassword?: string;
  wsMaxConnectionsPerIP: number;
  wsHeartbeatInterval: number;
  pluginsEnabled: boolean;
  pluginsDir: string;
  pluginsHotReload: boolean;
  pluginsConfigPath: string;
}

export function validateEnv(): EnvConfig {
  const errors: string[] = [];

  // Required variables
  const adminToken = process.env.ADMIN_TOKEN;
  if (!adminToken) {
    errors.push('ADMIN_TOKEN environment variable is required');
  } else if (adminToken.length < 32) {
    console.warn('[Config] WARNING: ADMIN_TOKEN should be at least 32 characters for security');
  }

  // Optional variables with defaults
  const port = parseInt(process.env.PORT || '9000', 10);
  if (isNaN(port) || port < 1 || port > 65535) {
    errors.push('PORT must be a valid number between 1 and 65535');
  }

  const nodeEnv = process.env.NODE_ENV || 'development';
  const validEnvs = ['development', 'production', 'test'];
  if (!validEnvs.includes(nodeEnv)) {
    console.warn(`[Config] WARNING: NODE_ENV should be one of: ${validEnvs.join(', ')}`);
  }

  const dbPath = process.env.DB_PATH || './data/onering.sqlite';

  const allowedOrigins = process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(',').map(origin => origin.trim())
    : [];

  // WebSocket configuration
  const wsMaxConnectionsPerIP = parseInt(process.env.WS_MAX_CONNECTIONS_PER_IP || '10', 10);
  if (isNaN(wsMaxConnectionsPerIP) || wsMaxConnectionsPerIP < 1 || wsMaxConnectionsPerIP > 100) {
    console.warn('[Config] WARNING: WS_MAX_CONNECTIONS_PER_IP should be between 1 and 100, using default: 10');
  }

  const wsHeartbeatInterval = parseInt(process.env.WS_HEARTBEAT_INTERVAL || '30000', 10);
  if (isNaN(wsHeartbeatInterval) || wsHeartbeatInterval < 5000 || wsHeartbeatInterval > 120000) {
    console.warn('[Config] WARNING: WS_HEARTBEAT_INTERVAL should be between 5000 and 120000ms, using default: 30000');
  }

  // Secrets master password (optional but recommended)
  const secretsMasterPassword = process.env.SECRETS_MASTER_PASSWORD;
  if (secretsMasterPassword) {
    if (secretsMasterPassword.length < 32) {
      console.warn('[Config] WARNING: SECRETS_MASTER_PASSWORD should be at least 32 characters for security');
    }
  } else {
    console.warn('[Config] WARNING: SECRETS_MASTER_PASSWORD not set - secrets management will be disabled');
  }

  // Plugin configuration
  const pluginsEnabled = process.env.PLUGINS_ENABLED !== 'false';
  const pluginsDir = process.env.PLUGINS_DIR || './plugins';
  const pluginsHotReload = process.env.PLUGINS_HOT_RELOAD === 'true';
  const pluginsConfigPath = process.env.PLUGINS_CONFIG_PATH || './config/plugins.json';

  if (pluginsHotReload && nodeEnv === 'production') {
    console.warn('[Config] WARNING: PLUGINS_HOT_RELOAD is enabled in production - this is not recommended');
  }

  // Security warnings for production
  if (nodeEnv === 'production') {
    if (allowedOrigins.length === 0) {
      console.warn('[Config] WARNING: ALLOWED_ORIGINS not set in production - CORS will allow all origins');
    }
    if (!adminToken || adminToken === 'your-secure-random-token-here') {
      errors.push('ADMIN_TOKEN must be changed from default value in production');
    }
    if (!secretsMasterPassword) {
      console.warn('[Config] WARNING: SECRETS_MASTER_PASSWORD not set in production - secrets management disabled');
    }
  }

  if (errors.length > 0) {
    console.error('[Config] Environment validation failed:');
    errors.forEach(error => console.error(`  - ${error}`));
    throw new Error('Invalid environment configuration');
  }

  const config: EnvConfig = {
    port,
    adminToken: adminToken!,
    dbPath,
    nodeEnv,
    allowedOrigins,
    secretsMasterPassword,
    wsMaxConnectionsPerIP,
    wsHeartbeatInterval,
    pluginsEnabled,
    pluginsDir,
    pluginsHotReload,
    pluginsConfigPath,
  };

  console.log('[Config] Environment validated successfully');
  console.log(`[Config] Port: ${config.port}`);
  console.log(`[Config] Node Environment: ${config.nodeEnv}`);
  console.log(`[Config] Database Path: ${config.dbPath}`);
  console.log(`[Config] CORS Origins: ${config.allowedOrigins.length > 0 ? config.allowedOrigins.join(', ') : 'All (development mode)'}`);
  console.log(`[Config] Secrets Management: ${secretsMasterPassword ? 'Enabled' : 'Disabled'}`);
  console.log(`[Config] WebSocket Max Connections/IP: ${config.wsMaxConnectionsPerIP}`);
  console.log(`[Config] WebSocket Heartbeat Interval: ${config.wsHeartbeatInterval}ms`);
  console.log(`[Config] Plugins: ${pluginsEnabled ? 'Enabled' : 'Disabled'}`);

  return config;
}
