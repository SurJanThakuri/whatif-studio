import type { LoggerService } from '@nestjs/common';

type Level = 'debug' | 'info' | 'warn' | 'error';
const order: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

/** Structured JSON logger. Callers must never pass secrets or raw user inputs. */
export class JsonLogger implements LoggerService {
  constructor(private readonly minLevel: Level = 'info') {}

  private write(level: Level, message: unknown, context?: unknown, extra?: Record<string, unknown>) {
    if (order[level] < order[this.minLevel]) return;
    const entry = {
      time: new Date().toISOString(),
      level,
      context: typeof context === 'string' ? context : undefined,
      message: typeof message === 'string' ? message : JSON.stringify(message),
      ...extra,
    };
    const line = JSON.stringify(entry);
    if (level === 'error') process.stderr.write(line + '\n');
    else process.stdout.write(line + '\n');
  }

  log(message: unknown, context?: string) {
    this.write('info', message, context);
  }
  error(message: unknown, trace?: string, context?: string) {
    this.write('error', message, context, trace ? { trace } : undefined);
  }
  warn(message: unknown, context?: string) {
    this.write('warn', message, context);
  }
  debug(message: unknown, context?: string) {
    this.write('debug', message, context);
  }
  /** Structured event with arbitrary non-sensitive fields. */
  event(level: Level, message: string, fields: Record<string, unknown>) {
    this.write(level, message, 'http', fields);
  }
}
