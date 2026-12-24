import { randomInt, randomUUID } from "node:crypto";
import {
  type EndReason,
  MAX_AGE,
  MIN_AGE,
  type Prefs,
  type Profile,
} from "./protocol.ts";

const REMATCH_COOLDOWN_MS = 30_000;
/** How long someone waits before each relaxed level (docs/spec-profile.md). */
const LEVEL_STARTS_MS = [0, 10_000, 20_000, 30_000];
const RETRY_INTERVAL_MS = 1_000;

/** What a waiting user looks for. Without a profile, they accept anyone. */
export interface Seeker {
  profile?: Profile;
  prefs?: Prefs;
}

interface Waiting extends Seeker {
  since: number;
}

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
  find(userId: string, seeker?: Seeker): void;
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
  /** In the order they started waiting. */
  readonly #waiting = new Map<string, Waiting>();
  readonly #rooms = new Map<string, Room>();
  /** Pairs that just chatted, with the timer that lets them meet again. */
  readonly #cooldowns = new Map<string, NodeJS.Timeout>();

  constructor(
    events: MatchmakerEvents,
    isBlocked: (a: string, b: string) => boolean,
  ) {
    this.#events = events;
    this.#isBlocked = isBlocked;
    // Levels rise with time, so pairs that did not fit may fit a second later.
    this.#retryTimer = setInterval(() => this.#retry(), RETRY_INTERVAL_MS);
    this.#retryTimer.unref();
  }

  readonly #retryTimer: NodeJS.Timeout;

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

  find(userId: string, seeker: Seeker = {}): void {
    if (this.state(userId) !== "idle") return;
    const entry: Waiting = { ...seeker, since: Date.now() };
    const other = this.#bestMatch(userId, entry, Date.now());
    if (other) this.#pair(userId, other);
    else this.#waiting.set(userId, entry);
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
    clearInterval(this.#retryTimer);
    for (const timer of this.#cooldowns.values()) clearTimeout(timer);
    this.#cooldowns.clear();
  }

  #retry(): void {
    const now = Date.now();
    // Whoever waited longest chooses first.
    for (const [userId, entry] of this.#waiting) {
      const other = this.#bestMatch(userId, entry, now);
      if (other) this.#pair(userId, other);
    }
  }

  /** A random fitting user among those with the most topics in common. */
  #bestMatch(userId: string, me: Waiting, now: number): string | undefined {
    let best: string[] = [];
    let bestScore = -1;
    for (const [other, them] of this.#waiting) {
      if (
        other === userId ||
        this.#cooldowns.has(pairKey(userId, other)) ||
        this.#isBlocked(userId, other) ||
        !accepts(me, them, level(me, now)) ||
        !accepts(them, me, level(them, now))
      ) {
        continue;
      }
      const score = commonTopics(me.profile, them.profile).length;
      if (score > bestScore) {
        best = [other];
        bestScore = score;
      } else if (score === bestScore) {
        best.push(other);
      }
    }
    return best.length > 0 ? best[randomInt(best.length)] : undefined;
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
    // The next retry pairs them if they are both still waiting.
    const timer = setTimeout(
      () => this.#cooldowns.delete(key),
      REMATCH_COOLDOWN_MS,
    );
    timer.unref();
    this.#cooldowns.set(key, timer);
  }
}

function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/** 1 at first, then 2, 3 and 4 as the wait grows. */
function level({ since }: Waiting, now: number): number {
  return LEVEL_STARTS_MS.filter((start) => now - since >= start).length;
}

/** Whether `me`, at this level, is willing to meet `them`. */
function accepts(me: Seeker, them: Seeker, level: number): boolean {
  const { profile, prefs } = me;
  // Old clients send no profile and take anyone; others meet them at level 3.
  if (!profile || !prefs) return true;
  if (!them.profile) return level >= 3;

  const sharesLanguage = profile.languages.some((language) =>
    them.profile?.languages.includes(language),
  );
  if (!sharesLanguage && !(level >= 4 && prefs.anyLanguage)) return false;

  const { age } = them.profile;
  // The full range means no preference, so an unknown age fits it too.
  const ageFits =
    (prefs.ageMin <= MIN_AGE && prefs.ageMax >= MAX_AGE) ||
    (age !== undefined && age >= prefs.ageMin && age <= prefs.ageMax);
  if (!ageFits && level < 3) return false;

  const topicsFit =
    profile.topics.length === 0 ||
    commonTopics(profile, them.profile).length > 0;
  return topicsFit || level >= 2;
}

export function commonTopics(a?: Profile, b?: Profile): Profile["topics"] {
  return a && b ? a.topics.filter((topic) => b.topics.includes(topic)) : [];
}
