import fs from 'node:fs';
import path from 'node:path';
import winston from 'winston';

/**
 * @param {{ logsDir: string, verbose?: boolean }} opts
 */
export function createLogger(opts) {
  const { logsDir, verbose = false } = opts;
  fs.mkdirSync(logsDir, { recursive: true });
  const date = new Date().toISOString().slice(0, 10);
  const logFile = path.join(logsDir, `scrape-${date}.log`);

  const logger = winston.createLogger({
    level: verbose ? 'debug' : 'info',
    format: winston.format.combine(
      winston.format.timestamp(),
      winston.format.printf(({ level, message, timestamp, ...rest }) => {
        const extra = Object.keys(rest).length ? ` ${JSON.stringify(rest)}` : '';
        return `${timestamp} [${level}] ${message}${extra}`;
      }),
    ),
    transports: [
      new winston.transports.Console({
        level: verbose ? 'debug' : 'info',
      }),
      new winston.transports.File({ filename: logFile, level: 'debug' }),
    ],
  });

  return { logger, logFile };
}
