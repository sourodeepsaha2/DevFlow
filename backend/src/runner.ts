import { fork, ChildProcess } from 'child_process';
import path from 'path';
import { logger } from './utils/logger';

/**
 * DevFlow Production Service Runner
 *
 * Runs the API server and the BullMQ Worker as independent OS processes
 * within a single container. Includes supervised worker auto-respawn with
 * capped exponential backoff for unexpected crashes.
 *
 * Architecture:
 * - Runner (Coordinator)
 *   ├── Worker Process (Forked child process with dedicated PID & event loop)
 *   └── API Server (Main process listening on PORT for incoming requests)
 */

logger.info('Starting DevFlow unified production runner...');

const workerPath = path.join(__dirname, 'worker.js');
const MAX_RESTARTS = 5;
const BASE_RESTART_DELAY_MS = 2000;
const STABILITY_RESET_MS = 60_000;

let workerProcess: ChildProcess | null = null;
let isShuttingDown = false;
let consecutiveRestarts = 0;
let stabilityTimer: NodeJS.Timeout | null = null;

function spawnWorker(): void {
  if (isShuttingDown) return;

  try {
    logger.info(`Spawning independent worker process from: ${workerPath}`);
    workerProcess = fork(workerPath, [], {
      env: { ...process.env, IS_RUNNER_CHILD: 'true' },
      stdio: 'inherit',
    });

    // Reset restart counter once worker stays healthy for STABILITY_RESET_MS
    if (stabilityTimer) clearTimeout(stabilityTimer);
    stabilityTimer = setTimeout(() => {
      consecutiveRestarts = 0;
    }, STABILITY_RESET_MS);
    stabilityTimer.unref();

    workerProcess.on('exit', (code, signal) => {
      if (stabilityTimer) clearTimeout(stabilityTimer);

      if (isShuttingDown) {
        logger.info('Worker process exited during graceful shutdown');
        return;
      }

      if (signal) {
        logger.warn(`Worker process was terminated by signal: ${signal}`);
      } else if (code !== 0) {
        logger.error(`Worker process exited with non-zero exit code: ${code}`);
      } else {
        logger.info('Worker process exited cleanly');
        return;
      }

      if (consecutiveRestarts < MAX_RESTARTS) {
        consecutiveRestarts += 1;
        const delayMs = Math.min(BASE_RESTART_DELAY_MS * Math.pow(2, consecutiveRestarts - 1), 30_000);
        logger.warn(
          `Scheduling worker respawn ${consecutiveRestarts}/${MAX_RESTARTS} in ${delayMs}ms...`
        );
        setTimeout(spawnWorker, delayMs).unref();
      } else {
        logger.error(
          `Worker process exceeded max restart attempts (${MAX_RESTARTS}). Manual intervention required.`
        );
      }
    });

    workerProcess.on('error', (err) => {
      logger.error('Worker child process error:', { error: err.message });
    });

    logger.info(`Independent worker process spawned successfully [PID: ${workerProcess.pid}]`);
  } catch (err: any) {
    logger.error('Failed to spawn worker process:', {
      error: err.message,
      stack: err.stack,
    });
  }
}

// Start the API server FIRST so cloud health checks / port scans detect the open port immediately
import('./server')
  .then(() => {
    spawnWorker();
  })
  .catch((err) => {
    logger.error('Failed to start API server:', {
      error: err.message,
      stack: err.stack,
    });
    process.exit(1);
  });

// Graceful shutdown handling
const handleShutdown = (signal: string) => {
  isShuttingDown = true;
  if (stabilityTimer) clearTimeout(stabilityTimer);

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
