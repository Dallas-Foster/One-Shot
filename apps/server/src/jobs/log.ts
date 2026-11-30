// The logger jobs write to (Fastify's pino logger in main.ts, a recorder in tests).
export interface JobLog {
  info(obj: object, msg?: string): void;
  warn(obj: object, msg?: string): void;
  error(obj: object, msg?: string): void;
}
