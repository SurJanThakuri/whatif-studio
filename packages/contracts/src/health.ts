export type ComponentStatus = 'up' | 'down';

/** App and database readiness are reported separately. */
export interface HealthResponse {
  status: 'ok' | 'degraded';
  app: { status: ComponentStatus; version: string; uptimeSeconds: number };
  database: { status: ComponentStatus };
  timestamp: string;
}
