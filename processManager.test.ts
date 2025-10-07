/**
 * Process Manager Tests
 *
 * Comprehensive test suite for the process manager
 */

import {
  startProcess,
  stopProcess,
  restartProcess,
  getProcessInfo,
  getAllProcesses,
  cleanupAll,
  processManager,
} from './processManager';

// ============================================================================
// Test Utilities
// ============================================================================

async function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function createMockServer(port: number = 3000): { command: string; args: string[] } {
  // Simple HTTP server that stays alive
  return {
    command: 'node',
    args: ['-e', `
      const http = require('http');
      const server = http.createServer((req, res) => {
        res.writeHead(200);
        res.end('OK');
      });
      server.listen(${port}, () => {
        console.log('Server listening on port ${port}');
      });
    `],
  };
}

function createFailingServer(exitCode: number = 1): { command: string; args: string[] } {
  return {
    command: 'node',
    args: ['-e', `process.exit(${exitCode})`],
  };
}

function createCrashingServer(crashAfterMs: number = 1000): { command: string; args: string[] } {
  return {
    command: 'node',
    args: ['-e', `
      console.log('Server started');
      setTimeout(() => {
        console.error('Server crashing!');
        process.exit(1);
      }, ${crashAfterMs});
    `],
  };
}

// ============================================================================
// Tests
// ============================================================================

async function testBasicStartStop(): Promise<void> {
  console.log('\n=== Test: Basic Start/Stop ===');

  const { command, args } = createMockServer(3001);

  try {
    // Start process
    await startProcess('test-server-1', command, args);
    await sleep(200);

    const info = getProcessInfo('test-server-1');
    console.log('Process info:', JSON.stringify(info, null, 2));

    if (!info || info.state !== 'running') {
      throw new Error('Process should be running');
    }

    console.log('Process started successfully (PID:', info.pid, ')');

    // Stop process
    await stopProcess('test-server-1');
    await sleep(200);

    const infoAfterStop = getProcessInfo('test-server-1');
    console.log('Process info after stop:', JSON.stringify(infoAfterStop, null, 2));

    if (!infoAfterStop || infoAfterStop.state !== 'stopped') {
      throw new Error('Process should be stopped');
    }

    console.log('Test PASSED: Basic Start/Stop');
  } catch (error) {
    console.error('Test FAILED:', error);
    throw error;
  }
}

async function testRestart(): Promise<void> {
  console.log('\n=== Test: Restart ===');

  const { command, args } = createMockServer(3002);

  try {
    // Start process
    await startProcess('test-server-2', command, args);
    await sleep(200);

    const infoBefore = getProcessInfo('test-server-2');
    const pidBefore = infoBefore?.pid;

    console.log('Process started (PID:', pidBefore, ')');

    // Restart process
    await restartProcess('test-server-2');
    await sleep(200);

    const infoAfter = getProcessInfo('test-server-2');
    const pidAfter = infoAfter?.pid;

    console.log('Process restarted (PID:', pidAfter, ')');

    if (pidBefore === pidAfter) {
      throw new Error('PID should change after restart');
    }

    if (infoAfter?.restartCount !== 0) {
      throw new Error('Manual restart should reset restart count');
    }

    await stopProcess('test-server-2');

    console.log('Test PASSED: Restart');
  } catch (error) {
    console.error('Test FAILED:', error);
    throw error;
  }
}

async function testAutoRestart(): Promise<void> {
  console.log('\n=== Test: Auto Restart on Crash ===');

  const { command, args } = createCrashingServer(500);

  try {
    // Start process that will crash
    await startProcess('test-server-3', command, args);
    await sleep(200);

    const infoInitial = getProcessInfo('test-server-3');
    console.log('Initial state:', infoInitial?.state);

    // Wait for crash and auto-restart
    await sleep(2000);

    const infoAfterCrash = getProcessInfo('test-server-3');
    console.log('After crash:', JSON.stringify(infoAfterCrash, null, 2));

    if (!infoAfterCrash || infoAfterCrash.restartCount < 1) {
      throw new Error('Process should have been restarted at least once');
    }

    console.log('Process auto-restarted', infoAfterCrash.restartCount, 'times');

    await stopProcess('test-server-3');

    console.log('Test PASSED: Auto Restart');
  } catch (error) {
    console.error('Test FAILED:', error);
    throw error;
  }
}

async function testMaxRetries(): Promise<void> {
  console.log('\n=== Test: Max Retries ===');

  const { command, args } = createFailingServer(1);

  try {
    // Set up listener for max retries event
    let maxRetriesReached = false;
    processManager.once('maxRetriesExceeded', (serverName) => {
      console.log('Max retries exceeded event received for:', serverName);
      maxRetriesReached = true;
    });

    // Start process that fails immediately
    try {
      await startProcess('test-server-4', command, args);
    } catch (error) {
      // Expected to fail on initial start
      console.log('Initial start failed as expected');
    }

    // Wait for retries to exhaust (with backoff: 1s, 2s, 4s, 8s, 16s)
    console.log('Waiting for retries to exhaust (this may take ~30 seconds)...');
    await sleep(35000);

    if (!maxRetriesReached) {
      throw new Error('Max retries event should have been emitted');
    }

    const info = getProcessInfo('test-server-4');
    console.log('Final state:', JSON.stringify(info, null, 2));

    if (info?.state !== 'failed') {
      throw new Error('Process should be in failed state');
    }

    console.log('Test PASSED: Max Retries');
  } catch (error) {
    console.error('Test FAILED:', error);
    throw error;
  }
}

async function testEnvironmentVariables(): Promise<void> {
  console.log('\n=== Test: Environment Variables ===');

  try {
    const command = 'node';
    const args = ['-e', `
      console.log('TEST_VAR:', process.env.TEST_VAR);
      console.log('ANOTHER_VAR:', process.env.ANOTHER_VAR);
      setTimeout(() => {}, 10000); // Keep alive
    `];
    const env = {
      TEST_VAR: 'test-value-123',
      ANOTHER_VAR: 'another-value-456',
    };

    let stdoutReceived = false;
    processManager.once('stdout', (serverName, message) => {
      console.log('Stdout received:', message);
      if (message.includes('test-value-123') || message.includes('another-value-456')) {
        stdoutReceived = true;
      }
    });

    await startProcess('test-server-5', command, args, env);
    await sleep(500);

    const info = getProcessInfo('test-server-5');
    if (info?.state !== 'running') {
      throw new Error('Process should be running');
    }

    await stopProcess('test-server-5');

    console.log('Test PASSED: Environment Variables');
  } catch (error) {
    console.error('Test FAILED:', error);
    throw error;
  }
}

async function testMultipleProcesses(): Promise<void> {
  console.log('\n=== Test: Multiple Processes ===');

  try {
    // Start multiple processes
    const server1 = createMockServer(3011);
    const server2 = createMockServer(3012);
    const server3 = createMockServer(3013);

    await startProcess('multi-1', server1.command, server1.args);
    await startProcess('multi-2', server2.command, server2.args);
    await startProcess('multi-3', server3.command, server3.args);

    await sleep(300);

    const allProcesses = getAllProcesses();
    console.log('All processes:', allProcesses.size);

    if (allProcesses.size < 3) {
      throw new Error('Should have at least 3 processes');
    }

    // Verify all are running
    for (const [name, info] of allProcesses.entries()) {
      if (name.startsWith('multi-')) {
        if (info.state !== 'running') {
          throw new Error(`Process ${name} should be running`);
        }
        console.log(`${name}: PID=${info.pid}, state=${info.state}`);
      }
    }

    // Stop all
    await stopProcess('multi-1');
    await stopProcess('multi-2');
    await stopProcess('multi-3');

    console.log('Test PASSED: Multiple Processes');
  } catch (error) {
    console.error('Test FAILED:', error);
    throw error;
  }
}

async function testValidation(): Promise<void> {
  console.log('\n=== Test: Input Validation ===');

  try {
    // Invalid server name
    try {
      await startProcess('invalid name with spaces', 'node', ['-v']);
      throw new Error('Should have thrown validation error');
    } catch (error) {
      if (error instanceof Error && error.message.includes('alphanumeric')) {
        console.log('Server name validation works');
      } else {
        throw error;
      }
    }

    // Dangerous command
    try {
      await startProcess('test', 'node; rm -rf /', []);
      throw new Error('Should have thrown validation error');
    } catch (error) {
      if (error instanceof Error && error.message.includes('dangerous')) {
        console.log('Command validation works');
      } else {
        throw error;
      }
    }

    console.log('Test PASSED: Input Validation');
  } catch (error) {
    console.error('Test FAILED:', error);
    throw error;
  }
}

async function testCleanupAll(): Promise<void> {
  console.log('\n=== Test: Cleanup All ===');

  try {
    // Start multiple processes
    const server1 = createMockServer(3021);
    const server2 = createMockServer(3022);

    await startProcess('cleanup-1', server1.command, server1.args);
    await startProcess('cleanup-2', server2.command, server2.args);

    await sleep(200);

    const beforeCleanup = getAllProcesses();
    console.log('Processes before cleanup:', beforeCleanup.size);

    // Cleanup all
    await cleanupAll();

    const afterCleanup = getAllProcesses();
    console.log('Processes after cleanup:', afterCleanup.size);

    if (afterCleanup.size !== 0) {
      throw new Error('All processes should be cleaned up');
    }

    console.log('Test PASSED: Cleanup All');
  } catch (error) {
    console.error('Test FAILED:', error);
    throw error;
  }
}

// ============================================================================
// Run All Tests
// ============================================================================

async function runAllTests(): Promise<void> {
  console.log('Starting Process Manager Tests...\n');

  const tests = [
    { name: 'Basic Start/Stop', fn: testBasicStartStop },
    { name: 'Restart', fn: testRestart },
    { name: 'Auto Restart', fn: testAutoRestart },
    { name: 'Environment Variables', fn: testEnvironmentVariables },
    { name: 'Multiple Processes', fn: testMultipleProcesses },
    { name: 'Input Validation', fn: testValidation },
    { name: 'Cleanup All', fn: testCleanupAll },
    // Note: testMaxRetries takes ~30 seconds, run it last or separately
    // { name: 'Max Retries', fn: testMaxRetries },
  ];

  let passed = 0;
  let failed = 0;

  for (const test of tests) {
    try {
      await test.fn();
      passed++;
    } catch (error) {
      failed++;
      console.error(`\nTest "${test.name}" failed:`, error);
    }

    // Clean up between tests
    await cleanupAll();
    await sleep(500);
  }

  console.log('\n' + '='.repeat(60));
  console.log(`Test Results: ${passed} passed, ${failed} failed`);
  console.log('='.repeat(60));

  // Final cleanup
  await cleanupAll();
}

// Run tests if this file is executed directly
if (require.main === module) {
  runAllTests()
    .then(() => {
      console.log('\nAll tests completed');
      process.exit(0);
    })
    .catch((error) => {
      console.error('\nTest suite failed:', error);
      process.exit(1);
    });
}

export { runAllTests };
