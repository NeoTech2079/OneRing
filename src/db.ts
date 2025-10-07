import Database from 'better-sqlite3';
import path from 'path';

export interface MCPServer {
  name: string;
  type: 'http' | 'stdio';
  url?: string;
  command?: string;
  args?: string; // JSON array
  env_json?: string; // JSON object
  enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface RequestLog {
  id: number;
  request_id: string;
  timestamp: string;
  server_name: string;
  method: string;
  tool_name?: string;
  execution_time_ms: number;
  success: boolean;
  error_code?: number;
  error_message?: string;
  request_size: number;
  response_size: number;
  client_ip?: string;
}

let db: Database.Database | null = null;

export function initDatabase(dbPath?: string): Database.Database {
  const resolvedPath = dbPath || process.env.DB_PATH || path.join(__dirname, '../data/onering.sqlite');

  // Ensure directory exists
  const dir = path.dirname(resolvedPath);
  const fs = require('fs');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  db = new Database(resolvedPath);
  db.pragma('journal_mode = WAL');

  // Create servers table
  db.exec(`
    CREATE TABLE IF NOT EXISTS servers (
      name TEXT PRIMARY KEY,
      type TEXT NOT NULL CHECK(type IN ('http', 'stdio')),
      url TEXT,
      command TEXT,
      args TEXT,
      env_json TEXT,
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  // Create index for enabled servers
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_servers_enabled
    ON servers(enabled)
    WHERE enabled = 1
  `);

  // Create trigger to auto-update updated_at
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS update_servers_timestamp
    AFTER UPDATE ON servers
    BEGIN
      UPDATE servers SET updated_at = datetime('now') WHERE name = NEW.name;
    END
  `);

  // Create secrets table
  db.exec(`
    CREATE TABLE IF NOT EXISTS secrets (
      id TEXT PRIMARY KEY,
      name TEXT UNIQUE NOT NULL,
      encrypted_value TEXT NOT NULL,
      iv TEXT NOT NULL,
      auth_tag TEXT NOT NULL,
      salt TEXT NOT NULL,
      description TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      rotated_at TEXT
    )
  `);

  // Create index on name for faster lookups
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_secrets_name ON secrets(name)
  `);

  // Create audit log table
  db.exec(`
    CREATE TABLE IF NOT EXISTS secret_audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      action TEXT NOT NULL,
      secret_name TEXT NOT NULL,
      details TEXT,
      timestamp TEXT NOT NULL
    )
  `);

  // Create index on timestamp for faster queries
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON secret_audit_log(timestamp DESC)
  `);

  // Create request_logs table for MCP request/response logging
  db.exec(`
    CREATE TABLE IF NOT EXISTS request_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id TEXT NOT NULL,
      timestamp TEXT NOT NULL DEFAULT (datetime('now')),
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
    )
  `);

  // Create indexes for efficient queries
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_request_logs_timestamp
    ON request_logs(timestamp DESC)
  `);

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_request_logs_server
    ON request_logs(server_name, timestamp DESC)
  `);

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_request_logs_success
    ON request_logs(success, timestamp DESC)
  `);

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_request_logs_method
    ON request_logs(method, timestamp DESC)
  `);

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_request_logs_tool
    ON request_logs(tool_name, timestamp DESC)
    WHERE tool_name IS NOT NULL
  `);

  // Create trigger for automatic cleanup of old logs (default 7 days retention)
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS cleanup_old_request_logs
    AFTER INSERT ON request_logs
    BEGIN
      DELETE FROM request_logs
      WHERE timestamp < datetime('now', '-7 days');
    END
  `);

  console.log(`[DB] Database initialized at: ${resolvedPath}`);

  return db;
}

export function getDatabase(): Database.Database {
  if (!db) {
    throw new Error('Database not initialized. Call initDatabase() first.');
  }
  return db;
}

export function closeDatabase(): void {
  if (db) {
    db.close();
    db = null;
    console.log('[DB] Database connection closed');
  }
}
