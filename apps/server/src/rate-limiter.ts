/** Allows `limit` actions for each key in any window of `windowMs`. */
export class RateLimiter {
  readonly #limit: number;
  readonly #windowMs: number;
  readonly #times = new Map<string, number[]>();
  #sweptAt = Date.now();

  constructor(limit: number, windowMs: number) {
    this.#limit = limit;
    this.#windowMs = windowMs;
  }

  /** Records the action and returns true, or returns false if over the limit. */
  take(key: string): boolean {
    const now = Date.now();
    this.#sweep(now);

    const recent = this.#recent(key, now);
    if (recent.length >= this.#limit) return false;
    recent.push(now);
    this.#times.set(key, recent);
    return true;
  }

  #recent(key: string, now: number): number[] {
    const times = this.#times.get(key) ?? [];
    return times.filter((time) => time > now - this.#windowMs);
  }

  #sweep(now: number): void {
    if (now - this.#sweptAt < this.#windowMs) return;
    this.#sweptAt = now;
    for (const key of this.#times.keys()) {
      if (this.#recent(key, now).length === 0) this.#times.delete(key);
    }
  }
}
