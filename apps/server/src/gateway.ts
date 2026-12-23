import type { WebSocket } from "@fastify/websocket";
import { type Matchmaker, MemoryMatchmaker } from "./matchmaker.ts";
import {
  type ClientMessage,
  CloseCode,
  parseClientMessage,
  type ServerMessage,
} from "./protocol.ts";
import type { SessionTokens } from "./session.ts";

const HELLO_TIMEOUT_MS = 5_000;
const PING_INTERVAL_MS = 20_000;
const MAX_MISSED_PONGS = 2;

/** Connects WebSocket clients to the matchmaker and relays their messages. */
export class ChatGateway {
  readonly #sessions: SessionTokens;
  readonly #sockets = new Map<string, WebSocket>();
  readonly #matchmaker: Matchmaker;

  constructor(sessions: SessionTokens) {
    this.#sessions = sessions;
    this.#matchmaker = new MemoryMatchmaker({
      matched: (userId, roomId) =>
        this.#sendTo(userId, { type: "matched", roomId }),
      ended: (userId, roomId, reason) =>
        this.#sendTo(userId, { type: "ended", roomId, reason }),
    });
  }

  accept(socket: WebSocket): void {
    let userId: string | null = null;

    const helloTimer = setTimeout(
      () => socket.close(CloseCode.unauthorized),
      HELLO_TIMEOUT_MS,
    );
    const stopHeartbeat = startHeartbeat(socket);

    socket.on("message", (data) => {
      // Frames can still arrive after the server started closing the socket.
      if (socket.readyState !== socket.OPEN) return;

      const parsed = parseClientMessage(data.toString());
      if (userId === null) {
        clearTimeout(helloTimer);
        userId =
          parsed.ok && parsed.message.type === "hello"
            ? this.#sessions.verify(parsed.message.token)
            : null;
        if (userId === null) {
          socket.close(CloseCode.unauthorized);
          return;
        }
        this.#register(userId, socket);
        return;
      }

      if (parsed.ok) {
        this.#handle(userId, socket, parsed.message);
      } else {
        send(socket, {
          type: "error",
          code: "invalid_message",
          ...(parsed.id !== undefined && { id: parsed.id }),
        });
      }
    });

    // ws closes the socket itself after an error, such as an oversized frame.
    socket.on("error", () => {});

    socket.on("close", () => {
      clearTimeout(helloTimer);
      stopHeartbeat();
      // A replaced socket no longer owns the user's state.
      if (userId !== null && this.#sockets.get(userId) === socket) {
        this.#sockets.delete(userId);
        this.#matchmaker.leave(userId, "disconnected");
      }
    });
  }

  close(): void {
    this.#matchmaker.close();
  }

  #register(userId: string, socket: WebSocket): void {
    const previous = this.#sockets.get(userId);
    this.#sockets.set(userId, socket);
    if (previous) {
      this.#matchmaker.leave(userId, "disconnected");
      previous.close(CloseCode.replaced);
    }
    send(socket, { type: "ready" });
  }

  #handle(userId: string, socket: WebSocket, message: ClientMessage): void {
    const state = this.#matchmaker.state(userId);
    switch (message.type) {
      case "find":
        if (state === "idle") this.#find(userId, socket);
        else sendInvalidState(socket);
        break;
      case "skip":
        // The partner may have left just before, so an idle user can skip too.
        if (state === "waiting") {
          sendInvalidState(socket);
        } else {
          this.#matchmaker.leave(userId, "left");
          this.#find(userId, socket);
        }
        break;
      case "leave":
        this.#matchmaker.leave(userId, "left");
        break;
      case "message":
        this.#relay(userId, socket, message);
        break;
      case "hello":
        sendInvalidState(socket);
        break;
    }
  }

  #relay(
    userId: string,
    socket: WebSocket,
    { id, text }: { id: string; text: string },
  ): void {
    const partner = this.#matchmaker.partner(userId);
    if (!partner) {
      sendInvalidState(socket, id);
      return;
    }
    const at = new Date().toISOString();
    this.#sendTo(partner, { type: "message", text, at });
    send(socket, { type: "sent", id });
  }

  #find(userId: string, socket: WebSocket): void {
    this.#matchmaker.find(userId);
    if (this.#matchmaker.state(userId) === "waiting") {
      send(socket, { type: "waiting" });
    }
  }

  #sendTo(userId: string, message: ServerMessage): void {
    const socket = this.#sockets.get(userId);
    if (socket) send(socket, message);
  }
}

function send(socket: WebSocket, message: ServerMessage): void {
  socket.send(JSON.stringify(message), () => {
    // A failed send is always followed by "close", which does the cleanup.
  });
}

function sendInvalidState(socket: WebSocket, id?: string): void {
  send(socket, {
    type: "error",
    code: "invalid_state",
    ...(id !== undefined && { id }),
  });
}

function startHeartbeat(socket: WebSocket): () => void {
  let missed = 0;
  socket.on("pong", () => {
    missed = 0;
  });
  const timer = setInterval(() => {
    if (missed >= MAX_MISSED_PONGS) {
      socket.terminate();
      return;
    }
    missed += 1;
    socket.ping();
  }, PING_INTERVAL_MS);
  return () => clearInterval(timer);
}
