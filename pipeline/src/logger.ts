import winston from "winston";
import { config } from "./config";

const { combine, timestamp, printf, errors, json, colorize } = winston.format;

const devFormat = printf(({ level, message, timestamp: ts, ...meta }) => {
  const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : "";
  return `${ts} ${level} ${message}${metaStr}`;
});

export const logger = winston.createLogger({
  level: config.logLevel,
  format:
    config.env === "production"
      ? combine(timestamp(), errors({ stack: true }), json())
      : combine(colorize(), timestamp({ format: "HH:mm:ss" }), errors({ stack: true }), devFormat),
  transports: [new winston.transports.Console()],
});

export function child(component: string) {
  return logger.child({ component });
}
