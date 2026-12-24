import type { ReportReason } from "./protocol.ts";
import type { Member, Room } from "./room.ts";
import type { Ban, SafetyStore } from "./safety-store.ts";

const DAY_MS = 24 * 60 * 60 * 1000;
const AUTO_BAN_REPORTERS = 3;
const REFRESH_INTERVAL_MS = 60_000;
const PURGE_INTERVAL_MS = 60 * 60_000;

export interface SafetyOptions {
  store: SafetyStore;
  onError: (error: unknown) => void;
}

/**
 * Keeps the bans, and the blocks of connected users, in memory so that
 * matching people never waits for the database.
 */
export class Safety {
  readonly #store: SafetyStore;
  readonly #onError: (error: unknown) => void;
  readonly #bans = new Map<string, Ban>();
  readonly #blocks = new Map<string, Set<string>>();
  readonly #timers: NodeJS.Timeout[] = [];
  /** Called after the list of bans changed. */
  onBansChanged = () => {};

  constructor({ store, onError }: SafetyOptions) {
    this.#store = store;
    this.#onError = onError;
  }

  async start(): Promise<void> {
    await this.#store.init();
    await this.#store.purge();
    await this.#refreshBans();
    // Picks up bans made with the admin command, which runs elsewhere.
    this.#every(REFRESH_INTERVAL_MS, () => this.#refreshBans());
    this.#every(PURGE_INTERVAL_MS, () => this.#store.purge());
  }

  stop(): void {
    for (const timer of this.#timers) clearInterval(timer);
    this.#store.close();
  }

  isBanned({ id, ipHash }: Member): boolean {
    return (
      this.#isActive(this.#bans.get(`session:${id}`)) || this.isIpBanned(ipHash)
    );
  }

  isIpBanned(ipHash: string): boolean {
    return this.#isActive(this.#bans.get(`ip:${ipHash}`));
  }

  async loadBlocks(userId: string): Promise<string[]> {
    return this.#store.blockedWith(userId);
  }

  setBlocks(userId: string, others: string[]): void {
    this.#blocks.set(userId, new Set(others));
  }

  clearBlocks(userId: string): void {
    this.#blocks.delete(userId);
  }

  isBlocked = (a: string, b: string): boolean =>
    this.#blocks.get(a)?.has(b) === true ||
    this.#blocks.get(b)?.has(a) === true;

  async block(blockerId: string, blockedId: string): Promise<void> {
    this.#blocks.get(blockerId)?.add(blockedId);
    this.#blocks.get(blockedId)?.add(blockerId);
    await this.#store.addBlock(blockerId, blockedId);
  }

  async report(
    room: Room,
    reporter: Member,
    reported: Member,
    reason: ReportReason,
    note: string,
  ): Promise<void> {
    // Copied first, because the room can still change while the store works.
    const lines = room.lines.map(({ seq, from, text, at, replyTo }) => ({
      seq,
      from:
        from === reporter.id ? ("reporter" as const) : ("reported" as const),
      text,
      at,
      ...(replyTo !== undefined && { replyTo }),
    }));
    await this.block(reporter.id, reported.id);
    await this.#store.addReport({
      roomId: room.id,
      reporterId: reporter.id,
      reporterIp: reporter.ipHash,
      reportedId: reported.id,
      reportedIp: reported.ipHash,
      reason,
      note,
      lines,
      profiles: {
        ...(reporter.shown && { reporter: reporter.shown }),
        ...(reported.shown && { reported: reported.shown }),
      },
    });

    if (this.isBanned(reported)) return;
    const since = Date.now() - DAY_MS;
    const reporters = await this.#store.countReporters(reported.id, since);
    if (reporters < AUTO_BAN_REPORTERS) return;
    const ban: Ban = {
      kind: "session",
      value: reported.id,
      reason: `auto: ${reporters} reports in 24 hours`,
      expiresAt: Date.now() + DAY_MS,
    };
    await this.#store.addBan(ban);
    this.#bans.set(banKey(ban), ban);
    this.onBansChanged();
  }

  async #refreshBans(): Promise<void> {
    const bans = await this.#store.activeBans();
    this.#bans.clear();
    for (const ban of bans) this.#bans.set(banKey(ban), ban);
    this.onBansChanged();
  }

  #isActive(ban: Ban | undefined): boolean {
    if (!ban) return false;
    return ban.expiresAt === null || ban.expiresAt > Date.now();
  }

  #every(intervalMs: number, task: () => Promise<void>): void {
    const timer = setInterval(() => task().catch(this.#onError), intervalMs);
    timer.unref();
    this.#timers.push(timer);
  }
}

function banKey({ kind, value }: Ban): string {
  return `${kind}:${value}`;
}
