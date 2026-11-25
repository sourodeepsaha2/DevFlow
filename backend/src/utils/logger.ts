type LogLevel = 'info' | 'warn' | 'error' | 'debug';

const colors = {
  info: '\x1b[36m', // Cyan
  warn: '\x1b[33m', // Yellow
  error: '\x1b[31m', // Red
  debug: '\x1b[90m', // Gray
  reset: '\x1b[0m',
  dim: '\x1b[2m',
};

class Logger {
  private formatMessage(level: LogLevel, message: string, meta?: unknown): string {
    const timestamp = new Date().toISOString();
    const color = colors[level] || colors.reset;
    const metaStr = meta ? `\n${colors.dim}${JSON.stringify(meta, null, 2)}${colors.reset}` : '';
    return `${colors.dim}[${timestamp}]${colors.reset} ${color}[${level.toUpperCase()}]${colors.reset} ${message}${metaStr}`;
  }

  info(message: string, meta?: unknown) {
    console.log(this.formatMessage('info', message, meta));
  }

  warn(message: string, meta?: unknown) {
    console.warn(this.formatMessage('warn', message, meta));
  }

  error(message: string, meta?: unknown) {
    console.error(this.formatMessage('error', message, meta));
  }

  debug(message: string, meta?: unknown) {
    if (process.env.NODE_ENV !== 'production') {
      console.debug(this.formatMessage('debug', message, meta));
    }
  }
}

export const logger = new Logger();
