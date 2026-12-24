import { randomInt, randomUUID } from "node:crypto";
import {
  type EndReason,
  MAX_AGE,
  MIN_AGE,
  type Prefs,
  type Profile,
} from "./protocol.ts";
import { type Member, openRoom, type Room, sides } from "./room.ts";

const REMATCH_COOLDOWN_MS = 30_000;
/** Ended rooms stay for this long, so that they can still be reported. */
const KEEP_ENDED_MS = 5 * 60_000;
/** How long someone waits before each relaxed level (docs/spec-profile.md). */
const LEVEL_STARTS_MS = [0, 10_000, 20_000, 30_000];
const RETRY_INTERVAL_MS = 1_000;

/** What a waiting user looks for (docs/spec-profile.md). */
export type Seeker =
  /** Apps that send no profile, which take anyone. */
  { kind: "anyone" } | { kind: "profile"; profile: Profile; prefs: Prefs };

export const ANYONE: Seeker = { kind: "anyone" };

export interface User {
  id: string;
  ipHash: string;
}

interface Waiting {
  user: User;
  seeker: Seeker;
  since: number;
}

export interface MatchmakerEvents {
  matched(room: Room): void;
  /** Fires once for each room, with the user who did not leave. */
  ended(room: Room, partner: string, reason: EndReason): void;
}

export type UserState =
  { kind: "idle" } | { kind: "waiting" } | { kind: "chatting"; room: Room };

/**
 * Pairs users and keeps their rooms. Knows nothing about sockets, so that it
 * can be replaced when more than one server is needed (docs/decision-0001).
 */
export interface Matchmaker {
  state(userId: string): UserState;
  /** Queues an idle user. `matched` fires before this returns if someone fits. */
  find(user: User, seeker: Seeker): void;
  /** Leaves the queue or the room. Only the partner is told, through `ended`. */
  leave(userId: string, reason: EndReason): void;
  /** A room the user was in, open or ended less than 5 minutes ago. */
  recentRoom(roomId: string, userId: string): Room | null;
  close(): void;
}

export class MemoryMatchmaker implements Matchmaker {
  readonly #events: MatchmakerEvents;
  readonly #isBlocked: (a: string, b: string) => boolean;
  /** In the order they started waiting. */
  readonly #waiting = new Map<string, Waiting>();
  /** Open rooms, by user. */
  readonly #rooms = new Map<string, Room>();
  /** Open rooms and those that ended in the last 5 minutes, by id. */
  readonly #recent = new Map<string, Room>();
  readonly #forgetTimers = new Set<NodeJS.Timeout>();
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
    const room = this.#rooms.get(userId);
    if (room) return { kind: "chatting", room };
    return this.#waiting.has(userId) ? { kind: "waiting" } : { kind: "idle" };
  }

  find(user: User, seeker: Seeker): void {
    if (this.state(user.id).kind !== "idle") return;
    const entry: Waiting = { user, seeker, since: Date.now() };
    const other = this.#bestMatch(entry, Date.now());
    if (other) this.#pair(entry, other);
    else this.#waiting.set(user.id, entry);
  }

  leave(userId: string, reason: EndReason): void {
    this.#waiting.delete(userId);

    const room = this.#rooms.get(userId);
    const partner = room && sides(room, userId)?.partner;
    if (!room || !partner) return;

    this.#rooms.delete(userId);
    this.#rooms.delete(partner.id);
    this.#startCooldown(userId, partner.id);
    const timer = setTimeout(() => {
      this.#recent.delete(room.id);
      this.#forgetTimers.delete(timer);
    }, KEEP_ENDED_MS);
    timer.unref();
    this.#forgetTimers.add(timer);
    this.#events.ended(room, partner.id, reason);
  }

  recentRoom(roomId: string, userId: string): Room | null {
    const room = this.#recent.get(roomId);
    return room && sides(room, userId) ? room : null;
  }

  close(): void {
    clearInterval(this.#retryTimer);
    for (const timer of this.#cooldowns.values()) clearTimeout(timer);
    this.#cooldowns.clear();
    for (const timer of this.#forgetTimers) clearTimeout(timer);
    this.#forgetTimers.clear();
  }

  #retry(): void {
    const now = Date.now();
    // Whoever waited longest chooses first.
    for (const entry of this.#waiting.values()) {
      const other = this.#bestMatch(entry, now);
      if (other) this.#pair(entry, other);
    }
  }

  /** A random fitting user among those with the most topics in common. */
  #bestMatch(me: Waiting, now: number): Waiting | undefined {
    const myId = me.user.id;
    let best: Waiting[] = [];
    let bestScore = -1;
    for (const them of this.#waiting.values()) {
      const theirId = them.user.id;
      if (
        theirId === myId ||
        this.#cooldowns.has(pairKey(myId, theirId)) ||
        this.#isBlocked(myId, theirId) ||
        !accepts(me.seeker, them.seeker, level(me, now)) ||
        !accepts(them.seeker, me.seeker, level(them, now))
      ) {
        continue;
      }
      const score = commonTopics(me.seeker, them.seeker).length;
      if (score > bestScore) {
        best = [them];
        bestScore = score;
      } else if (score === bestScore) {
        best.push(them);
      }
    }
    return best.length > 0 ? best[randomInt(best.length)] : undefined;
  }

  #pair(a: Waiting, b: Waiting): void {
    this.#waiting.delete(a.user.id);
    this.#waiting.delete(b.user.id);
    const room = openRoom(randomUUID(), [member(a), member(b)]);
    this.#rooms.set(a.user.id, room);
    this.#rooms.set(b.user.id, room);
    this.#recent.set(room.id, room);
    this.#events.matched(room);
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

function member({ user, seeker }: Waiting): Member {
  switch (seeker.kind) {
    case "anyone":
      return user;
    case "profile": {
      const { nickname, slogan, avatar } = seeker.profile;
      return { ...user, shown: { nickname, slogan, avatar } };
    }
  }
}

/** Whether `me`, at this level, is willing to meet `them`. */
function accepts(me: Seeker, them: Seeker, level: number): boolean {
  // Gender holds at every level (docs/decision-0006).
  if (!meetsGender(me, them)) return false;
  // Apps without a profile take anyone; others meet them at level 3.
  if (me.kind === "anyone") return true;
  if (them.kind === "anyone") return level >= 3;
  const { profile, prefs } = me;

  const sharesLanguage = profile.languages.some((language) =>
    them.profile.languages.includes(language),
  );
  if (!sharesLanguage && !(level >= 4 && prefs.anyLanguage)) return false;

  const { age } = them.profile;
  // The full range means no preference, so an unknown age fits it too.
  const ageFits =
    (prefs.ageMin <= MIN_AGE && prefs.ageMax >= MAX_AGE) ||
    (age !== undefined && age >= prefs.ageMin && age <= prefs.ageMax);
  if (!ageFits && level < 3) return false;

  const topicsFit =
    profile.topics.length === 0 || commonTopics(me, them).length > 0;
  return topicsFit || level >= 2;
}

function meetsGender(me: Seeker, them: Seeker): boolean {
  if (me.kind === "anyone" || me.prefs.meet === "any") return true;
  return them.kind === "profile" && them.profile.gender === me.prefs.meet;
}

export function commonTopics(a: Seeker, b: Seeker): Profile["topics"] {
  if (a.kind === "anyone" || b.kind === "anyone") return [];
  return a.profile.topics.filter((topic) => b.profile.topics.includes(topic));
}
