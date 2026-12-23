import { randomInt, randomUUID } from "node:crypto";
import type { EndReason } from "./protocol.ts";

const REMATCH_COOLDOWN_MS = 30_000;

export interface MatchmakerEvents {
  matched(roomId: string, users: [string, string]): void;
  /** Fires once for each room, with the user who did not leave. */
  ended(roomId: string, partner: string, reason: EndReason): void;
}

export type UserState = "idle" | "waiting" | "chatting";

/**
 * Pairs users and tracks their rooms. Knows nothing about sockets, so that it
 * can be replaced when more than one server is needed (docs/decision-0001).
 */
export interface Matchmaker {
  state(userId: string): UserState;
  partner(userId: string): string | undefined;
  roomId(userId: string): string | undefined;
  /** Queues an idle user. `matched` fires before this returns if someone fits. */
  find(userId: string): void;
  /** Leaves the queue or the room. Only the partner is told, through `ended`. */
  leave(userId: string, reason: EndReason): void;
  close(): void;
}

interface Room {
  id: string;
  users: [string, string];
}

export class MemoryMatchmaker implements Matchmaker {
  readonly #events: MatchmakerEvents;
  readonly #isBlocked: (a: string, b: string) => boolean;
  readonly #waiting = new Set<string>();
  readonly #rooms = new Map<string, Room>();
  /** Pairs that just chatted, with the timer that lets them meet again. */
  readonly #cooldowns = new Map<string, NodeJS.Timeout>();

  constructor(
    events: MatchmakerEvents,
    isBlocked: (a: string, b: string) => boolean,
  ) {
    this.#events = events;
    this.#isBlocked = isBlocked;
  }

  state(userId: string): UserState {
    if (this.#rooms.has(userId)) return "chatting";
    return this.#waiting.has(userId) ? "waiting" : "idle";
  }

  partner(userId: string): string | undefined {
    return this.#rooms.get(userId)?.users.find((user) => user !== userId);
  }

  roomId(userId: string): string | undefined {
    return this.#rooms.get(userId)?.id;
  }

  find(userId: string): void {
    if (this.state(userId) !== "idle") return;

    const candidates = [...this.#waiting].filter(
      (other) =>
        !this.#cooldowns.has(pairKey(userId, other)) &&
        !this.#isBlocked(userId, other),
    );
    if (candidates.length === 0) {
      this.#waiting.add(userId);
      return;
    }
    const other = candidates[randomInt(candidates.length)] as string;
    this.#pair(userId, other);
  }

  leave(userId: string, reason: EndReason): void {
    this.#waiting.delete(userId);

    const room = this.#rooms.get(userId);
    const partner = this.partner(userId);
    if (!room || !partner) return;

    this.#rooms.delete(userId);
    this.#rooms.delete(partner);
    this.#startCooldown(userId, partner);
    this.#events.ended(room.id, partner, reason);
  }

  close(): void {
    for (const timer of this.#cooldowns.values()) clearTimeout(timer);
    this.#cooldowns.clear();
  }

  #pair(a: string, b: string): void {
    this.#waiting.delete(a);
    this.#waiting.delete(b);
    const room: Room = { id: randomUUID(), users: [a, b] };
    this.#rooms.set(a, room);
    this.#rooms.set(b, room);
    this.#events.matched(room.id, room.users);
  }

  #startCooldown(a: string, b: string): void {
    const key = pairKey(a, b);
    const timer = setTimeout(() => {
      this.#cooldowns.delete(key);
      // Any other possible pair was already made by find(), so only these two
      // can have been held back by this cooldown.
      if (
        this.#waiting.has(a) &&
        this.#waiting.has(b) &&
        !this.#isBlocked(a, b)
      ) {
        this.#pair(a, b);
      }
    }, REMATCH_COOLDOWN_MS);
    timer.unref();
    this.#cooldowns.set(key, timer);
  }
}

function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}
