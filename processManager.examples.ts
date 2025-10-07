/**
 * Process Manager Usage Examples
 *
 * Practical examples demonstrating how to use the process manager
 * for managing MCP servers and other child processes.
 */

import {
  startProcess,
  stopProcess,
  restartProcess,
  getProcessInfo,
  getAllProcesses,
  cleanupAll,
  processManager,
  ProcessInfo,
} from './processManager';

// ============================================================================
// Example 1: Managing a Simple MCP Server
// ============================================================================

async function example1_SimpleMCPServer(): Promise<void> {
  console.log('\n=== Example 1: Simple MCP Server ===\n');

  try {
    // Start an MCP server using npx
    await startProcess(
      'filesystem-server',
      'npx',
      [
        '-y',
        '@modelcontextprotocol/server-filesystem',
        '/home/user/documents'
      ]
    );

    console.log('MCP filesystem server started');

    // Check status
    const info = getProcessInfo('filesystem-server');
    console.log('Server info:', info);

    // Keep running for a while
    await new Promise(resolve => setTimeout(resolve, 5000));

    // Stop the server
    await stopProcess('filesystem-server');
    console.log('Server stopped');

  } catch (error) {
    console.error('Error:', error);
  }
}

// ============================================================================
// Example 2: Multiple MCP Servers with Environment Variables
// ============================================================================

async function example2_MultipleMCPServers(): Promise<void> {
  console.log('\n=== Example 2: Multiple MCP Servers ===\n');

  try {
    // Start filesystem server
    await startProcess(
      'mcp-filesystem',
      'npx',
      ['-y', '@modelcontextprotocol/server-filesystem', '/home/user/projects'],
      {
        LOG_LEVEL: 'debug',
        MCP_SERVER_NAME: 'filesystem'
      }
    );

    // Start GitHub server
    await startProcess(
      'mcp-github',
      'npx',
      ['-y', '@modelcontextprotocol/server-github'],
      {
        GITHUB_TOKEN: process.env.GITHUB_TOKEN || '',
        LOG_LEVEL: 'info'
      }
    );

    // Start memory server
    await startProcess(
      'mcp-memory',
      'npx',
      ['-y', '@modelcontextprotocol/server-memory']
    );

    console.log('All MCP servers started\n');

    // List all running processes
    const allProcesses = getAllProcesses();
    console.log('Running processes:');
    for (const [name, info] of allProcesses.entries()) {
      console.log(`  ${name}: PID=${info.pid}, state=${info.state}, restarts=${info.restartCount}`);
    }

    // Keep running
    await new Promise(resolve => setTimeout(resolve, 10000));

    // Stop all servers
    await cleanupAll();
    console.log('\nAll servers stopped');

  } catch (error) {
    console.error('Error:', error);
  }
}

// ============================================================================
// Example 3: Custom Node.js MCP Server with Auto-Restart
// ============================================================================

async function example3_CustomMCPServer(): Promise<void> {
  console.log('\n=== Example 3: Custom MCP Server with Auto-Restart ===\n');

  try {
    // Start a custom MCP server from a local file
    await startProcess(
      'custom-mcp',
      'node',
      ['/home/user/my-mcp-servers/custom-server.js'],
      {
        PORT: '3000',
        NODE_ENV: 'production',
        LOG_FILE: '/var/log/custom-mcp.log'
      }
    );

    console.log('Custom MCP server started');

    // Listen to process events
    processManager.on('log', (level, message, timestamp) => {
      console.log(`[${level}] ${message}`);
    });

    processManager.on('maxRetriesExceeded', (serverName) => {
      console.error(`Server ${serverName} has failed too many times!`);
      // Send alert, notification, etc.
    });

    // Monitor the process
    const monitorInterval = setInterval(() => {
      const info = getProcessInfo('custom-mcp');
      if (info) {
        console.log(`Status check: state=${info.state}, uptime=${info.startTime ? Date.now() - info.startTime.getTime() : 0}ms`);
      }
    }, 5000);

    // Keep running
    await new Promise(resolve => setTimeout(resolve, 30000));

    clearInterval(monitorInterval);
    await stopProcess('custom-mcp');

  } catch (error) {
    console.error('Error:', error);
  }
}

// ============================================================================
// Example 4: Python MCP Server
// ============================================================================

async function example4_PythonMCPServer(): Promise<void> {
  console.log('\n=== Example 4: Python MCP Server ===\n');

  try {
    // Start a Python-based MCP server with uv
    await startProcess(
      'python-mcp',
      'uvx',
      ['mcp-server-git', '--repository', '/home/user/my-repo'],
      {
        PYTHONUNBUFFERED: '1',
        LOG_LEVEL: 'debug'
      }
    );

    console.log('Python MCP server started');

    // Monitor stderr for Python errors
    processManager.on('log', (level, message) => {
      if (level === 'stderr' && message.includes('python-mcp')) {
        console.error('Python error detected:', message);
      }
    });

    await new Promise(resolve => setTimeout(resolve, 10000));

    await stopProcess('python-mcp');

  } catch (error) {
    console.error('Error:', error);
  }
}

// ============================================================================
// Example 5: Health Monitoring and Graceful Restart
// ============================================================================

async function example5_HealthMonitoring(): Promise<void> {
  console.log('\n=== Example 5: Health Monitoring ===\n');

  interface ServerHealth {
    name: string;
    healthy: boolean;
    lastCheck: Date;
    consecutiveFailures: number;
  }

  const healthStatus = new Map<string, ServerHealth>();

  async function checkServerHealth(serverName: string): Promise<boolean> {
    const info = getProcessInfo(serverName);

    if (!info) {
      return false;
    }

    // Check if process is running
    if (info.state !== 'running') {
      return false;
    }

    // Check uptime (should be running for at least 5 seconds)
    if (info.startTime) {
      const uptime = Date.now() - info.startTime.getTime();
      if (uptime < 5000) {
        return true; // Still starting up, consider healthy
      }
    }

    // Additional health checks could go here
    // e.g., HTTP health endpoint, ping check, etc.

    return true;
  }

  async function monitorHealth(serverNames: string[]): Promise<void> {
    for (const serverName of serverNames) {
      const healthy = await checkServerHealth(serverName);

      const status = healthStatus.get(serverName) || {
        name: serverName,
        healthy: true,
        lastCheck: new Date(),
        consecutiveFailures: 0,
      };

      status.healthy = healthy;
      status.lastCheck = new Date();

      if (!healthy) {
        status.consecutiveFailures++;
        console.warn(`Health check failed for ${serverName} (${status.consecutiveFailures} consecutive failures)`);

        // Restart if unhealthy for too long
        if (status.consecutiveFailures >= 3) {
          console.log(`Restarting unhealthy server: ${serverName}`);
          try {
            await restartProcess(serverName);
            status.consecutiveFailures = 0;
          } catch (error) {
            console.error(`Failed to restart ${serverName}:`, error);
          }
        }
      } else {
        status.consecutiveFailures = 0;
      }

      healthStatus.set(serverName, status);
    }
  }

  try {
    // Start some servers
    await startProcess('server-1', 'node', ['-e', 'setInterval(() => {}, 1000)']);
    await startProcess('server-2', 'node', ['-e', 'setInterval(() => {}, 1000)']);

    // Run health monitoring
    const monitorInterval = setInterval(async () => {
      await monitorHealth(['server-1', 'server-2']);
    }, 10000); // Check every 10 seconds

    // Run for 60 seconds
    await new Promise(resolve => setTimeout(resolve, 60000));

    clearInterval(monitorInterval);

    // Cleanup
    await cleanupAll();

    // Print final health report
    console.log('\nFinal Health Report:');
    for (const [name, status] of healthStatus.entries()) {
      console.log(`  ${name}: healthy=${status.healthy}, failures=${status.consecutiveFailures}`);
    }

  } catch (error) {
    console.error('Error:', error);
  }
}

// ============================================================================
// Example 6: Dynamic MCP Server Configuration
// ============================================================================

interface MCPServerConfig {
  name: string;
  command: string;
  args: string[];
  env?: Record<string, string>;
  enabled: boolean;
}

async function example6_DynamicConfiguration(): Promise<void> {
  console.log('\n=== Example 6: Dynamic Configuration ===\n');

  // Configuration that might come from a config file or database
  const serverConfigs: MCPServerConfig[] = [
    {
      name: 'filesystem',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-filesystem', '/home/user/docs'],
      env: { LOG_LEVEL: 'info' },
      enabled: true,
    },
    {
      name: 'github',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-github'],
      env: { GITHUB_TOKEN: process.env.GITHUB_TOKEN || '' },
      enabled: process.env.GITHUB_TOKEN ? true : false,
    },
    {
      name: 'postgres',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-postgres'],
      env: { DATABASE_URL: process.env.DATABASE_URL || '' },
      enabled: false, // Disabled
    },
  ];

  try {
    // Start all enabled servers
    for (const config of serverConfigs) {
      if (config.enabled) {
        console.log(`Starting ${config.name}...`);
        await startProcess(config.name, config.command, config.args, config.env);
      } else {
        console.log(`Skipping disabled server: ${config.name}`);
      }
    }

    // Wait a bit
    await new Promise(resolve => setTimeout(resolve, 5000));

    // List running servers
    console.log('\nRunning servers:');
    const processes = getAllProcesses();
    for (const [name, info] of processes.entries()) {
      console.log(`  ${name}: ${info.state} (PID: ${info.pid})`);
    }

    // Hot-reload configuration: enable postgres server
    console.log('\nEnabling postgres server...');
    const postgresConfig = serverConfigs.find(c => c.name === 'postgres');
    if (postgresConfig && !postgresConfig.enabled) {
      postgresConfig.enabled = true;
      postgresConfig.env!.DATABASE_URL = 'postgresql://localhost:5432/mydb';
      await startProcess(
        postgresConfig.name,
        postgresConfig.command,
        postgresConfig.args,
        postgresConfig.env
      );
    }

    await new Promise(resolve => setTimeout(resolve, 2000));

    // Cleanup
    await cleanupAll();

  } catch (error) {
    console.error('Error:', error);
  }
}

// ============================================================================
// Example 7: Process Metrics and Monitoring Dashboard
// ============================================================================

async function example7_MetricsDashboard(): Promise<void> {
  console.log('\n=== Example 7: Metrics Dashboard ===\n');

  interface ProcessMetrics {
    uptime: number;
    restartCount: number;
    state: string;
    pid?: number;
    memoryUsage?: number;
  }

  function getMetrics(serverName: string): ProcessMetrics | null {
    const info = getProcessInfo(serverName);
    if (!info) return null;

    const uptime = info.startTime ? Date.now() - info.startTime.getTime() : 0;

    return {
      uptime,
      restartCount: info.restartCount,
      state: info.state,
      pid: info.pid,
    };
  }

  function displayDashboard(): void {
    console.clear();
    console.log('='.repeat(80));
    console.log('Process Manager Dashboard'.padStart(50));
    console.log('='.repeat(80));
    console.log();

    const processes = getAllProcesses();

    if (processes.size === 0) {
      console.log('No processes running');
      return;
    }

    console.log('NAME'.padEnd(20) + 'STATE'.padEnd(12) + 'PID'.padEnd(10) + 'UPTIME'.padEnd(15) + 'RESTARTS');
    console.log('-'.repeat(80));

    for (const [name, info] of processes.entries()) {
      const metrics = getMetrics(name);
      if (metrics) {
        const uptimeStr = metrics.uptime > 0
          ? `${Math.floor(metrics.uptime / 1000)}s`
          : 'N/A';

        console.log(
          name.padEnd(20) +
          metrics.state.padEnd(12) +
          (metrics.pid?.toString() || 'N/A').padEnd(10) +
          uptimeStr.padEnd(15) +
          metrics.restartCount
        );
      }
    }

    console.log('='.repeat(80));
  }

  try {
    // Start some test servers
    await startProcess('server-a', 'node', ['-e', 'setInterval(() => {}, 1000)']);
    await startProcess('server-b', 'node', ['-e', 'setInterval(() => {}, 1000)']);
    await startProcess('server-c', 'node', ['-e', 'setInterval(() => {}, 1000)']);

    // Display dashboard every 2 seconds
    const dashboardInterval = setInterval(displayDashboard, 2000);

    // Run for 20 seconds
    await new Promise(resolve => setTimeout(resolve, 20000));

    clearInterval(dashboardInterval);
    await cleanupAll();

  } catch (error) {
    console.error('Error:', error);
  }
}

// ============================================================================
// Main: Run Examples
// ============================================================================

async function runExamples(): Promise<void> {
  const examples = [
    // Uncomment the examples you want to run
    // example1_SimpleMCPServer,
    // example2_MultipleMCPServers,
    // example3_CustomMCPServer,
    // example4_PythonMCPServer,
    // example5_HealthMonitoring,
    example6_DynamicConfiguration,
    // example7_MetricsDashboard,
  ];

  for (const example of examples) {
    try {
      await example();
      console.log('\n✓ Example completed successfully\n');
      await new Promise(resolve => setTimeout(resolve, 2000));
    } catch (error) {
      console.error('\n✗ Example failed:', error, '\n');
    }
  }

  // Final cleanup
  await cleanupAll();
  console.log('All examples completed');
}

// Run if executed directly
if (require.main === module) {
  runExamples()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error('Fatal error:', error);
      process.exit(1);
    });
}

export {
  example1_SimpleMCPServer,
  example2_MultipleMCPServers,
  example3_CustomMCPServer,
  example4_PythonMCPServer,
  example5_HealthMonitoring,
  example6_DynamicConfiguration,
  example7_MetricsDashboard,
};
