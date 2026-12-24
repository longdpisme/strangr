import { RateLimiter } from "./rate-limiter.ts";

const SECOND_MS = 1_000;
const MINUTE_MS = 60 * SECOND_MS;
const HOUR_MS = 60 * MINUTE_MS;

/** The table in docs/spec-chat.md, "Chống lạm dụng". */
export const LIMITS = {
  /** For each address. */
  session: { count: 20, windowMs: MINUTE_MS },
  /** `find` and `skip`. */
  find: { count: 20, windowMs: MINUTE_MS },
  /** Messages and stickers. */
  message: { count: 5, windowMs: 5 * SECOND_MS },
  react: { count: 20, windowMs: 10 * SECOND_MS },
  /** Over this, `typing` is dropped without an error. */
  typing: { count: 20, windowMs: MINUTE_MS },
  block: { count: 10, windowMs: HOUR_MS },
  report: { count: 10, windowMs: HOUR_MS },
} as const;

export const MAX_SOCKETS_PER_IP = 20;

export type Action = keyof typeof LIMITS;
export type Limiters = Record<Action, RateLimiter>;

export function createLimiters(): Limiters {
  const make = ({ count, windowMs }: { count: number; windowMs: number }) =>
    new RateLimiter(count, windowMs);
  return {
    session: make(LIMITS.session),
    find: make(LIMITS.find),
    message: make(LIMITS.message),
    react: make(LIMITS.react),
    typing: make(LIMITS.typing),
    block: make(LIMITS.block),
    report: make(LIMITS.report),
  };
}
