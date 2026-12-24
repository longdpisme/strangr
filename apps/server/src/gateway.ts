import type { WebSocket } from "@fastify/websocket";
import type { Limiters } from "./limits.ts";
import { MAX_SOCKETS_PER_IP } from "./limits.ts";
import {
  ANYONE,
  commonTopics,
  type Matchmaker,
  MemoryMatchmaker,
  type Seeker,
  type User,
} from "./matchmaker.ts";
import { parseClientMessage } from "./parse.ts";
import {
  CloseCode,
  type ErrorCode,
  type Partner,
  type ServerMessage,
} from "./protocol.ts";
import { addLine, type Member, markSaved, type Room, sides } from "./room.ts";
import { type Route, route } from "./route.ts";
import type { Safety } from "./safety.ts";
import type { SessionTokens } from "./session.ts";

const HELLO_TIMEOUT_MS = 5_000;
const PING_INTERVAL_MS = 20_000;
const MAX_MISSED_PONGS = 2;

interface Client extends User {
  socket: WebSocket;
  /** From the last `find`, so that `skip` looks for the same. */
  seeker: Seeker;
}

/** A socket must say `hello` with a valid token before anything else. */
type Connection =
  | { kind: "new" }
  /** Loading the user's blocks and checking bans. */
  | { kind: "checking" }
  | { kind: "ready"; client: Client };

export interface GatewayOptions {
  sessions: SessionTokens;
  safety: Safety;
  limits: Limiters;
  onError: (error: unknown) => void;
}

/** Connects WebSocket clients to the matchmaker and relays their messages. */
export class ChatGateway {
  readonly #sessions: SessionTokens;
  readonly #safety: Safety;
  readonly #limits: Limiters;
  readonly #onError: (error: unknown) => void;
  readonly #socketsPerIp = new Map<string, number>();
  readonly #clients = new Map<string, Client>();
  readonly #matchmaker: Matchmaker;

  constructor({ sessions, safety, limits, onError }: GatewayOptions) {
    this.#sessions = sessions;
    this.#safety = safety;
    this.#limits = limits;
    this.#onError = onError;
    this.#matchmaker = new MemoryMatchmaker(
      {
        matched: (room) => {
          for (const { id } of room.members) this.#sendMatched(room, id);
        },
        ended: (room, partner, reason) => {
          this.#sendTo(partner, { type: "ended", roomId: room.id, reason });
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
    let connection: Connection = { kind: "new" };

    const helloTimer = setTimeout(
      () => socket.close(CloseCode.unauthorized),
      HELLO_TIMEOUT_MS,
    );
    const stopHeartbeat = startHeartbeat(socket);

    socket.on("message", (data) => {
      // Frames can still arrive after the server started closing the socket.
      if (socket.readyState !== socket.OPEN) return;

      const parsed = parseClientMessage(data.toString());
      switch (connection.kind) {
        case "new": {
          clearTimeout(helloTimer);
          const id =
            parsed.ok && parsed.message.type === "hello"
              ? this.#sessions.verify(parsed.message.token)
              : null;
          if (id === null) {
            socket.close(CloseCode.unauthorized);
            return;
          }
          connection = { kind: "checking" };
          const client: Client = { id, ipHash, socket, seeker: ANYONE };
          this.#register(client).then(
            (registered) => {
              if (registered) connection = { kind: "ready", client };
            },
            (error) => {
              this.#onError(error);
              socket.close(CloseCode.internalError);
            },
          );
          return;
        }
        case "checking":
          sendError(socket, "invalid_state");
          return;
        case "ready": {
          const { client } = connection;
          if (!parsed.ok) {
            sendError(socket, "invalid_message", parsed.id);
            return;
          }
          const state = this.#matchmaker.state(client.id);
          this.#carryOut(client, route(client.id, state, parsed.message));
          return;
        }
      }
    });

    // ws closes the socket itself after an error, such as an oversized frame.
    socket.on("error", () => {});

    socket.on("close", () => {
      clearTimeout(helloTimer);
      stopHeartbeat();
      this.#countSocket(ipHash, -1);
      if (connection.kind !== "ready") return;
      const { client } = connection;
      // A replaced socket no longer owns the user's state.
      if (this.#clients.get(client.id) === client) {
        this.#clients.delete(client.id);
        this.#matchmaker.leave(client.id, "disconnected");
        this.#safety.clearBlocks(client.id);
      }
    });
  }

  /** A room the user was in, open or recently ended, for a block or report. */
  recentRoom(
    roomId: string,
    userId: string,
  ): { room: Room; me: Member; partner: Member } | null {
    const room = this.#matchmaker.recentRoom(roomId, userId);
    const both = room && sides(room, userId);
    return room && both ? { room, ...both } : null;
  }

  /** Ends the room for both people, if it is still open. */
  endRoom(roomId: string, userId: string): void {
    const state = this.#matchmaker.state(userId);
    if (state.kind === "chatting" && state.room.id === roomId) {
      this.#matchmaker.leave(userId, "left");
    }
  }

  close(): void {
    this.#matchmaker.close();
  }

  #carryOut(client: Client, next: Route): void {
    const { id: userId, socket } = client;
    switch (next.kind) {
      case "reject":
        sendError(socket, next.code, next.id);
        return;
      case "find":
        client.seeker = next.seeker;
        this.#search(client);
        return;
      case "skip":
        this.#matchmaker.leave(userId, "left");
        this.#search(client);
        return;
      case "leave":
        this.#matchmaker.leave(userId, "left");
        return;
      case "relay": {
        const { id } = next;
        if (!this.#limits.message.take(userId)) {
          sendError(socket, "rate_limited", id);
          return;
        }
        const at = new Date().toISOString();
        const { replyTo } = next;
        const reply = replyTo === undefined ? {} : { replyTo };
        const seq = addLine(next.room, {
          from: userId,
          text: next.logged,
          at,
          ...reply,
        });
        this.#sendTo(next.partner.id, { ...next.content, seq, at, ...reply });
        send(socket, { type: "sent", id, seq });
        return;
      }
      case "react":
        if (!this.#limits.react.take(userId)) {
          sendError(socket, "rate_limited");
          return;
        }
        this.#sendTo(next.partner.id, next.message);
        return;
      case "typing":
        // Not logged, so a report never contains it.
        if (this.#limits.typing.take(userId)) {
          this.#sendTo(next.partner.id, { type: "typing" });
        }
        return;
      case "read":
        this.#sendTo(next.partner.id, { type: "read", seq: next.seq });
        return;
      case "ignore":
        return;
      case "saved":
        if (markSaved(next.room, userId)) {
          this.#sendTo(next.partner.id, {
            type: "partner_saved",
            roomId: next.room.id,
          });
        }
        return;
    }
  }

  #search({ id, ipHash, socket, seeker }: Client): void {
    if (!this.#limits.find.take(id)) {
      sendError(socket, "rate_limited");
      return;
    }
    this.#matchmaker.find({ id, ipHash }, seeker);
    if (this.#matchmaker.state(id).kind === "waiting") {
      send(socket, { type: "waiting" });
    }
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

  #sendMatched(room: Room, userId: string): void {
    const both = sides(room, userId);
    const mine = this.#clients.get(userId)?.seeker ?? ANYONE;
    const theirs = both && this.#clients.get(both.partner.id)?.seeker;
    this.#sendTo(userId, {
      type: "matched",
      roomId: room.id,
      ...(theirs && partnerView(mine, theirs)),
    });
  }

  #sendTo(userId: string, message: ServerMessage): void {
    const client = this.#clients.get(userId);
    if (client) send(client.socket, message);
  }
}

/** Age and languages stay private (docs/spec-profile.md). */
function partnerView(mine: Seeker, theirs: Seeker): { partner?: Partner } {
  switch (theirs.kind) {
    case "anyone":
      return {};
    case "profile": {
      const { nickname, slogan, avatar } = theirs.profile;
      const common = commonTopics(mine, theirs);
      return { partner: { nickname, slogan, avatar, commonTopics: common } };
    }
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
