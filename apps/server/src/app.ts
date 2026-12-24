import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import fastifyStatic from "@fastify/static";
import websocket from "@fastify/websocket";
import Fastify, {
  type FastifyError,
  type FastifyInstance,
  type FastifyRequest,
  type FastifyServerOptions,
} from "fastify";
import { clientIpHash } from "./client-ip.ts";
import { ChatGateway } from "./gateway.ts";
import {
  CloseCode,
  MAX_NOTE_LENGTH,
  REPORT_REASONS,
  type ReportReason,
} from "./protocol.ts";
import { RateLimiter } from "./rate-limiter.ts";
import { Safety } from "./safety.ts";
import type { SafetyStore } from "./safety-store.ts";
import { SessionTokens } from "./session.ts";

// Resolves to apps/web/dist from both src/ and dist/.
const WEB_ROOT = fileURLToPath(new URL("../../web/dist", import.meta.url));
const MAX_FRAME_BYTES = 8 * 1024;
const CLOSE_TIMEOUT_MS = 1_000;
const MINUTE_MS = 60_000;

export interface AppOptions {
  sessionSecret: string;
  store: SafetyStore;
  /** Origins allowed to open a WebSocket, besides the server's own. */
  allowedOrigins?: string[];
  /** The header in which the hosting proxy puts the client's address. */
  clientIpHeader?: string | undefined;
  logger?: FastifyServerOptions["logger"];
}

class ApiError extends Error {
  readonly statusCode: number;
  readonly apiCode: string;

  constructor(statusCode: number, apiCode: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.apiCode = apiCode;
  }
}

export async function buildApp(options: AppOptions): Promise<FastifyInstance> {
  const {
    sessionSecret,
    store,
    allowedOrigins = [],
    clientIpHeader,
    logger = false,
  } = options;
  const app = Fastify({ logger });
  const onError = (error: unknown) => app.log.error(error);
  const sessions = new SessionTokens(sessionSecret);
  const safety = new Safety({ store, onError });
  const gateway = new ChatGateway({ sessions, safety, onError });
  await safety.start();

  const sessionLimit = new RateLimiter(20, MINUTE_MS);
  const blockLimit = new RateLimiter(10, 60 * MINUTE_MS);
  const reportLimit = new RateLimiter(10, 60 * MINUTE_MS);

  const ipHashOf = (request: FastifyRequest) =>
    clientIpHash(request, sessionSecret, clientIpHeader);

  app.setErrorHandler<FastifyError | ApiError>((error, request, reply) => {
    const status = error.statusCode ?? 500;
    if (status >= 500) {
      request.log.error(error);
      return reply.code(500).send(errorBody("internal", "Internal error"));
    }
    const code = error instanceof ApiError ? error.apiCode : "invalid_request";
    return reply.code(status).send(errorBody(code, error.message));
  });
  app.setNotFoundHandler((_request, reply) =>
    reply.code(404).send(errorBody("not_found", "Not found")),
  );

  await app.register(websocket, {
    options: { maxPayload: MAX_FRAME_BYTES },
    preClose(done) {
      const { clients } = this.websocketServer;
      for (const client of clients) client.close(CloseCode.serviceRestart);
      // Do not let clients that never answer hold up the shutdown.
      const timer = setTimeout(() => {
        for (const client of clients) client.terminate();
      }, CLOSE_TIMEOUT_MS);
      this.websocketServer.close(() => {
        clearTimeout(timer);
        done();
      });
    },
  });
  app.addHook("onClose", async () => {
    gateway.close();
    safety.stop();
  });

  app.get("/health", async () => ({ status: "ok" }));

  app.post(
    "/api/sessions",
    {
      schema: {
        body: {
          type: "object",
          required: ["ageConfirmed"],
          properties: { ageConfirmed: { const: true } },
        },
      },
    },
    async (request, reply) => {
      const ipHash = ipHashOf(request);
      if (safety.isIpBanned(ipHash)) {
        throw new ApiError(403, "banned", "This address is banned");
      }
      take(sessionLimit, ipHash);
      return reply.code(201).send(sessions.issue());
    },
  );

  app.post<{ Body: { roomId: string } }>(
    "/api/blocks",
    { schema: { body: roomSchema({}) } },
    async (request, reply) => {
      const { room, me, partner } = findRoom(request, request.body.roomId);
      take(blockLimit, me.id);
      gateway.endRoom(room.id, me.id);
      await safety.block(me.id, partner.id);
      return reply.code(204).send();
    },
  );

  app.post<{ Body: { roomId: string; reason: ReportReason; note?: string } }>(
    "/api/reports",
    {
      schema: {
        body: roomSchema(
          {
            reason: { enum: REPORT_REASONS },
            note: { type: "string", maxLength: MAX_NOTE_LENGTH },
          },
          ["reason"],
        ),
      },
    },
    async (request, reply) => {
      const { roomId, reason, note = "" } = request.body;
      const { room, me, partner } = findRoom(request, roomId);
      take(reportLimit, me.id);
      gateway.endRoom(room.id, me.id);
      await safety.report(room, me, partner, reason, note);
      return reply.code(204).send();
    },
  );

  app.get(
    "/ws",
    {
      websocket: true,
      preValidation: async (request) => {
        const { origin, host } = request.headers;
        if (!isAllowedOrigin(origin, host, allowedOrigins)) {
          throw new ApiError(403, "forbidden_origin", "Origin not allowed");
        }
        if (!gateway.hasRoomFor(ipHashOf(request))) {
          throw new ApiError(429, "rate_limited", "Too many connections");
        }
      },
    },
    (socket, request) => gateway.accept(socket, ipHashOf(request)),
  );

  // Absent in development, where Vite serves the web app.
  if (existsSync(WEB_ROOT)) {
    await app.register(fastifyStatic, {
      root: WEB_ROOT,
      setHeaders(reply, path) {
        // Vite puts a content hash in the names of everything in assets/.
        const hashed = path.startsWith(`${WEB_ROOT}/assets/`);
        reply.header(
          "cache-control",
          hashed ? "public, max-age=31536000, immutable" : "no-cache",
        );
      },
    });
  }

  function findRoom(request: FastifyRequest, roomId: string) {
    const token = /^Bearer (.+)$/.exec(request.headers.authorization ?? "");
    const userId = token?.[1] ? sessions.verify(token[1]) : null;
    if (!userId) {
      throw new ApiError(401, "unauthorized", "Missing or invalid token");
    }
    const found = gateway.rooms.find(roomId, userId);
    if (!found) {
      throw new ApiError(404, "room_not_found", "Room not found");
    }
    return found;
  }

  return app;
}

function take(limiter: RateLimiter, key: string): void {
  if (!limiter.take(key)) {
    throw new ApiError(429, "rate_limited", "Too many requests");
  }
}

function roomSchema(properties: object, required: string[] = []) {
  return {
    type: "object",
    required: ["roomId", ...required],
    properties: { roomId: { type: "string" }, ...properties },
  };
}

function errorBody(code: string, message: string) {
  return { error: { code, message } };
}

/** Browsers always send Origin; native apps usually do not. */
function isAllowedOrigin(
  origin: string | undefined,
  host: string | undefined,
  allowed: string[],
): boolean {
  if (origin === undefined || allowed.includes(origin)) return true;
  return URL.canParse(origin) && new URL(origin).host === host;
}
