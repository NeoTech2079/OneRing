# Process Manager - Quick Start Guide

Get up and running with the Process Manager in 5 minutes.

## Prerequisites

- Node.js 16+ installed
- TypeScript knowledge (basic)
- npm or yarn package manager

## Installation

### Step 1: Set Up Project

```bash
# Create a new directory (or use existing project)
mkdir my-mcp-project
cd my-mcp-project

# Initialize npm project
npm init -y

# Install dependencies
npm install --save-dev typescript @types/node ts-node
```

### Step 2: Copy Process Manager Files

```bash
# Copy the process manager
cp /path/to/processManager.ts ./

# Optional: Copy examples and tests
cp /path/to/processManager.examples.ts ./
cp /path/to/processManager.test.ts ./

# Optional: Copy config files
cp /path/to/tsconfig.json.example ./tsconfig.json
```

### Step 3: Configure TypeScript

Create or update `tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2020",
    "module": "commonjs",
    "moduleResolution": "node",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "outDir": "./dist"
  }
}
```

## Basic Usage

### Example 1: Start a Simple Server

Create `app.ts`:

```typescript
import {
  startProcess,
  stopProcess,
  getProcessInfo,
  cleanupAll,
} from './processManager';

async function main() {
  try {
    // Start a Node.js HTTP server
    console.log('Starting server...');

    await startProcess(
      'http-server',
      'node',
      ['-e', `
        const http = require('http');
        const server = http.createServer((req, res) => {
          res.writeHead(200);
          res.end('Hello World');
        });
        server.listen(3000, () => console.log('Server running on port 3000'));
      `]
    );

    // Check status
    const info = getProcessInfo('http-server');
    console.log('Server started:', info);

    // Keep running for 10 seconds
    await new Promise(resolve => setTimeout(resolve, 10000));

    // Stop the server
    console.log('Stopping server...');
    await stopProcess('http-server');

    console.log('Done!');
  } catch (error) {
    console.error('Error:', error);
  }
}

// Handle shutdown
process.on('SIGINT', async () => {
  console.log('\nShutting down...');
  await cleanupAll();
  process.exit(0);
});

main();
```

Run it:

```bash
npx ts-node app.ts
```

### Example 2: Manage MCP Servers

Create `mcp-servers.ts`:

```typescript
import {
  startProcess,
  getAllProcesses,
  cleanupAll,
  processManager,
} from './processManager';

async function startMCPServers() {
  console.log('Starting MCP servers...\n');

  // Start filesystem server
  await startProcess(
    'mcp-filesystem',
    'npx',
    ['-y', '@modelcontextprotocol/server-filesystem', process.env.HOME + '/Documents'],
    { LOG_LEVEL: 'info' }
  );
  console.log('✓ Filesystem server started');

  // Start GitHub server (if token available)
  if (process.env.GITHUB_TOKEN) {
    await startProcess(
      'mcp-github',
      'npx',
      ['-y', '@modelcontextprotocol/server-github'],
      { GITHUB_TOKEN: process.env.GITHUB_TOKEN }
    );
    console.log('✓ GitHub server started');
  }

  // Start memory server
  await startProcess(
    'mcp-memory',
    'npx',
    ['-y', '@modelcontextprotocol/server-memory']
  );
  console.log('✓ Memory server started');

  console.log('\nAll servers running!\n');
}

async function monitorServers() {
  setInterval(() => {
    const processes = getAllProcesses();

    console.clear();
    console.log('=== MCP Server Status ===\n');

    for (const [name, info] of processes.entries()) {
      const status = info.state === 'running' ? '✓' : '✗';
      console.log(`${status} ${name}: ${info.state} (PID: ${info.pid || 'N/A'})`);
    }

    console.log('\nPress Ctrl+C to stop all servers');
  }, 2000);
}

async function main() {
  try {
    await startMCPServers();
    await monitorServers();
  } catch (error) {
    console.error('Error:', error);
    await cleanupAll();
    process.exit(1);
  }
}

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('\n\nStopping all servers...');
  await cleanupAll();
  console.log('All servers stopped');
  process.exit(0);
});

main();
```

Run it:

```bash
# Set environment variables (optional)
export GITHUB_TOKEN="your-token-here"

# Start the servers
npx ts-node mcp-servers.ts
```

### Example 3: With Auto-Restart

Create `robust-server.ts`:

```typescript
import {
  startProcess,
  processManager,
  cleanupAll,
} from './processManager';

async function main() {
  // Listen to events
  processManager.on('log', (level, message) => {
    if (level === 'error' || message.includes('restart')) {
      console.log(`[${level}] ${message}`);
    }
  });

  processManager.on('maxRetriesExceeded', (serverName) => {
    console.error(`❌ Server ${serverName} failed permanently!`);
    // Could send alert, email, etc.
  });

  // Start a server that might crash
  console.log('Starting robust server with auto-restart...\n');

  await startProcess(
    'api-server',
    'node',
    ['./your-server.js'], // Replace with your actual server
    {
      NODE_ENV: 'production',
      PORT: '8080',
    }
  );

  console.log('✓ Server started with auto-restart enabled');
  console.log('  - Max retries: 5');
  console.log('  - Backoff: 1s, 2s, 4s, 8s, 16s');
  console.log('\nPress Ctrl+C to stop\n');

  // Keep running
  await new Promise(() => {});
}

process.on('SIGINT', async () => {
  console.log('\nShutting down...');
  await cleanupAll();
  process.exit(0);
});

main();
```

## Common Patterns

### Pattern 1: Configuration-Based Startup

```typescript
interface ServerConfig {
  name: string;
  command: string;
  args: string[];
  env?: Record<string, string>;
}

const servers: ServerConfig[] = [
  {
    name: 'web-server',
    command: 'node',
    args: ['dist/server.js'],
    env: { PORT: '3000' },
  },
  {
    name: 'worker',
    command: 'node',
    args: ['dist/worker.js'],
    env: { QUEUE_URL: process.env.QUEUE_URL },
  },
];

async function startAll() {
  for (const server of servers) {
    await startProcess(server.name, server.command, server.args, server.env);
  }
}
```

### Pattern 2: Health Monitoring

```typescript
async function healthCheck(serverName: string): Promise<boolean> {
  const info = getProcessInfo(serverName);

  if (!info || info.state !== 'running') {
    return false;
  }

  // Additional checks (HTTP endpoint, etc.)
  // ...

  return true;
}

setInterval(async () => {
  const healthy = await healthCheck('my-server');

  if (!healthy) {
    console.warn('Server unhealthy, restarting...');
    await restartProcess('my-server');
  }
}, 30000); // Every 30 seconds
```

### Pattern 3: Dynamic Process Management

```typescript
// Start process based on runtime conditions
async function ensureServerRunning(name: string, config: ServerConfig) {
  const info = getProcessInfo(name);

  if (!info || info.state === 'stopped') {
    await startProcess(name, config.command, config.args, config.env);
  } else if (info.state === 'failed') {
    await restartProcess(name);
  }
}
```

## Troubleshooting

### Issue: "Cannot find module './processManager'"

**Solution:** Make sure `processManager.ts` is in the same directory as your script, or update the import path:

```typescript
import { startProcess } from './path/to/processManager';
```

### Issue: "Command not found"

**Solution:** Use absolute paths or ensure the command is in PATH:

```typescript
// Use absolute path
await startProcess('server', '/usr/bin/node', ['app.js']);

// Or check if command exists
import { execSync } from 'child_process';
try {
  execSync('which node');
} catch {
  console.error('Node.js not found in PATH');
}
```

### Issue: Process keeps restarting

**Solution:** Check the error logs:

```typescript
processManager.on('log', (level, message) => {
  if (level === 'stderr' || level === 'error') {
    console.error(message);
  }
});

const info = getProcessInfo('problematic-server');
console.log('Last error:', info?.lastError);
```

### Issue: Process won't stop

**Solution:** The manager sends SIGTERM then SIGKILL. If it still hangs, check for zombie processes:

```bash
# Find zombie processes
ps aux | grep defunct

# Kill manually
kill -9 <PID>
```

## Next Steps

1. Read the full documentation: [PROCESS_MANAGER_README.md](./PROCESS_MANAGER_README.md)
2. Run the test suite: `npx ts-node processManager.test.ts`
3. Explore examples: `npx ts-node processManager.examples.ts`
4. Customize the `CONFIG` in `processManager.ts` for your needs

## Common Use Cases

### MCP Server Management

Perfect for managing multiple MCP servers in a Claude Code environment:

```typescript
// Start all your MCP servers
const mcpServers = [
  { name: 'fs', cmd: 'npx', args: ['-y', '@modelcontextprotocol/server-filesystem', '/docs'] },
  { name: 'gh', cmd: 'npx', args: ['-y', '@modelcontextprotocol/server-github'] },
  { name: 'mem', cmd: 'npx', args: ['-y', '@modelcontextprotocol/server-memory'] },
];

for (const server of mcpServers) {
  await startProcess(server.name, server.cmd, server.args);
}
```

### Development Server Management

Manage your development stack:

```typescript
// Database
await startProcess('postgres', 'docker', ['run', '--rm', '-p', '5432:5432', 'postgres:15']);

// Redis
await startProcess('redis', 'docker', ['run', '--rm', '-p', '6379:6379', 'redis:7']);

// API Server
await startProcess('api', 'npm', ['run', 'dev:api']);

// Frontend
await startProcess('frontend', 'npm', ['run', 'dev:web']);
```

### Background Workers

Manage background job processors:

```typescript
// Start multiple workers
for (let i = 0; i < 4; i++) {
  await startProcess(
    `worker-${i}`,
    'node',
    ['dist/worker.js'],
    { WORKER_ID: i.toString() }
  );
}
```

## Support

- Documentation: [PROCESS_MANAGER_README.md](./PROCESS_MANAGER_README.md)
- Examples: [processManager.examples.ts](./processManager.examples.ts)
- Tests: [processManager.test.ts](./processManager.test.ts)

Happy process managing!
