import { spawn, ChildProcess } from 'child_process';
import { MCPServer } from './db';
import { JSONRPCRequest, JSONRPCResponse } from './httpProxy';
import * as readline from 'readline';

const DEFAULT_TIMEOUT = 30000; // 30 seconds
const DEFAULT_STARTUP_TIMEOUT = 10000; // 10 seconds for process startup
const MAX_ACTIVE_PROCESSES = 50; // Maximum number of concurrent processes
const MAX_PENDING_REQUESTS_PER_PROCESS = 100; // Maximum pending requests per process
const MAX_STDERR_LINES = 50; // Maximum stderr lines to keep

interface StdioServerProcess {
  name: string;
  process: ChildProcess;
  requestMap: Map<string | number, PendingRequest>;
  isReady: boolean;
  startupError?: string;
  stderr: string[]; // Store recent stderr messages
}

interface PendingRequest {
  resolve: (response: JSONRPCResponse) => void;
  reject: (error: Error) => void;
  timeoutId: NodeJS.Timeout;
}

// Active stdio server processes
const activeProcesses = new Map<string, StdioServerProcess>();

/**
 * Parse command string with arguments, respecting quoted strings
 */
function parseCommand(command: string, args?: string): { cmd: string; args: string[] } {
  const parsedArgs: string[] = [];

  if (args) {
    try {
      const argsArray = JSON.parse(args);
      if (Array.isArray(argsArray)) {
        parsedArgs.push(...argsArray);
      }
    } catch (error) {
      console.error(`[StdioProxy] Failed to parse args JSON for command "${command}":`, error);
    }
  }

  return {
    cmd: command,
    args: parsedArgs,
  };
}

/**
 * Protected environment variables that must not be overridden
 */
const DANGEROUS_ENV_VARS = new Set([
  'PATH', 'LD_PRELOAD', 'LD_LIBRARY_PATH', 'DYLD_INSERT_LIBRARIES',
  'NODE_OPTIONS', 'PERL5OPT', 'PYTHONINSPECT', 'RUBYOPT',
  'BASH_ENV', 'ENV', 'SHELLOPTS', 'DYLD_LIBRARY_PATH',
  'NODE_PATH', 'PYTHONPATH', 'RUBYLIB',
]);

/**
 * Parse environment variables from JSON string with security validation
 */
function parseEnvironment(envJson?: string): Record<string, string> {
  if (!envJson) {
    return {};
  }

  try {
    const parsed = JSON.parse(envJson);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      console.error('[StdioProxy] Invalid environment JSON: expected object');
      return {};
    }

    const safeEnv: Record<string, string> = {};

    for (const [key, value] of Object.entries(parsed)) {
      // Validate key format (alphanumeric + underscore only)
      if (!/^[A-Z_][A-Z0-9_]*$/i.test(key)) {
        console.warn(`[StdioProxy] Rejected invalid env var name: ${key}`);
        continue;
      }

      // Block dangerous variables
      if (DANGEROUS_ENV_VARS.has(key.toUpperCase())) {
        console.warn(`[StdioProxy] Rejected dangerous env var: ${key}`);
        continue;
      }

      // Validate value is string and reasonable length
      if (typeof value !== 'string') {
        console.warn(`[StdioProxy] Rejected non-string env var value: ${key}`);
        continue;
      }

      if (value.length > 4096) {
        console.warn(`[StdioProxy] Rejected oversized env var: ${key}`);
        continue;
      }

      safeEnv[key] = value;
    }

    return safeEnv;
  } catch (error) {
    console.error('[StdioProxy] Failed to parse environment JSON:', error);
    return {};
  }
}

/**
 * Start a stdio-based MCP server process
 */
async function startProcess(server: MCPServer): Promise<StdioServerProcess> {
  if (!server.command) {
    throw new Error(`Server "${server.name}" has no command configured`);
  }

  const { cmd, args } = parseCommand(server.command, server.args);
  const env = parseEnvironment(server.env_json);

  // Use clean environment base with only essential system variables
  const processEnv = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    USER: process.env.USER,
    ...env, // Now contains only validated, safe variables
  };

  console.log(`[StdioProxy] Starting stdio server "${server.name}" with command: ${cmd} ${args.join(' ')}`);

  const childProcess = spawn(cmd, args, {
    env: processEnv,
    stdio: ['pipe', 'pipe', 'pipe'],
    shell: false, // Security: don't use shell to prevent injection
  });

  const serverProcess: StdioServerProcess = {
    name: server.name,
    process: childProcess,
    requestMap: new Map(),
    isReady: false,
    stderr: [],
  };

  // Handle process errors
  childProcess.on('error', (error) => {
    console.error(`[StdioProxy] Process error for "${server.name}":`, error);
    serverProcess.startupError = error.message;
    serverProcess.isReady = false;

    // Reject all pending requests
    for (const [id, pending] of serverProcess.requestMap.entries()) {
      clearTimeout(pending.timeoutId);
      pending.reject(new Error(`Process error: ${error.message}`));
      serverProcess.requestMap.delete(id);
    }
  });

  // Handle process exit
  childProcess.on('exit', (code, signal) => {
    console.log(`[StdioProxy] Process "${server.name}" exited with code ${code}, signal ${signal}`);
    serverProcess.isReady = false;

    // Reject all pending requests
    for (const [id, pending] of serverProcess.requestMap.entries()) {
      clearTimeout(pending.timeoutId);
      pending.reject(new Error(`Process exited unexpectedly: code=${code}, signal=${signal}`));
      serverProcess.requestMap.delete(id);
    }

    // Remove from active processes
    activeProcesses.delete(server.name);
  });

  // Parse stdout as line-delimited JSON
  const stdoutInterface = readline.createInterface({
    input: childProcess.stdout!,
    crlfDelay: Infinity,
  });

  stdoutInterface.on('line', (line: string) => {
    try {
      const response = JSON.parse(line) as JSONRPCResponse;

      // Mark server as ready on first successful response
      if (!serverProcess.isReady) {
        serverProcess.isReady = true;
        console.log(`[StdioProxy] Server "${server.name}" is ready`);
      }

      // Match response to pending request
      const requestId = response.id;
      if (requestId !== undefined && requestId !== null) {
        const pending = serverProcess.requestMap.get(requestId);
        if (pending) {
          clearTimeout(pending.timeoutId);
          pending.resolve(response);
          serverProcess.requestMap.delete(requestId);
        } else {
          console.warn(`[StdioProxy] Received response for unknown request ID: ${requestId}`);
        }
      } else {
        // Notification or response without ID
        console.log(`[StdioProxy] Received message without ID from "${server.name}":`, line);
      }
    } catch (error) {
      console.error(`[StdioProxy] Failed to parse stdout from "${server.name}":`, line, error);
    }
  });

  // Capture stderr for debugging
  const stderrInterface = readline.createInterface({
    input: childProcess.stderr!,
    crlfDelay: Infinity,
  });

  stderrInterface.on('line', (line: string) => {
    console.error(`[StdioProxy][${server.name}][stderr]:`, line);

    // Keep last MAX_STDERR_LINES for debugging
    serverProcess.stderr.push(line);
    if (serverProcess.stderr.length > MAX_STDERR_LINES) {
      serverProcess.stderr.shift();
    }
  });

  // Wait for process to be ready or timeout
  return new Promise<StdioServerProcess>((resolve, reject) => {
    const startupTimeout = setTimeout(() => {
      if (!serverProcess.isReady) {
        const errorMsg = serverProcess.startupError
          ? `Startup failed: ${serverProcess.startupError}`
          : 'Process startup timeout';

        childProcess.kill();
        reject(new Error(errorMsg));
      }
    }, DEFAULT_STARTUP_TIMEOUT);

    // Send initialize request to verify process is ready
    const initRequest: JSONRPCRequest = {
      jsonrpc: '2.0',
      id: 'init',
      method: 'initialize',
      params: {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: {
          name: 'OneRing MCP Hub',
          version: '1.0.0',
        },
      },
    };

    const initTimeout = setTimeout(() => {
      reject(new Error('Initialize request timeout'));
    }, DEFAULT_STARTUP_TIMEOUT);

    const initPending: PendingRequest = {
      resolve: (response) => {
        clearTimeout(initTimeout);
        clearTimeout(startupTimeout);

        if (response.error) {
          reject(new Error(`Initialize failed: ${response.error.message}`));
        } else {
          serverProcess.isReady = true;
          activeProcesses.set(server.name, serverProcess);
          resolve(serverProcess);
        }
      },
      reject: (error) => {
        clearTimeout(initTimeout);
        clearTimeout(startupTimeout);
        reject(error);
      },
      timeoutId: initTimeout,
    };

    serverProcess.requestMap.set('init', initPending);

    try {
      childProcess.stdin!.write(JSON.stringify(initRequest) + '\n');
    } catch (error) {
      clearTimeout(initTimeout);
      clearTimeout(startupTimeout);
      reject(error);
    }
  });
}

/**
 * Get or create stdio server process
 */
async function getOrCreateProcess(server: MCPServer): Promise<StdioServerProcess> {
  const existing = activeProcesses.get(server.name);

  if (existing && existing.isReady && existing.process.exitCode === null) {
    return existing;
  }

  // Check process limit
  if (activeProcesses.size >= MAX_ACTIVE_PROCESSES) {
    throw new Error(
      `Maximum active processes limit reached (${MAX_ACTIVE_PROCESSES}). ` +
      'Shutdown unused servers before starting new ones.'
    );
  }

  // Clean up old process if exists
  if (existing) {
    try {
      existing.process.kill();
    } catch (error) {
      console.warn(`[StdioProxy] Failed to kill existing process "${server.name}":`, error);
    }
    activeProcesses.delete(server.name);
  }

  // Start new process
  return await startProcess(server);
}

/**
 * Send JSON-RPC request to stdio MCP server
 */
export async function proxyStdioRequest(
  server: MCPServer,
  request: JSONRPCRequest,
  timeout: number = DEFAULT_TIMEOUT
): Promise<JSONRPCResponse> {
  if (!server.command) {
    return {
      jsonrpc: '2.0',
      id: request.id,
      error: {
        code: -32603,
        message: `Server "${server.name}" has no command configured`,
      },
    };
  }

  try {
    // Get or start the process
    const serverProcess = await getOrCreateProcess(server);

    // Check pending request limit
    if (serverProcess.requestMap.size >= MAX_PENDING_REQUESTS_PER_PROCESS) {
      return {
        jsonrpc: '2.0',
        id: request.id,
        error: {
          code: -32603,
          message: `Server "${server.name}" has too many pending requests (${serverProcess.requestMap.size}/${MAX_PENDING_REQUESTS_PER_PROCESS})`,
        },
      };
    }

    // Generate unique request ID if not provided using crypto
    const crypto = await import('crypto');
    const requestId = request.id ?? crypto.randomUUID();
    const requestWithId: JSONRPCRequest = {
      ...request,
      id: requestId,
    };

    // Create promise for response
    const responsePromise = new Promise<JSONRPCResponse>((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        serverProcess.requestMap.delete(requestId);
        reject(new Error(`Request timeout after ${timeout}ms`));
      }, timeout);

      const pending: PendingRequest = {
        resolve,
        reject,
        timeoutId,
      };

      serverProcess.requestMap.set(requestId, pending);
    });

    // Send request via stdin
    try {
      serverProcess.process.stdin!.write(JSON.stringify(requestWithId) + '\n');
    } catch (error: any) {
      serverProcess.requestMap.delete(requestId);
      throw new Error(`Failed to write to stdin: ${error.message}`);
    }

    // Wait for response
    try {
      return await responsePromise;
    } catch (error: any) {
      // Return JSON-RPC error response
      return {
        jsonrpc: '2.0',
        id: request.id,
        error: {
          code: -32603,
          message: error.message || 'Unknown error',
          data: {
            server: server.name,
            stderr: serverProcess.stderr.slice(-10), // Include last 10 stderr lines
          },
        },
      };
    }
  } catch (error: any) {
    console.error(`[StdioProxy] Error for server "${server.name}":`, error);

    return {
      jsonrpc: '2.0',
      id: request.id,
      error: {
        code: -32603,
        message: `Stdio proxy error: ${error.message}`,
        data: {
          server: server.name,
        },
      },
    };
  }
}

/**
 * Shutdown a specific stdio server process
 */
export function shutdownServer(serverName: string): void {
  const serverProcess = activeProcesses.get(serverName);

  if (serverProcess) {
    console.log(`[StdioProxy] Shutting down server "${serverName}"`);

    // Reject all pending requests
    for (const [id, pending] of serverProcess.requestMap.entries()) {
      clearTimeout(pending.timeoutId);
      pending.reject(new Error('Server shutting down'));
      serverProcess.requestMap.delete(id);
    }

    // Kill process
    try {
      serverProcess.process.kill('SIGTERM');

      // Force kill after 5 seconds
      setTimeout(() => {
        if (serverProcess.process.exitCode === null) {
          serverProcess.process.kill('SIGKILL');
        }
      }, 5000);
    } catch (error) {
      console.error(`[StdioProxy] Error killing process "${serverName}":`, error);
    }

    activeProcesses.delete(serverName);
  }
}

/**
 * Shutdown all stdio server processes
 */
export function shutdownAll(): void {
  console.log('[StdioProxy] Shutting down all stdio servers');

  for (const serverName of activeProcesses.keys()) {
    shutdownServer(serverName);
  }
}

/**
 * Get status of stdio servers
 */
export function getServerStatus(serverName?: string): Record<string, any> {
  if (serverName) {
    const serverProcess = activeProcesses.get(serverName);
    if (!serverProcess) {
      return { status: 'not_running' };
    }

    return {
      status: serverProcess.isReady ? 'ready' : 'starting',
      pid: serverProcess.process.pid,
      pendingRequests: serverProcess.requestMap.size,
      recentStderr: serverProcess.stderr.slice(-5),
    };
  }

  // Return status for all servers
  const status: Record<string, any> = {};
  for (const [name, serverProcess] of activeProcesses.entries()) {
    status[name] = {
      status: serverProcess.isReady ? 'ready' : 'starting',
      pid: serverProcess.process.pid,
      pendingRequests: serverProcess.requestMap.size,
    };
  }

  return status;
}
