import { type Client, createClient, type Row } from "@libsql/client";
import type { ReportReason } from "./protocol.ts";
import type { Shown } from "./room.ts";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Sessions last 30 days too, so older blocks no longer match anyone. */
const RETENTION_MS = 30 * DAY_MS;

export type BanKind = "session" | "ip";

export interface Ban {
  kind: BanKind;
  value: string;
  reason: string;
  /** Milliseconds since the epoch, or null for a permanent ban. */
  expiresAt: number | null;
}

export interface NewReport {
  roomId: string;
  reporterId: string;
  reporterIp: string;
  reportedId: string;
  reportedIp: string;
  reason: ReportReason;
  note: string;
  /** `seq` and `replyTo` are missing in reports made before replies. */
  lines: {
    seq?: number;
    from: "reporter" | "reported";
    text: string;
    at: string;
    replyTo?: number;
  }[];
  /** Missing for someone whose client sent no profile. */
  profiles: { reporter?: Shown; reported?: Shown };
}

export interface Report extends NewReport {
  id: number;
  createdAt: number;
}

/** Everything that must survive a restart (docs/decision-0001). */
export interface SafetyStore {
  init(): Promise<void>;
  addBlock(blockerId: string, blockedId: string): Promise<void>;
  /** Everyone this user blocked or was blocked by. */
  blockedWith(userId: string): Promise<string[]>;
  /** Saves a report once for each reporter and room. */
  addReport(report: NewReport): Promise<void>;
  /** Counts the different addresses that reported this user since a time. */
  countReporters(reportedId: string, since: number): Promise<number>;
  listReports(limit: number): Promise<Report[]>;
  getReport(id: number): Promise<Report | null>;
  addBan(ban: Ban): Promise<void>;
  removeBan(kind: BanKind, value: string): Promise<boolean>;
  activeBans(): Promise<Ban[]>;
  purge(): Promise<void>;
  close(): void;
}

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    room_id TEXT NOT NULL,
    reporter_id TEXT NOT NULL,
    reporter_ip TEXT NOT NULL,
    reported_id TEXT NOT NULL,
    reported_ip TEXT NOT NULL,
    reason TEXT NOT NULL,
    note TEXT NOT NULL,
    lines TEXT NOT NULL,
    profiles TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL,
    UNIQUE (room_id, reporter_id)
  );
  CREATE INDEX IF NOT EXISTS reports_reported
    ON reports (reported_id, created_at);
  CREATE TABLE IF NOT EXISTS blocks (
    blocker_id TEXT NOT NULL,
    blocked_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (blocker_id, blocked_id)
  );
  CREATE INDEX IF NOT EXISTS blocks_blocked ON blocks (blocked_id);
  CREATE TABLE IF NOT EXISTS bans (
    kind TEXT NOT NULL,
    value TEXT NOT NULL,
    reason TEXT NOT NULL,
    expires_at INTEGER,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (kind, value)
  );
`;

/** Works with a local SQLite file and with Turso, depending on the URL. */
export class LibsqlSafetyStore implements SafetyStore {
  readonly #db: Client;

  constructor(url: string, authToken?: string) {
    this.#db = createClient({ url, ...(authToken && { authToken }) });
  }

  async init(): Promise<void> {
    await this.#db.executeMultiple(SCHEMA);
    // Databases made before profiles existed (docs/spec-profile.md).
    const { rows } = await this.#db.execute("PRAGMA table_info(reports)");
    if (!rows.some(({ name }) => name === "profiles")) {
      await this.#db.execute(
        "ALTER TABLE reports ADD COLUMN profiles TEXT NOT NULL DEFAULT '{}'",
      );
    }
  }

  async addBlock(blockerId: string, blockedId: string): Promise<void> {
    await this.#db.execute({
      sql: "INSERT OR IGNORE INTO blocks VALUES (?, ?, ?)",
      args: [blockerId, blockedId, Date.now()],
    });
  }

  async blockedWith(userId: string): Promise<string[]> {
    const { rows } = await this.#db.execute({
      sql: `SELECT blocked_id AS id FROM blocks WHERE blocker_id = ?
            UNION SELECT blocker_id FROM blocks WHERE blocked_id = ?`,
      args: [userId, userId],
    });
    return rows.map(({ id }) => String(id));
  }

  async addReport(report: NewReport): Promise<void> {
    await this.#db.execute({
      sql: `INSERT OR IGNORE INTO reports
              (room_id, reporter_id, reporter_ip, reported_id, reported_ip,
               reason, note, lines, profiles, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        report.roomId,
        report.reporterId,
        report.reporterIp,
        report.reportedId,
        report.reportedIp,
        report.reason,
        report.note,
        JSON.stringify(report.lines),
        JSON.stringify(report.profiles),
        Date.now(),
      ],
    });
  }

  async countReporters(reportedId: string, since: number): Promise<number> {
    const { rows } = await this.#db.execute({
      sql: `SELECT COUNT(DISTINCT reporter_ip) AS total FROM reports
            WHERE reported_id = ? AND created_at > ?`,
      args: [reportedId, since],
    });
    return Number(rows[0]?.total);
  }

  async listReports(limit: number): Promise<Report[]> {
    const { rows } = await this.#db.execute({
      sql: "SELECT * FROM reports ORDER BY id DESC LIMIT ?",
      args: [limit],
    });
    return rows.map(toReport);
  }

  async getReport(id: number): Promise<Report | null> {
    const { rows } = await this.#db.execute({
      sql: "SELECT * FROM reports WHERE id = ?",
      args: [id],
    });
    return rows[0] ? toReport(rows[0]) : null;
  }

  async addBan(ban: Ban): Promise<void> {
    await this.#db.execute({
      sql: "INSERT OR REPLACE INTO bans VALUES (?, ?, ?, ?, ?)",
      args: [ban.kind, ban.value, ban.reason, ban.expiresAt, Date.now()],
    });
  }

  async removeBan(kind: BanKind, value: string): Promise<boolean> {
    const { rowsAffected } = await this.#db.execute({
      sql: "DELETE FROM bans WHERE kind = ? AND value = ?",
      args: [kind, value],
    });
    return rowsAffected > 0;
  }

  async activeBans(): Promise<Ban[]> {
    const { rows } = await this.#db.execute({
      sql: "SELECT * FROM bans WHERE expires_at IS NULL OR expires_at > ?",
      args: [Date.now()],
    });
    return rows.map((row) => ({
      kind: row.kind as BanKind,
      value: String(row.value),
      reason: String(row.reason),
      expiresAt: row.expires_at === null ? null : Number(row.expires_at),
    }));
  }

  async purge(): Promise<void> {
    const now = Date.now();
    const oldest = now - RETENTION_MS;
    await this.#db.batch(
      [
        { sql: "DELETE FROM reports WHERE created_at <= ?", args: [oldest] },
        { sql: "DELETE FROM blocks WHERE created_at <= ?", args: [oldest] },
        { sql: "DELETE FROM bans WHERE expires_at <= ?", args: [now] },
      ],
      "write",
    );
  }

  close(): void {
    this.#db.close();
  }
}

function toReport(row: Row): Report {
  return {
    id: Number(row.id),
    roomId: String(row.room_id),
    reporterId: String(row.reporter_id),
    reporterIp: String(row.reporter_ip),
    reportedId: String(row.reported_id),
    reportedIp: String(row.reported_ip),
    reason: row.reason as ReportReason,
    note: String(row.note),
    lines: JSON.parse(String(row.lines)),
    profiles: JSON.parse(String(row.profiles)),
    createdAt: Number(row.created_at),
  };
}
