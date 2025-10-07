/**
 * Process Manager for stdio-based MCP Servers
 *
 * Manages the lifecycle of child processes with automatic restart,
 * health monitoring, and graceful shutdown capabilities.
 */

import { spawn, ChildProcess } from 'child_process';
import { EventEmitter } from 'events';
import * as path from 'path';
import * as fs from 'fs';

// ============================================================================
// Types and Interfaces
// ============================================================================

export type ProcessState = 'stopped' | 'starting' | 'running' | 'failed';

export interface ProcessInfo {
  pid?: number;
  state: ProcessState;
  startTime?: Date;
  restartCount: number;
  lastError?: string;
}

interface ProcessConfig {
  serverName: string;
  command: string;
  args: string[];
  env?: Record<string, string>;
}

interface ManagedProcess {
  config: ProcessConfig;
  process?: ChildProcess;
  info: ProcessInfo;
  restartTimer?: NodeJS.Timeout;
  shutdownTimer?: NodeJS.Timeout;
  consecutiveFailures: number;
  isShuttingDown: boolean;
}

// ============================================================================
// Configuration Constants
// ============================================================================

const CONFIG = {
  MAX_RETRIES: 5,
  BACKOFF_INTERVALS: [1000, 2000, 4000, 8000, 16000], // milliseconds
  SHUTDOWN_TIMEOUT: 5000, // 5 seconds for graceful shutdown
  SIGKILL_TIMEOUT: 3000, // 3 seconds before SIGKILL after SIGTERM
  MAX_PROCESSES: 50, // Maximum number of concurrent processes
} as const;

// ============================================================================
// Process Manager Class
// ============================================================================

class ProcessManager extends EventEmitter {
  private processes: Map<string, ManagedProcess> = new Map();
  private isCleaningUp: boolean = false;

  /**
   * Start a new process with automatic restart capabilities
   */
  async startProcess(
    serverName: string,
    command: string,
    args: string[],
    env?: Record<string, string>
  ): Promise<void> {
    // Validate inputs
    this.validateServerName(serverName);
    this.validateCommand(command);
    this.validateArgs(args);

    // Check process limit
    const runningCount = Array.from(this.processes.values())
      .filter(p => p.info.state === 'running' || p.info.state === 'starting')
      .length;
    if (runningCount >= CONFIG.MAX_PROCESSES) {
      throw new Error(`Process limit reached: ${runningCount}/${CONFIG.MAX_PROCESSES} processes running`);
    }

    // Check if process already exists
    if (this.processes.has(serverName)) {
      const existing = this.processes.get(serverName)!;
      if (existing.info.state === 'running' || existing.info.state === 'starting') {
        throw new Error(`Process '${serverName}' is already running`);
      }
    }

    const config: ProcessConfig = {
      serverName,
      command,
      args,
      env: this.sanitizeEnv(env),
    };

    const managed: ManagedProcess = {
      config,
      info: {
        state: 'starting',
        restartCount: 0,
      },
      consecutiveFailures: 0,
      isShuttingDown: false,
    };

    this.processes.set(serverName, managed);
    this.log('info', `Starting process '${serverName}'`);

    try {
      await this.spawnProcess(managed);
    } catch (error) {
      managed.info.state = 'failed';
      managed.info.lastError = error instanceof Error ? error.message : String(error);
      throw error;
    }
  }

  /**
   * Stop a running process gracefully
   */
  async stopProcess(serverName: string): Promise<void> {
    const managed = this.processes.get(serverName);

    if (!managed) {
      throw new Error(`Process '${serverName}' not found`);
    }

    if (managed.info.state === 'stopped') {
      this.log('info', `Process '${serverName}' is already stopped`);
      return;
    }

    managed.isShuttingDown = true;

    // Clear any pending restart timers
    if (managed.restartTimer) {
      clearTimeout(managed.restartTimer);
      managed.restartTimer = undefined;
    }

    this.log('info', `Stopping process '${serverName}'`);

    try {
      await this.killProcess(managed);
      managed.info.state = 'stopped';
      managed.info.pid = undefined;
      this.log('info', `Process '${serverName}' stopped successfully`);
    } catch (error) {
      this.log('error', `Error stopping process '${serverName}': ${error}`);
      throw error;
    }
  }

  /**
   * Restart a process
   */
  async restartProcess(serverName: string): Promise<void> {
    const managed = this.processes.get(serverName);

    if (!managed) {
      throw new Error(`Process '${serverName}' not found`);
    }

    this.log('info', `Restarting process '${serverName}'`);

    // Stop the process first
    if (managed.info.state !== 'stopped') {
      await this.stopProcess(serverName);
    }

    // Reset restart count and failures on manual restart
    managed.info.restartCount = 0;
    managed.consecutiveFailures = 0;
    managed.isShuttingDown = false;

    // Start it again
    await this.spawnProcess(managed);
  }

  /**
   * Get information about a specific process
   */
  getProcessInfo(serverName: string): ProcessInfo | null {
    const managed = this.processes.get(serverName);
    return managed ? { ...managed.info } : null;
  }

  /**
   * Get all process information
   */
  getAllProcesses(): Map<string, ProcessInfo> {
    const result = new Map<string, ProcessInfo>();

    for (const [name, managed] of this.processes.entries()) {
      result.set(name, { ...managed.info });
    }

    return result;
  }

  /**
   * Clean up all processes on shutdown
   */
  async cleanupAll(): Promise<void> {
    if (this.isCleaningUp) {
      this.log('warn', 'Cleanup already in progress');
      return;
    }

    this.isCleaningUp = true;
    this.log('info', 'Cleaning up all processes');

    const stopPromises: Promise<void>[] = [];

    for (const [serverName, managed] of this.processes.entries()) {
      if (managed.info.state !== 'stopped') {
        stopPromises.push(
          this.stopProcess(serverName).catch(err => {
            this.log('error', `Error stopping ${serverName} during cleanup: ${err}`);
          })
        );
      }
    }

    await Promise.all(stopPromises);
    this.processes.clear();
    this.isCleaningUp = false;
    this.log('info', 'All processes cleaned up');
  }

  // ========================================================================
  // Private Methods
  // ========================================================================

  /**
   * Spawn the actual child process
   */
  private async spawnProcess(managed: ManagedProcess): Promise<void> {
    const { config } = managed;

    return new Promise((resolve, reject) => {
      try {
        // Prepare environment
        const processEnv = {
          ...process.env,
          ...config.env,
        };

        // Spawn the process
        const childProcess = spawn(config.command, config.args, {
          env: processEnv,
          stdio: ['pipe', 'pipe', 'pipe'], // stdin, stdout, stderr
          windowsHide: true,
        });

        managed.process = childProcess;
        managed.info.pid = childProcess.pid;
        managed.info.startTime = new Date();

        // Set up event listeners
        this.setupProcessListeners(managed);

        // Wait for process to start successfully
        const startTimeout = setTimeout(() => {
          if (managed.info.state === 'starting') {
            managed.info.state = 'running';
            this.log('info', `Process '${config.serverName}' started (PID: ${childProcess.pid})`);
            resolve();
          }
        }, 100); // Give it 100ms to fail immediately

        // Handle immediate failures
        childProcess.once('error', (error) => {
          clearTimeout(startTimeout);
          managed.info.state = 'failed';
          managed.info.lastError = error.message;
          this.log('error', `Failed to start process '${config.serverName}': ${error.message}`);
          reject(error);
        });

        childProcess.once('exit', (code, signal) => {
          clearTimeout(startTimeout);
          if (managed.info.state === 'starting') {
            const error = new Error(
              `Process '${config.serverName}' exited immediately (code: ${code}, signal: ${signal})`
            );
            managed.info.state = 'failed';
            managed.info.lastError = error.message;
            reject(error);
          }
        });

      } catch (error) {
        managed.info.state = 'failed';
        managed.info.lastError = error instanceof Error ? error.message : String(error);
        reject(error);
      }
    });
  }

  /**
   * Set up event listeners for a child process
   */
  private setupProcessListeners(managed: ManagedProcess): void {
    const { process: childProcess, config } = managed;

    if (!childProcess) return;

    // Handle process exit
    childProcess.on('exit', (code, signal) => {
      this.handleProcessExit(managed, code, signal);
    });

    // Handle process errors
    childProcess.on('error', (error) => {
      this.log('error', `Process '${config.serverName}' error: ${error.message}`);
      managed.info.lastError = error.message;
    });

    // Capture stderr for logging
    if (childProcess.stderr) {
      childProcess.stderr.on('data', (data) => {
        const message = data.toString().trim();
        if (message) {
          this.log('stderr', `[${config.serverName}] ${message}`);
        }
      });
    }

    // Optional: Log stdout for debugging
    if (childProcess.stdout) {
      childProcess.stdout.on('data', (data) => {
        const message = data.toString().trim();
        if (message) {
          this.emit('stdout', config.serverName, message);
        }
      });
    }
  }

  /**
   * Handle process exit event
   */
  private handleProcessExit(
    managed: ManagedProcess,
    code: number | null,
    signal: string | null
  ): void {
    const { config } = managed;

    this.log(
      'info',
      `Process '${config.serverName}' exited (code: ${code}, signal: ${signal})`
    );

    managed.info.pid = undefined;

    // If we're shutting down, don't restart
    if (managed.isShuttingDown || this.isCleaningUp) {
      managed.info.state = 'stopped';
      return;
    }

    // Check if exit was expected (graceful shutdown)
    if (code === 0) {
      managed.info.state = 'stopped';
      managed.consecutiveFailures = 0;
      return;
    }

    // Handle unexpected exit - attempt restart
    managed.consecutiveFailures++;
    managed.info.state = 'failed';
    managed.info.lastError = `Exited with code ${code}, signal ${signal}`;

    this.scheduleRestart(managed);
  }

  /**
   * Schedule a process restart with exponential backoff
   */
  private scheduleRestart(managed: ManagedProcess): void {
    const { config, consecutiveFailures, info } = managed;

    // Check if we've exceeded max retries
    if (consecutiveFailures > CONFIG.MAX_RETRIES) {
      this.log(
        'error',
        `Process '${config.serverName}' exceeded max retries (${CONFIG.MAX_RETRIES}). Giving up.`
      );
      managed.info.state = 'failed';
      this.emit('maxRetriesExceeded', config.serverName);
      return;
    }

    // Calculate backoff interval
    const backoffIndex = Math.min(consecutiveFailures - 1, CONFIG.BACKOFF_INTERVALS.length - 1);
    const backoffMs = CONFIG.BACKOFF_INTERVALS[backoffIndex];

    this.log(
      'info',
      `Scheduling restart for '${config.serverName}' in ${backoffMs}ms (attempt ${consecutiveFailures}/${CONFIG.MAX_RETRIES})`
    );

    // Schedule restart
    managed.restartTimer = setTimeout(async () => {
      managed.restartTimer = undefined;
      info.restartCount++;

      this.log('info', `Attempting restart of '${config.serverName}'`);

      try {
        await this.spawnProcess(managed);
        managed.consecutiveFailures = 0; // Reset on successful restart
      } catch (error) {
        this.log('error', `Restart failed for '${config.serverName}': ${error}`);
        // scheduleRestart will be called again via handleProcessExit
      }
    }, backoffMs);
  }

  /**
   * Kill a process gracefully (SIGTERM then SIGKILL)
   */
  private async killProcess(managed: ManagedProcess): Promise<void> {
    const { process: childProcess, config } = managed;

    if (!childProcess || !childProcess.pid) {
      return;
    }

    return new Promise((resolve) => {
      const cleanup = () => {
        if (managed.shutdownTimer) {
          clearTimeout(managed.shutdownTimer);
          managed.shutdownTimer = undefined;
        }
        resolve();
      };

      // Set up exit handler
      childProcess.once('exit', cleanup);

      // Send SIGTERM
      this.log('info', `Sending SIGTERM to '${config.serverName}' (PID: ${childProcess.pid})`);

      try {
        childProcess.kill('SIGTERM');
      } catch (error) {
        this.log('error', `Error sending SIGTERM: ${error}`);
        cleanup();
        return;
      }

      // Set timer for SIGKILL
      managed.shutdownTimer = setTimeout(() => {
        if (childProcess.killed || !childProcess.pid) {
          cleanup();
          return;
        }

        this.log('warn', `Process '${config.serverName}' did not exit gracefully, sending SIGKILL`);

        try {
          childProcess.kill('SIGKILL');
        } catch (error) {
          this.log('error', `Error sending SIGKILL: ${error}`);
        }

        // Force cleanup after SIGKILL
        setTimeout(cleanup, 1000);
      }, CONFIG.SIGKILL_TIMEOUT);
    });
  }

  // ========================================================================
  // Validation and Security
  // ========================================================================

  /**
   * Validate server name
   */
  private validateServerName(serverName: string): void {
    if (!serverName || typeof serverName !== 'string') {
      throw new Error('Server name must be a non-empty string');
    }

    if (!/^[a-zA-Z0-9_-]+$/.test(serverName)) {
      throw new Error('Server name must contain only alphanumeric characters, hyphens, and underscores');
    }
  }

  /**
   * Validate command path
   */
  private validateCommand(command: string): void {
    if (!command || typeof command !== 'string') {
      throw new Error('Command must be a non-empty string');
    }

    // Check if command contains shell metacharacters
    const dangerousChars = /[;&|`$<>(){}[\]!]/;
    if (dangerousChars.test(command)) {
      throw new Error('Command contains potentially dangerous shell metacharacters');
    }

    // Resolve absolute path if relative
    const resolvedPath = path.isAbsolute(command) ? command : path.resolve(command);

    // Check if file exists and is executable
    try {
      if (fs.existsSync(resolvedPath)) {
        const stats = fs.statSync(resolvedPath);
        if (!stats.isFile()) {
          throw new Error(`Command path '${command}' is not a file`);
        }
        // Check execute permissions (Unix-like systems)
        if (process.platform !== 'win32') {
          try {
            fs.accessSync(resolvedPath, fs.constants.X_OK);
          } catch {
            throw new Error(`Command '${command}' is not executable`);
          }
        }
      } else {
        throw new Error(`Command path '${command}' does not exist`);
      }
    } catch (error) {
      if (error instanceof Error && error.message.includes('Command')) {
        throw error;
      }
      throw new Error(`Could not verify command path '${command}': ${error}`);
    }
  }

  /**
   * Validate arguments array for dangerous flags
   */
  private validateArgs(args: string[]): void {
    if (!Array.isArray(args)) {
      throw new Error('Arguments must be an array');
    }

    // List of dangerous argument patterns
    const dangerousPatterns = [
      /^-e$/, /^--eval$/,           // eval flags
      /^-c$/, /^--command$/,         // command flags
      /^-p$/, /^--print$/,           // print/execute flags
      /^--exec$/,                    // exec flags
      /^-r$/, /^--require$/,         // require flags (can load arbitrary code)
    ];

    for (const arg of args) {
      if (typeof arg !== 'string') {
        throw new Error('All arguments must be strings');
      }

      // Check for dangerous flags
      for (const pattern of dangerousPatterns) {
        if (pattern.test(arg)) {
          throw new Error(`Dangerous argument flag detected: ${arg}`);
        }
      }

      // Check for shell metacharacters in arguments
      const dangerousChars = /[;&|`$<>(){}[\]!]/;
      if (dangerousChars.test(arg)) {
        this.log('warn', `Argument contains potentially dangerous characters: ${arg}`);
      }
    }
  }

  /**
   * Sanitize environment variables
   */
  private sanitizeEnv(env?: Record<string, string>): Record<string, string> | undefined {
    if (!env) return undefined;

    // Protected environment variables that should not be overridden
    const protectedVars = new Set([
      'PATH',
      'LD_PRELOAD',
      'LD_LIBRARY_PATH',
      'NODE_OPTIONS',
      'NODE_PATH',
      'DYLD_INSERT_LIBRARIES',
      'DYLD_LIBRARY_PATH',
      'PYTHONPATH',
      'RUBYLIB',
    ]);

    const sanitized: Record<string, string> = {};

    for (const [key, value] of Object.entries(env)) {
      // Validate key
      if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(key)) {
        this.log('warn', `Skipping invalid environment variable name: ${key}`);
        continue;
      }

      // Block protected variables
      if (protectedVars.has(key)) {
        this.log('warn', `Blocked attempt to override protected environment variable: ${key}`);
        continue;
      }

      // Ensure value is string
      if (typeof value !== 'string') {
        this.log('warn', `Converting non-string environment variable value for ${key}`);
        sanitized[key] = String(value);
      } else {
        sanitized[key] = value;
      }
    }

    return sanitized;
  }

  // ========================================================================
  // Logging
  // ========================================================================

  /**
   * Internal logging method
   */
  private log(level: 'info' | 'warn' | 'error' | 'stderr', message: string): void {
    const timestamp = new Date().toISOString();
    const logMessage = `[${timestamp}] [${level.toUpperCase()}] ${message}`;

    // Emit log event for external consumers
    this.emit('log', level, message, timestamp);

    // Also log to console for debugging
    switch (level) {
      case 'error':
        console.error(logMessage);
        break;
      case 'warn':
        console.warn(logMessage);
        break;
      case 'stderr':
        console.error(logMessage);
        break;
      default:
        console.log(logMessage);
    }
  }
}

// ============================================================================
// Singleton Instance and Exported Functions
// ============================================================================

const processManager = new ProcessManager();

// Handle process termination
let isShuttingDown = false;

const handleShutdown = async (signal: string) => {
  if (isShuttingDown) {
    console.log(`\nAlready shutting down, ignoring ${signal}...`);
    return;
  }
  isShuttingDown = true;
  console.log(`\nReceived ${signal}, cleaning up processes...`);
  try {
    await processManager.cleanupAll();
    process.exit(0);
  } catch (error) {
    console.error('Error during cleanup:', error);
    process.exit(1);
  }
};

process.on('SIGINT', () => handleShutdown('SIGINT'));
process.on('SIGTERM', () => handleShutdown('SIGTERM'));

// Exported functions
export async function startProcess(
  serverName: string,
  command: string,
  args: string[],
  env?: Record<string, string>
): Promise<void> {
  return processManager.startProcess(serverName, command, args, env);
}

export async function stopProcess(serverName: string): Promise<void> {
  return processManager.stopProcess(serverName);
}

export async function restartProcess(serverName: string): Promise<void> {
  return processManager.restartProcess(serverName);
}

export function getProcessInfo(serverName: string): ProcessInfo | null {
  return processManager.getProcessInfo(serverName);
}

export function getAllProcesses(): Map<string, ProcessInfo> {
  return processManager.getAllProcesses();
}

export async function cleanupAll(): Promise<void> {
  return processManager.cleanupAll();
}

// Export the manager instance for advanced usage
export { processManager };
