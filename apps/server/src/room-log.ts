const MAX_LINES = 50;
const KEEP_ENDED_MS = 5 * 60_000;

export interface Member {
  id: string;
  ipHash: string;
  /** What the others saw of them, kept for a report. */
  shown?: Shown;
}

export interface Shown {
  nickname: string;
  slogan: string;
  avatar: string;
}

export interface RoomLine {
  from: string;
  text: string;
  at: string;
}

export interface LoggedRoom {
  id: string;
  members: [Member, Member];
  lines: RoomLine[];
}

/**
 * Remembers the last lines of each room in memory, as evidence for a report.
 * Forgets a room 5 minutes after it ends.
 */
export class RoomLog {
  readonly #rooms = new Map<string, LoggedRoom>();

  open(id: string, members: [Member, Member]): void {
    this.#rooms.set(id, { id, members, lines: [] });
  }

  add(roomId: string, line: RoomLine): void {
    const lines = this.#rooms.get(roomId)?.lines;
    if (!lines) return;
    lines.push(line);
    if (lines.length > MAX_LINES) lines.shift();
  }

  end(roomId: string): void {
    setTimeout(() => this.#rooms.delete(roomId), KEEP_ENDED_MS).unref();
  }

  /** Finds a room, but only for someone who was in it. */
  find(
    roomId: string,
    userId: string,
  ): { room: LoggedRoom; me: Member; partner: Member } | null {
    const room = this.#rooms.get(roomId);
    const me = room?.members.find(({ id }) => id === userId);
    const partner = room?.members.find(({ id }) => id !== userId);
    return room && me && partner ? { room, me, partner } : null;
  }
}
