import { randomBytes } from "node:crypto";

const MIN_SECRET_LENGTH = 32;

export interface Config {
  host: string;
  port: number;
  sessionSecret: string;
  allowedOrigins: string[];
  databaseUrl: string;
  databaseAuthToken: string | undefined;
  clientIpHeader: string | undefined;
}

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  return {
    host: env.HOST ?? "127.0.0.1",
    port: Number(env.PORT ?? 3000),
    sessionSecret: loadSessionSecret(env),
    allowedOrigins: (env.ALLOWED_ORIGINS ?? "")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
    databaseUrl: loadDatabaseUrl(env),
    databaseAuthToken: env.DATABASE_AUTH_TOKEN || undefined,
    clientIpHeader: env.CLIENT_IP_HEADER || undefined,
  };
}

function loadSessionSecret(env: NodeJS.ProcessEnv): string {
  const secret = env.SESSION_SECRET;
  if (secret && secret.length >= MIN_SECRET_LENGTH) return secret;
  if (secret || env.NODE_ENV === "production") {
    throw new Error(
      `SESSION_SECRET must have at least ${MIN_SECRET_LENGTH} characters`,
    );
  }
  // Fine for local development: sessions just reset on every restart.
  return randomBytes(32).toString("base64url");
}

export function loadDatabaseUrl(env: NodeJS.ProcessEnv): string {
  if (env.DATABASE_URL) return env.DATABASE_URL;
  if (env.NODE_ENV === "production") {
    throw new Error("DATABASE_URL is required in production");
  }
  return "file:strangr.sqlite";
}
