# Process Manager Documentation

A production-ready process manager for managing stdio-based MCP (Model Context Protocol) servers and other child processes in Node.js/TypeScript applications.

## Table of Contents

- [Features](#features)
- [Installation](#installation)
- [Quick Start](#quick-start)
- [API Reference](#api-reference)
- [Architecture](#architecture)
- [Process Lifecycle](#process-lifecycle)
- [Error Handling](#error-handling)
- [Security](#security)
- [Best Practices](#best-practices)
- [Troubleshooting](#troubleshooting)

## Features

### Core Features

- **Process Lifecycle Management**: Complete control over child process lifecycle (start, stop, restart)
- **Automatic Restart**: Exponential backoff retry mechanism for failed processes
- **Health Monitoring**: Track process state, uptime, and restart counts
- **Graceful Shutdown**: SIGTERM followed by SIGKILL with configurable timeouts
- **Process Registry**: Centralized tracking of all managed processes
- **Event-Driven**: EventEmitter-based architecture for logging and monitoring
- **Type-Safe**: Full TypeScript support with strict typing

### Production-Ready

- **Security Hardening**: Input validation, command sanitization, environment variable filtering
- **Error Recovery**: Handles unexpected exits, crashes, and failures
- **Resource Management**: Proper cleanup on shutdown, no zombie processes
- **Logging**: Comprehensive logging of all process events
- **Scalable**: Manage multiple processes simultaneously

## Installation

```bash
# Copy the processManager.ts file to your project
cp processManager.ts /path/to/your/project/

# Install dependencies (if not already installed)
npm install --save-dev @types/node
```

## Quick Start

### Basic Usage

```typescript
import {
  startProcess,
  stopProcess,
  getProcessInfo,
  cleanupAll,
} from './processManager';

// Start a process
await startProcess(
  'my-server',
  'node',
  ['server.js'],
  { PORT: '3000' }
);

// Check status
const info = getProcessInfo('my-server');
console.log(info); // { pid: 12345, state: 'running', ... }

// Stop the process
await stopProcess('my-server');

// Cleanup on shutdown
process.on('SIGINT', async () => {
  await cleanupAll();
  process.exit(0);
});
```

### Managing MCP Servers

```typescript
// Start filesystem MCP server
await startProcess(
  'mcp-filesystem',
  'npx',
  ['-y', '@modelcontextprotocol/server-filesystem', '/home/user/docs'],
  { LOG_LEVEL: 'debug' }
);

// Start GitHub MCP server
await startProcess(
  'mcp-github',
  'npx',
  ['-y', '@modelcontextprotocol/server-github'],
  { GITHUB_TOKEN: process.env.GITHUB_TOKEN }
);

// Monitor all processes
const processes = getAllProcesses();
for (const [name, info] of processes.entries()) {
  console.log(`${name}: ${info.state} (PID: ${info.pid})`);
}
```

## API Reference

### Functions

#### `startProcess(serverName, command, args, env?)`

Start a new managed process.

**Parameters:**
- `serverName` (string): Unique identifier for the process
- `command` (string): Command to execute (e.g., 'node', 'npx', 'python')
- `args` (string[]): Command arguments
- `env` (Record<string, string>, optional): Environment variables

**Returns:** `Promise<void>`

**Throws:** Error if validation fails or process fails to start

**Example:**
```typescript
await startProcess(
  'api-server',
  'node',
  ['dist/server.js'],
  { NODE_ENV: 'production', PORT: '8080' }
);
```

---

#### `stopProcess(serverName)`

Stop a running process gracefully.

**Parameters:**
- `serverName` (string): Name of the process to stop

**Returns:** `Promise<void>`

**Behavior:**
1. Sends SIGTERM signal
2. Waits up to 3 seconds for graceful shutdown
3. Sends SIGKILL if process doesn't exit
4. Clears any pending restart timers

**Example:**
```typescript
await stopProcess('api-server');
```

---

#### `restartProcess(serverName)`

Restart a managed process.

**Parameters:**
- `serverName` (string): Name of the process to restart

**Returns:** `Promise<void>`

**Behavior:**
1. Stops the process (if running)
2. Resets restart count and failure tracking
3. Starts the process with original configuration

**Example:**
```typescript
await restartProcess('api-server');
```

---

#### `getProcessInfo(serverName)`

Get current information about a process.

**Parameters:**
- `serverName` (string): Name of the process

**Returns:** `ProcessInfo | null`

**ProcessInfo Structure:**
```typescript
{
  pid?: number;              // Process ID
  state: ProcessState;        // 'stopped' | 'starting' | 'running' | 'failed'
  startTime?: Date;          // When process was started
  restartCount: number;      // Number of automatic restarts
  lastError?: string;        // Last error message (if any)
}
```

**Example:**
```typescript
const info = getProcessInfo('api-server');
if (info?.state === 'running') {
  console.log(`Server running with PID ${info.pid}`);
}
```

---

#### `getAllProcesses()`

Get information about all managed processes.

**Returns:** `Map<string, ProcessInfo>`

**Example:**
```typescript
const processes = getAllProcesses();
console.log(`Managing ${processes.size} processes`);

for (const [name, info] of processes.entries()) {
  console.log(`${name}: ${info.state}`);
}
```

---

#### `cleanupAll()`

Stop and cleanup all managed processes.

**Returns:** `Promise<void>`

**Behavior:**
- Stops all running processes gracefully
- Clears the process registry
- Should be called during application shutdown

**Example:**
```typescript
// In your application shutdown handler
process.on('SIGTERM', async () => {
  console.log('Shutting down...');
  await cleanupAll();
  process.exit(0);
});
```

---

### Events

The process manager emits events via the `processManager` instance:

```typescript
import { processManager } from './processManager';

// Log events
processManager.on('log', (level, message, timestamp) => {
  console.log(`[${timestamp}] ${level}: ${message}`);
});

// Max retries exceeded
processManager.on('maxRetriesExceeded', (serverName) => {
  console.error(`Server ${serverName} failed permanently`);
  // Send alert, notification, etc.
});

// Process stdout (if captured)
processManager.on('stdout', (serverName, message) => {
  console.log(`[${serverName}] ${message}`);
});
```

**Available Events:**
- `log`: (level: string, message: string, timestamp: string) - All log messages
- `maxRetriesExceeded`: (serverName: string) - When max retries limit is reached
- `stdout`: (serverName: string, message: string) - Process stdout data

## Architecture

### Component Overview

```
┌─────────────────────────────────────────────────────────────┐
│                     Process Manager                          │
├─────────────────────────────────────────────────────────────┤
│                                                               │
│  ┌──────────────────┐      ┌──────────────────┐            │
│  │  Process Registry │      │  Event Emitter   │            │
│  │  (Map Storage)    │      │  (Logging/Events)│            │
│  └──────────────────┘      └──────────────────┘            │
│                                                               │
│  ┌──────────────────────────────────────────────────────┐  │
│  │             Managed Processes                         │  │
│  ├──────────────────────────────────────────────────────┤  │
│  │  Process 1  │  Process 2  │  Process 3  │  ...        │  │
│  │  - Config   │  - Config   │  - Config   │             │  │
│  │  - State    │  - State    │  - State    │             │  │
│  │  - Child    │  - Child    │  - Child    │             │  │
│  └──────────────────────────────────────────────────────┘  │
│                                                               │
│  ┌──────────────────────────────────────────────────────┐  │
│  │             Supervision System                        │  │
│  ├──────────────────────────────────────────────────────┤  │
│  │  - Exit Monitoring                                    │  │
│  │  - Auto-Restart Logic                                 │  │
│  │  - Exponential Backoff                                │  │
│  │  - Failure Tracking                                   │  │
│  └──────────────────────────────────────────────────────┘  │
│                                                               │
└─────────────────────────────────────────────────────────────┘
```

### State Machine

```
┌─────────┐
│ stopped │
└────┬────┘
     │ startProcess()
     v
┌──────────┐
│ starting │────────┐
└────┬─────┘        │ spawn fails
     │ spawn ok     │
     v              v
┌─────────┐    ┌────────┐
│ running │───>│ failed │
└────┬────┘    └───┬────┘
     │              │
     │ exit(0)      │ auto-restart
     v              v
┌─────────┐    ┌──────────┐
│ stopped │    │ starting │
└─────────┘    └──────────┘
```

## Process Lifecycle

### 1. Starting a Process

```typescript
await startProcess('server', 'node', ['app.js']);
```

**Steps:**
1. Validate server name (alphanumeric, hyphens, underscores only)
2. Validate command (no shell metacharacters)
3. Sanitize environment variables
4. Create managed process entry
5. Spawn child process
6. Set up event listeners
7. Wait 100ms for immediate failures
8. Transition to 'running' state

### 2. Process Monitoring

The manager automatically monitors all processes:

- Captures exit events
- Logs stderr output
- Tracks process state
- Monitors for crashes

### 3. Automatic Restart

When a process exits unexpectedly:

1. Mark process as 'failed'
2. Increment consecutive failure count
3. Check if max retries exceeded
4. Calculate backoff interval
5. Schedule restart

**Backoff Intervals:**
- 1st retry: 1 second
- 2nd retry: 2 seconds
- 3rd retry: 4 seconds
- 4th retry: 8 seconds
- 5th retry: 16 seconds
- After 5 retries: Process marked as permanently failed

### 4. Graceful Shutdown

```typescript
await stopProcess('server');
```

**Steps:**
1. Mark process as shutting down
2. Clear any pending restart timers
3. Send SIGTERM signal
4. Wait up to 3 seconds
5. Send SIGKILL if still running
6. Update state to 'stopped'

## Error Handling

### Input Validation Errors

```typescript
try {
  await startProcess('invalid name!', 'node', []);
} catch (error) {
  // Error: Server name must contain only alphanumeric characters...
}
```

### Process Start Failures

```typescript
try {
  await startProcess('server', '/nonexistent/command', []);
} catch (error) {
  // Error: Failed to start process 'server': ...
  const info = getProcessInfo('server');
  console.log(info?.lastError); // Details about the failure
}
```

### Automatic Restart on Crash

```typescript
// Process crashes - automatically restarted
processManager.on('log', (level, message) => {
  if (message.includes('Attempting restart')) {
    console.log('Process is being restarted automatically');
  }
});
```

### Max Retries Exceeded

```typescript
processManager.on('maxRetriesExceeded', (serverName) => {
  console.error(`${serverName} has failed permanently`);

  // Send alert
  sendAlert(`Critical: ${serverName} unable to recover`);

  // You might want to try a different recovery strategy
  // or notify an administrator
});
```

## Security

### Input Validation

**Server Name:**
- Must be non-empty string
- Only alphanumeric characters, hyphens, and underscores
- Prevents path traversal and injection attacks

**Command:**
- Validated for dangerous shell metacharacters
- Rejects: `;`, `&`, `|`, `` ` ``, `$`, `<`, `>`, `(`, `)`, `{`, `}`, `[`, `]`, `!`
- Path resolution and existence checking

**Environment Variables:**
- Key validation: Must match `^[a-zA-Z_][a-zA-Z0-9_]*$`
- Value sanitization: Converted to strings
- Invalid entries are logged and skipped

### Process Isolation

```typescript
// Processes are spawned with:
spawn(command, args, {
  stdio: ['pipe', 'pipe', 'pipe'], // No TTY access
  windowsHide: true,                // Hide console windows
  env: sanitizedEnv,                // Controlled environment
});
```

### No Shell Injection

The manager uses `spawn()` directly, **not** `exec()`:
- Arguments are passed as array, not concatenated string
- No shell interpretation
- Prevents command injection

### Best Practices

1. **Never pass user input directly as commands**
   ```typescript
   // BAD
   await startProcess('user-server', userInput, []);

   // GOOD
   const allowedCommands = ['node', 'python3', 'npx'];
   if (allowedCommands.includes(userCommand)) {
     await startProcess('user-server', userCommand, validatedArgs);
   }
   ```

2. **Validate environment variables**
   ```typescript
   // Filter sensitive data
   const safeEnv = {
     NODE_ENV: process.env.NODE_ENV,
     LOG_LEVEL: 'info',
     // Don't pass everything from process.env
   };

   await startProcess('server', 'node', ['app.js'], safeEnv);
   ```

3. **Use absolute paths for commands**
   ```typescript
   // GOOD
   await startProcess('server', '/usr/bin/node', ['app.js']);

   // ACCEPTABLE (resolved by PATH)
   await startProcess('server', 'node', ['app.js']);
   ```

## Best Practices

### 1. Process Naming

```typescript
// Use descriptive, hierarchical names
await startProcess('mcp-filesystem-docs', ...);
await startProcess('mcp-filesystem-projects', ...);
await startProcess('mcp-github-personal', ...);

// Not recommended
await startProcess('server1', ...);
await startProcess('proc', ...);
```

### 2. Environment Configuration

```typescript
// Create a config object
const serverConfig = {
  command: 'node',
  args: ['server.js'],
  env: {
    NODE_ENV: process.env.NODE_ENV || 'production',
    PORT: '3000',
    LOG_LEVEL: 'info',
    DATABASE_URL: process.env.DATABASE_URL,
  },
};

await startProcess('api', serverConfig.command, serverConfig.args, serverConfig.env);
```

### 3. Error Handling

```typescript
// Always handle startup errors
try {
  await startProcess('critical-service', 'node', ['service.js']);
} catch (error) {
  console.error('Failed to start critical service:', error);

  // Notify administrators
  await notifyError(error);

  // Potentially exit application
  process.exit(1);
}
```

### 4. Health Monitoring

```typescript
// Periodic health checks
setInterval(async () => {
  const info = getProcessInfo('api-server');

  if (!info || info.state !== 'running') {
    console.warn('API server is not running!');

    // Attempt manual restart
    try {
      await restartProcess('api-server');
    } catch (error) {
      console.error('Manual restart failed:', error);
    }
  }
}, 30000); // Every 30 seconds
```

### 5. Graceful Shutdown

```typescript
// Handle multiple shutdown signals
const shutdown = async () => {
  console.log('Shutting down gracefully...');

  try {
    await cleanupAll();
    console.log('All processes stopped');
    process.exit(0);
  } catch (error) {
    console.error('Error during shutdown:', error);
    process.exit(1);
  }
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.on('SIGHUP', shutdown);
```

### 6. Logging

```typescript
// Set up comprehensive logging
processManager.on('log', (level, message, timestamp) => {
  // Send to logging service
  logger.log({
    timestamp,
    level,
    message,
    service: 'process-manager',
  });
});

// Track metrics
let restartCount = 0;
processManager.on('log', (level, message) => {
  if (message.includes('Attempting restart')) {
    restartCount++;
    metrics.increment('process.restarts');
  }
});
```

## Troubleshooting

### Process Won't Start

**Symptoms:** `startProcess()` throws error immediately

**Possible Causes:**
1. Invalid command or path
2. Missing dependencies
3. Permission issues
4. Port already in use

**Solutions:**
```typescript
// Check the error message
try {
  await startProcess('server', 'node', ['app.js']);
} catch (error) {
  console.error('Start failed:', error.message);

  // Check process info for details
  const info = getProcessInfo('server');
  console.log('Last error:', info?.lastError);
}

// Verify command exists
import { execSync } from 'child_process';
try {
  execSync('which node'); // On Unix
  console.log('Node.js is available');
} catch {
  console.error('Node.js not found in PATH');
}
```

### Process Keeps Restarting

**Symptoms:** High restart count, process in 'failed' state

**Possible Causes:**
1. Application error on startup
2. Missing configuration
3. Resource unavailability

**Solutions:**
```typescript
// Check stderr logs
processManager.on('log', (level, message) => {
  if (level === 'stderr') {
    console.error('Process error:', message);
  }
});

// Check restart count
const info = getProcessInfo('problematic-server');
if (info && info.restartCount > 3) {
  console.warn(`Server has restarted ${info.restartCount} times`);

  // Disable automatic restart
  await stopProcess('problematic-server');

  // Investigate the issue
  console.log('Last error:', info.lastError);
}
```

### Process Won't Stop

**Symptoms:** `stopProcess()` hangs or takes too long

**Possible Causes:**
1. Process not responding to SIGTERM
2. Shutdown timeout too short
3. Process in zombie state

**Solutions:**
```typescript
// Increase timeout by modifying CONFIG in processManager.ts
const CONFIG = {
  SIGKILL_TIMEOUT: 10000, // Increase from 3s to 10s
};

// Or force kill
import { processManager } from './processManager';
const managed = processManager['processes'].get('stubborn-server');
if (managed?.process) {
  managed.process.kill('SIGKILL');
}
```

### Memory Leaks

**Symptoms:** Process manager memory usage grows over time

**Possible Causes:**
1. Event listeners not cleaned up
2. Processes not properly stopped
3. Timers not cleared

**Solutions:**
```typescript
// Ensure cleanup on shutdown
process.on('exit', async () => {
  await cleanupAll();
});

// Remove event listeners when done
const handler = (level, message) => {
  console.log(message);
};

processManager.on('log', handler);

// Later...
processManager.off('log', handler);
```

### High CPU Usage

**Symptoms:** Process manager consuming too much CPU

**Possible Causes:**
1. Too many rapid restarts
2. Logging too verbose
3. Health checks too frequent

**Solutions:**
```typescript
// Increase backoff intervals in CONFIG
const CONFIG = {
  BACKOFF_INTERVALS: [2000, 5000, 10000, 20000, 40000],
};

// Reduce logging
processManager.removeAllListeners('log');

// Throttle health checks
let lastCheck = 0;
const checkInterval = 60000; // 1 minute

setInterval(() => {
  const now = Date.now();
  if (now - lastCheck > checkInterval) {
    // Perform health check
    lastCheck = now;
  }
}, 10000);
```

## Configuration

### Customizing Retry Behavior

Edit the `CONFIG` constant in `processManager.ts`:

```typescript
const CONFIG = {
  MAX_RETRIES: 5,                                    // Maximum restart attempts
  BACKOFF_INTERVALS: [1000, 2000, 4000, 8000, 16000], // Backoff times in ms
  SHUTDOWN_TIMEOUT: 5000,                             // Overall shutdown timeout
  SIGKILL_TIMEOUT: 3000,                              // Time before SIGKILL
} as const;
```

### Example: More Aggressive Restarts

```typescript
const CONFIG = {
  MAX_RETRIES: 10,
  BACKOFF_INTERVALS: [500, 1000, 2000, 3000, 5000],
  SHUTDOWN_TIMEOUT: 10000,
  SIGKILL_TIMEOUT: 5000,
};
```

### Example: More Conservative Restarts

```typescript
const CONFIG = {
  MAX_RETRIES: 3,
  BACKOFF_INTERVALS: [5000, 15000, 30000],
  SHUTDOWN_TIMEOUT: 30000,
  SIGKILL_TIMEOUT: 10000,
};
```

## Testing

Run the test suite:

```bash
npx ts-node processManager.test.ts
```

Run specific examples:

```bash
npx ts-node processManager.examples.ts
```

## License

This code is provided as-is for use in your projects.

## Support

For issues or questions, refer to the inline code documentation or the examples provided.
