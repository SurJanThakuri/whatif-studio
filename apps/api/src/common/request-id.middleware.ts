import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { JsonLogger } from './logger';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

declare module 'express-serve-static-core' {
  interface Request {
    requestId: string;
  }
}

/** Attaches a correlation id (accepts a valid inbound UUID) and logs one line per request. */
export function requestContext(logger: JsonLogger) {
  return (req: Request, res: Response, next: NextFunction) => {
    const inbound = req.header('x-request-id');
    req.requestId = inbound && UUID_RE.test(inbound) ? inbound : randomUUID();
    res.setHeader('x-request-id', req.requestId);
    const started = process.hrtime.bigint();
    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
      // Path only (no query string, no body) to avoid logging sensitive input.
      logger.event('info', 'request completed', {
        requestId: req.requestId,
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs: Math.round(durationMs * 10) / 10,
      });
    });
    next();
  };
}
