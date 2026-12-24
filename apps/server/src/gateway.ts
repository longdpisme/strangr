import type { WebSocket } from "@fastify/websocket";
import {
  commonTopics,
  type Matchmaker,
  MemoryMatchmaker,
  type Seeker,
} from "./matchmaker.ts";
import {
  type ClientMessage,
  CloseCode,
  type ErrorCode,
  type Partner,
  parseClientMessage,
  type ServerMessage,
} from "./protocol.ts";
import { RateLimiter } from "./rate-limiter.ts";
import { type Member, RoomLog } from "./room-log.ts";
import type { Safety } from "./safety.ts";
import type { SessionTokens } from "./session.ts";

const HELLO_TIMEOUT_MS = 5_000;
const PING_INTERVAL_MS = 20_000;
const MAX_MISSED_PONGS = 2;
const MAX_SOCKETS_PER_IP = 20;

interface Client extends Member {
  socket: WebSocket;
  /** From the last `find`, so that `skip` looks for the same. */
  seeker: Seeker;
}

export interface GatewayOptions {
  sessions: SessionTokens;
  safety: Safety;
  onError: (error: unknown) => void;
}

/** Connects WebSocket clients to the matchmaker and relays their messages. */
export class ChatGateway {
  readonly rooms = new RoomLog();
  readonly #sessions: SessionTokens;
  readonly #safety: Safety;
  readonly #onError: (error: unknown) => void;
  readonly #socketsPerIp = new Map<string, number>();
  readonly #clients = new Map<string, Client>();
  readonly #matchmaker: Matchmaker;
  readonly #messageLimit = new RateLimiter(5, 5_000);
  readonly #findLimit = new RateLimiter(20, 60_000);
  readonly #reactLimit = new RateLimiter(20, 10_000);

  constructor({ sessions, safety, onError }: GatewayOptions) {
    this.#sessions = sessions;
    this.#safety = safety;
    this.#onError = onError;
    this.#matchmaker = new MemoryMatchmaker(
      {
        matched: (roomId, [a, b]) => {
          this.rooms.open(roomId, [this.#member(a), this.#member(b)]);
          this.#sendMatched(a, b, roomId);
          this.#sendMatched(b, a, roomId);
        },
        ended: (roomId, partner, reason) => {
          this.rooms.end(roomId);
          this.#sendTo(partner, { type: "ended", roomId, reason });
        },
      },
      safety.isBlocked,
    );
    safety.onBansChanged = () => this.#disconnectBanned();
  }

  /** Whether this address may open one more connection. */
  hasRoomFor(ipHash: string): boolean {
    return (this.#socketsPerIp.get(ipHash) ?? 0) < MAX_SOCKETS_PER_IP;
  }

  accept(socket: WebSocket, ipHash: string): void {
    this.#countSocket(ipHash, 1);
    let state: "new" | "checking" | Client = "new";

    const helloTimer = setTimeout(
      () => socket.close(CloseCode.unauthorized),
      HELLO_TIMEOUT_MS,
    );
    const stopHeartbeat = startHeartbeat(socket);

    socket.on("message", (data) => {
      // Frames can still arrive after the server started closing the socket.
      if (socket.readyState !== socket.OPEN) return;

      const parsed = parseClientMessage(data.toString());
      if (state === "new") {
        clearTimeout(helloTimer);
        const id =
          parsed.ok && parsed.message.type === "hello"
            ? this.#sessions.verify(parsed.message.token)
            : null;
        if (id === null) {
          socket.close(CloseCode.unauthorized);
          return;
        }
        state = "checking";
        const client: Client = { id, ipHash, socket, seeker: {} };
        this.#register(client).then(
          (registered) => {
            if (registered) state = client;
          },
          (error) => {
            this.#onError(error);
            socket.close(CloseCode.internalError);
          },
        );
      } else if (state === "checking") {
        sendError(socket, "invalid_state");
      } else if (parsed.ok) {
        this.#handle(state, parsed.message);
      } else {
        sendError(socket, "invalid_message", parsed.id);
      }
    });

    // ws closes the socket itself after an error, such as an oversized frame.
    socket.on("error", () => {});

    socket.on("close", () => {
      clearTimeout(helloTimer);
      stopHeartbeat();
      this.#countSocket(ipHash, -1);
      // A replaced socket no longer owns the user's state.
      if (typeof state === "object" && this.#clients.get(state.id) === state) {
        this.#clients.delete(state.id);
        this.#matchmaker.leave(state.id, "disconnected");
        this.#safety.clearBlocks(state.id);
      }
    });
  }

  /** Ends the room for both people, if it is still open. */
  endRoom(roomId: string, userId: string): void {
    if (this.#matchmaker.roomId(userId) === roomId) {
      this.#matchmaker.leave(userId, "left");
    }
  }

  close(): void {
    this.#matchmaker.close();
  }

  #countSocket(ipHash: string, change: 1 | -1): void {
    const count = (this.#socketsPerIp.get(ipHash) ?? 0) + change;
    if (count > 0) this.#socketsPerIp.set(ipHash, count);
    else this.#socketsPerIp.delete(ipHash);
  }

  async #register(client: Client): Promise<boolean> {
    const { id, socket } = client;
    const blocks = await this.#safety.loadBlocks(id);
    if (socket.readyState !== socket.OPEN) return false;
    if (this.#safety.isBanned(client)) {
      socket.close(CloseCode.banned);
      return false;
    }

    const previous = this.#clients.get(id);
    if (previous) {
      this.#matchmaker.leave(id, "disconnected");
      previous.socket.close(CloseCode.replaced);
    }
    this.#clients.set(id, client);
    this.#safety.setBlocks(id, blocks);
    send(socket, { type: "ready" });
    return true;
  }

  #disconnectBanned(): void {
    for (const client of this.#clients.values()) {
      if (!this.#safety.isBanned(client)) continue;
      // Closing takes a moment, and nobody should be matched with them then.
      this.#matchmaker.leave(client.id, "disconnected");
      client.socket.close(CloseCode.banned);
    }
  }

  #member(id: string): Member {
    const client = this.#clients.get(id);
    const profile = client?.seeker.profile;
    return {
      id,
      ipHash: client?.ipHash ?? "",
      ...(profile && {
        shown: {
          nickname: profile.nickname,
          slogan: profile.slogan,
          avatar: profile.avatar,
        },
      }),
    };
  }

  #sendMatched(userId: string, partnerId: string, roomId: string): void {
    const mine = this.#clients.get(userId)?.seeker.profile;
    const theirs = this.#clients.get(partnerId)?.seeker.profile;
    // Age and languages stay private (docs/spec-profile.md).
    const partner: Partner | undefined = theirs && {
      nickname: theirs.nickname,
      slogan: theirs.slogan,
      avatar: theirs.avatar,
      commonTopics: commonTopics(mine, theirs),
    };
    this.#sendTo(userId, {
      type: "matched",
      roomId,
      ...(partner && { partner }),
    });
  }

  #handle(client: Client, message: ClientMessage): void {
    const { id: userId, socket } = client;
    const state = this.#matchmaker.state(userId);
    switch (message.type) {
      case "find":
        if (state !== "idle") {
          sendError(socket, "invalid_state");
          break;
        }
        client.seeker = message.profile
          ? {
              profile: message.profile,
              ...(message.prefs && { prefs: message.prefs }),
            }
          : {};
        this.#find(client);
        break;
      case "skip":
        // The partner may have left just before, so an idle user can skip too.
        if (state === "waiting") {
          sendError(socket, "invalid_state");
        } else {
          this.#matchmaker.leave(userId, "left");
          this.#find(client);
        }
        break;
      case "leave":
        this.#matchmaker.leave(userId, "left");
        break;
      case "message":
      case "sticker":
        this.#relay(userId, socket, message);
        break;
      case "react":
        this.#react(userId, socket, message);
        break;
      case "saved": {
        const partner = this.#matchmaker.partner(userId);
        const roomId = this.#matchmaker.roomId(userId);
        if (!partner || !roomId) sendError(socket, "invalid_state");
        else if (this.rooms.markSaved(roomId, userId)) {
          this.#sendTo(partner, { type: "partner_saved", roomId });
        }
        break;
      }
      case "hello":
        sendError(socket, "invalid_state");
        break;
    }
  }

  #relay(
    userId: string,
    socket: WebSocket,
    message: Extract<ClientMessage, { type: "message" | "sticker" }>,
  ): void {
    const { id } = message;
    const partner = this.#matchmaker.partner(userId);
    const roomId = this.#matchmaker.roomId(userId);
    if (!partner || !roomId) {
      sendError(socket, "invalid_state", id);
      return;
    }
    if (!this.#messageLimit.take(userId)) {
      sendError(socket, "rate_limited", id);
      return;
    }
    const at = new Date().toISOString();
    // Reports show a sticker by its code.
    const text =
      message.type === "message"
        ? message.text
        : `[sticker:${message.sticker}]`;
    const seq = this.rooms.add(roomId, { from: userId, text, at });
    this.#sendTo(
      partner,
      message.type === "message"
        ? { type: "message", seq, text, at }
        : { type: "sticker", seq, sticker: message.sticker, at },
    );
    send(socket, { type: "sent", id, seq });
  }

  #react(
    userId: string,
    socket: WebSocket,
    { seq, reaction }: Extract<ClientMessage, { type: "react" }>,
  ): void {
    const partner = this.#matchmaker.partner(userId);
    const roomId = this.#matchmaker.roomId(userId);
    if (!partner || !roomId) {
      sendError(socket, "invalid_state");
      return;
    }
    if (!this.rooms.has(roomId, seq)) {
      sendError(socket, "invalid_message");
      return;
    }
    if (!this.#reactLimit.take(userId)) {
      sendError(socket, "rate_limited");
      return;
    }
    // Reactions are not logged, so a report never contains them.
    this.#sendTo(partner, { type: "reaction", seq, reaction });
  }

  #find({ id: userId, socket, seeker }: Client): void {
    if (!this.#findLimit.take(userId)) {
      sendError(socket, "rate_limited");
      return;
    }
    this.#matchmaker.find(userId, seeker);
    if (this.#matchmaker.state(userId) === "waiting") {
      send(socket, { type: "waiting" });
    }
  }

  #sendTo(userId: string, message: ServerMessage): void {
    const client = this.#clients.get(userId);
    if (client) send(client.socket, message);
  }
}

function send(socket: WebSocket, message: ServerMessage): void {
  socket.send(JSON.stringify(message), () => {
    // A failed send is always followed by "close", which does the cleanup.
  });
}

function sendError(socket: WebSocket, code: ErrorCode, id?: string): void {
  send(socket, { type: "error", code, ...(id !== undefined && { id }) });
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
