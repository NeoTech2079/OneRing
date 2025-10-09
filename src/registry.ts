import { getDatabase, MCPServer } from './db';
import { isPrivateIP, validateServerName } from './utils/security';

// Re-export MCPServer type for use in other modules
export type { MCPServer } from './db';

export interface CreateServerInput {
  name: string;
  type: 'http' | 'stdio';
  url?: string;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  enabled?: boolean;
}

export interface UpdateServerInput {
  type?: 'http' | 'stdio';
  url?: string;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  enabled?: boolean;
}

class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

function validateServerInput(input: CreateServerInput): void {
  // Validate server name
  try {
    validateServerName(input.name);
  } catch (error: any) {
    throw new ValidationError(error.message);
  }

  if (!input.type || !['http', 'stdio'].includes(input.type)) {
    throw new ValidationError('Server type must be "http" or "stdio"');
  }

  if (input.type === 'http') {
    if (!input.url || input.url.trim().length === 0) {
      throw new ValidationError('URL is required for HTTP servers');
    }

    // Validate URL format and security
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(input.url);
    } catch {
      throw new ValidationError('Invalid URL format');
    }

    // Security: Only allow HTTP/HTTPS protocols
    if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
      throw new ValidationError('Only HTTP and HTTPS protocols are allowed');
    }

    // Security: Block private/internal IP addresses and localhost
    if (isPrivateIP(parsedUrl.hostname)) {
      throw new ValidationError('URLs pointing to private/internal IP addresses are not allowed');
    }

    // Security: Block common cloud metadata endpoints
    if (parsedUrl.hostname.includes('metadata') || parsedUrl.hostname === '169.254.169.254') {
      throw new ValidationError('Access to metadata services is not allowed');
    }
  }

  if (input.type === 'stdio') {
    if (!input.command || input.command.trim().length === 0) {
      throw new ValidationError('Command is required for stdio servers');
    }
  }
}

export function addServer(input: CreateServerInput): MCPServer {
  validateServerInput(input);

  const db = getDatabase();

  const argsJson = input.args ? JSON.stringify(input.args) : null;
  const envJson = input.env ? JSON.stringify(input.env) : null;

  const stmt = db.prepare(`
    INSERT INTO servers (name, type, url, command, args, env_json, enabled)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  try {
    stmt.run(
      input.name,
      input.type,
      input.url || null,
      input.command || null,
      argsJson,
      envJson,
      input.enabled !== false ? 1 : 0
    );
  } catch (error: any) {
    if (error.code === 'SQLITE_CONSTRAINT') {
      throw new ValidationError(`Server with name "${input.name}" already exists`);
    }
    throw error;
  }

  const server = getServer(input.name);
  if (!server) {
    throw new Error('Failed to retrieve created server');
  }

  console.log(`[Registry] Server "${input.name}" added successfully`);

  // Broadcast server added event via WebSocket
  try {
    const { broadcastEvent } = require('./websocket');
    broadcastEvent('server:added', server);
  } catch (error) {
    // Silently fail if WebSocket not available
  }

  return server;
}

export function listServers(enabledOnly: boolean = false): MCPServer[] {
  const db = getDatabase();

  const query = enabledOnly
    ? 'SELECT * FROM servers WHERE enabled = 1 ORDER BY name'
    : 'SELECT * FROM servers ORDER BY name';

  const servers = db.prepare(query).all() as MCPServer[];
  return servers;
}

export function getServer(name: string): MCPServer | null {
  const db = getDatabase();

  const server = db.prepare('SELECT * FROM servers WHERE name = ?').get(name) as MCPServer | undefined;
  return server || null;
}

export function updateServer(name: string, updates: UpdateServerInput): MCPServer {
  const existing = getServer(name);
  if (!existing) {
    throw new ValidationError(`Server "${name}" not found`);
  }

  // Validate updates
  if (updates.type && !['http', 'stdio'].includes(updates.type)) {
    throw new ValidationError('Server type must be "http" or "stdio"');
  }

  const finalType = updates.type || existing.type;

  if (finalType === 'http' && updates.url) {
    try {
      new URL(updates.url);
    } catch {
      throw new ValidationError('Invalid URL format');
    }
  }

  const db = getDatabase();

  const fields: string[] = [];
  const values: any[] = [];

  if (updates.type !== undefined) {
    fields.push('type = ?');
    values.push(updates.type);
  }
  if (updates.url !== undefined) {
    fields.push('url = ?');
    values.push(updates.url);
  }
  if (updates.command !== undefined) {
    fields.push('command = ?');
    values.push(updates.command);
  }
  if (updates.args !== undefined) {
    fields.push('args = ?');
    values.push(JSON.stringify(updates.args));
  }
  if (updates.env !== undefined) {
    fields.push('env_json = ?');
    values.push(JSON.stringify(updates.env));
  }
  if (updates.enabled !== undefined) {
    fields.push('enabled = ?');
    values.push(updates.enabled ? 1 : 0);
  }

  if (fields.length === 0) {
    return existing;
  }

  values.push(name);

  const stmt = db.prepare(`
    UPDATE servers
    SET ${fields.join(', ')}
    WHERE name = ?
  `);

  stmt.run(...values);

  const updated = getServer(name);
  if (!updated) {
    throw new Error('Failed to retrieve updated server');
  }

  console.log(`[Registry] Server "${name}" updated successfully`);

  // Broadcast appropriate event based on update type
  try {
    const { broadcastEvent } = require('./websocket');
    if (updates.enabled !== undefined) {
      broadcastEvent(updates.enabled ? 'server:enabled' : 'server:disabled', updated);
    } else {
      broadcastEvent('server:updated', updated);
    }
  } catch (error) {
    // Silently fail if WebSocket not available
  }

  return updated;
}

export function deleteServer(name: string): boolean {
  const db = getDatabase();

  const stmt = db.prepare('DELETE FROM servers WHERE name = ?');
  const result = stmt.run(name);

  if (result.changes === 0) {
    return false;
  }

  console.log(`[Registry] Server "${name}" deleted successfully`);

  // Broadcast server deleted event via WebSocket
  try {
    const { broadcastEvent } = require('./websocket');
    broadcastEvent('server:deleted', { name });
  } catch (error) {
    // Silently fail if WebSocket not available
  }

  return true;
}

export function enableServer(name: string): MCPServer {
  return updateServer(name, { enabled: true });
}

export function disableServer(name: string): MCPServer {
  return updateServer(name, { enabled: false });
}
