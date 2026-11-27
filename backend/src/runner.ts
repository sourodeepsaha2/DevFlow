import { fork, ChildProcess } from 'child_process';
import path from 'path';
import { logger } from './utils/logger';

/**
 * DevFlow Production Service Runner
 *
 * Runs the API server and the BullMQ Worker as independent OS processes
 * within a single container. This allows 100% free hosting on platforms
 * like Render without requiring a paid Background Worker service.
 *
 * Architecture:
 * - Runner (Coordinator)
 *   ├── Worker Process (Forked child process with dedicated PID & event loop)
 *   └── API Server (Main process listening on PORT for incoming requests)
 */

logger.info('Starting DevFlow unified production runner...');

// Path to compiled worker
const workerPath = path.join(__dirname, 'worker.js');
let workerProcess: ChildProcess | null = null;

try {
  logger.info(`Spawning independent worker process from: ${workerPath}`);
  workerProcess = fork(workerPath, [], {
    env: { ...process.env, IS_RUNNER_CHILD: 'true' },
    stdio: 'inherit',
  });

  workerProcess.on('exit', (code, signal) => {
    if (signal) {
      logger.warn(`Worker process was terminated by signal: ${signal}`);
    } else if (code !== 0) {
      logger.error(`Worker process exited with non-zero exit code: ${code}`);
    } else {
      logger.info('Worker process exited cleanly');
    }
  });

  workerProcess.on('error', (err) => {
    logger.error('Worker child process error:', { error: err.message });
  });

  logger.info(`Independent worker process spawned successfully [PID: ${workerProcess.pid}]`);
} catch (err: any) {
  logger.error('Failed to spawn worker process:', { error: err.message });
}

// Start the API server in this process
import('./server').catch((err) => {
  logger.error('Failed to start API server:', { error: err.message });
  process.exit(1);
});

// Graceful shutdown handling
const handleShutdown = (signal: string) => {
  logger.info(`Runner received ${signal}. Propagating shutdown to child processes...`);

  if (workerProcess && !workerProcess.killed) {
    workerProcess.kill(signal as NodeJS.Signals);
  }

  // Allow processes time to complete graceful shutdown
  setTimeout(() => {
    logger.warn('Force exiting runner process after timeout');
    process.exit(0);
  }, 5000).unref();
};

process.on('SIGTERM', () => handleShutdown('SIGTERM'));
process.on('SIGINT', () => handleShutdown('SIGINT'));
