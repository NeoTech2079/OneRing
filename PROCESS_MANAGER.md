# Process Manager for MCP Servers

A production-ready, enterprise-grade process manager for managing stdio-based MCP (Model Context Protocol) servers and other child processes in Node.js/TypeScript applications.

## Overview

This process manager provides robust process lifecycle management with automatic restart, health monitoring, graceful shutdown, and comprehensive error handling. It's specifically designed for managing MCP servers but can be used for any child process management needs.

## Features

- **Automatic Restart**: Exponential backoff retry mechanism with configurable max retries
- **Health Monitoring**: Track process state, uptime, and restart counts
- **Graceful Shutdown**: SIGTERM followed by SIGKILL with configurable timeouts
- **Process Registry**: Centralized tracking of all managed processes
- **Event-Driven Architecture**: EventEmitter-based for logging and monitoring
- **Type-Safe**: Full TypeScript support with strict typing
- **Security Hardened**: Input validation, command sanitization, environment filtering
- **Production Ready**: Comprehensive error handling, logging, and resource management

## Quick Start

### 1. Installation

```bash
# Copy the process manager to your project
cp processManager.ts /path/to/your/project/

# Install dependencies
npm install --save-dev typescript @types/node ts-node
```

### 2. Basic Usage

```typescript
import { startProcess, stopProcess, cleanupAll } from './processManager';

// Start a process
await startProcess(
  'my-server',
  'node',
  ['server.js'],
  { PORT: '3000' }
);

// Stop gracefully
await stopProcess('my-server');

// Cleanup all on shutdown
process.on('SIGINT', async () => {
  await cleanupAll();
  process.exit(0);
});
```

### 3. MCP Server Example

```typescript
// Start MCP filesystem server
await startProcess(
  'mcp-filesystem',
  'npx',
  ['-y', '@modelcontextprotocol/server-filesystem', '/home/user/docs'],
  { LOG_LEVEL: 'debug' }
);

// Start MCP GitHub server
await startProcess(
  'mcp-github',
  'npx',
  ['-y', '@modelcontextprotocol/server-github'],
  { GITHUB_TOKEN: process.env.GITHUB_TOKEN }
);
```

## File Structure

```
/home/hideki/tools/docker/OneRing/
├── processManager.ts                    # Core process manager
├── processManager.test.ts               # Comprehensive test suite
├── processManager.examples.ts           # Usage examples
├── mcp-integration.example.ts          # Complete MCP integration
├── mcp-config.example.json             # Example configuration
├── PROCESS_MANAGER_README.md           # Full documentation
├── QUICK_START.md                      # Quick start guide
├── package.json.example                # Package configuration
└── tsconfig.json.example               # TypeScript configuration
```

## Documentation

- **[QUICK_START.md](./QUICK_START.md)** - Get started in 5 minutes
- **[PROCESS_MANAGER_README.md](./PROCESS_MANAGER_README.md)** - Complete documentation
- **[processManager.examples.ts](./processManager.examples.ts)** - Code examples
- **[mcp-integration.example.ts](./mcp-integration.example.ts)** - Full integration example

## Testing

Run the comprehensive test suite:

```bash
npx ts-node processManager.test.ts
```

Run specific examples:

```bash
npx ts-node processManager.examples.ts
```

## Requirements

- Node.js 16 or higher
- TypeScript 4.5 or higher (for development)
- Linux, macOS, or Windows

## License

This code is provided as-is for use in your projects.

---

**Created by**: Backend Infrastructure Master
**Date**: 2025-10-05
**Location**: /home/hideki/tools/docker/OneRing/
