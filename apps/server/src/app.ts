import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import fastifyStatic from "@fastify/static";
import websocket from "@fastify/websocket";
import Fastify, {
  type FastifyError,
  type FastifyInstance,
  type FastifyServerOptions,
} from "fastify";
import { ChatGateway } from "./gateway.ts";
import { CloseCode } from "./protocol.ts";
import { SessionTokens } from "./session.ts";

// Resolves to apps/web/dist from both src/ and dist/.
const WEB_ROOT = fileURLToPath(new URL("../../web/dist", import.meta.url));
const MAX_FRAME_BYTES = 8 * 1024;
const CLOSE_TIMEOUT_MS = 1_000;

export interface AppOptions {
  sessionSecret: string;
  /** Origins allowed to open a WebSocket, besides the server's own. */
  allowedOrigins?: string[];
  logger?: FastifyServerOptions["logger"];
}

export async function buildApp(options: AppOptions): Promise<FastifyInstance> {
  const { sessionSecret, allowedOrigins = [], logger = false } = options;
  const app = Fastify({ logger });
  const sessions = new SessionTokens(sessionSecret);
  const gateway = new ChatGateway(sessions);

  app.setErrorHandler<FastifyError>((error, request, reply) => {
    const status = error.statusCode ?? 500;
    if (status >= 500) {
      request.log.error(error);
      return reply.code(500).send(errorBody("internal", "Internal error"));
    }
    return reply.code(status).send(errorBody("invalid_request", error.message));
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
  app.addHook("onClose", async () => gateway.close());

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
    async (_request, reply) => reply.code(201).send(sessions.issue()),
  );

  app.get(
    "/ws",
    {
      websocket: true,
      preValidation: async (request, reply) => {
        const { origin, host } = request.headers;
        if (!isAllowedOrigin(origin, host, allowedOrigins)) {
          return reply
            .code(403)
            .send(errorBody("forbidden_origin", "Origin not allowed"));
        }
      },
    },
    (socket) => gateway.accept(socket),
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

  return app;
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
