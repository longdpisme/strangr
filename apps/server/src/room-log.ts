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
  /** Messages and stickers sent so far; each one's number is its `seq`. */
  count: number;
  /** Who said they keep a copy of the room. */
  savedBy: Set<string>;
}

/**
 * Remembers the last lines of each room in memory, as evidence for a report.
 * Forgets a room 5 minutes after it ends.
 */
export class RoomLog {
  readonly #rooms = new Map<string, LoggedRoom>();

  open(id: string, members: [Member, Member]): void {
    this.#rooms.set(id, {
      id,
      members,
      lines: [],
      count: 0,
      savedBy: new Set(),
    });
  }

  /** Logs a line and returns its `seq`, or 0 for an unknown room. */
  add(roomId: string, line: RoomLine): number {
    const room = this.#rooms.get(roomId);
    if (!room) return 0;
    room.lines.push(line);
    if (room.lines.length > MAX_LINES) room.lines.shift();
    room.count += 1;
    return room.count;
  }

  /** Records that someone saves the room; false if they already had. */
  markSaved(roomId: string, userId: string): boolean {
    const savedBy = this.#rooms.get(roomId)?.savedBy;
    if (!savedBy || savedBy.has(userId)) return false;
    savedBy.add(userId);
    return true;
  }

  /** Whether a line with this `seq` was sent in the room. */
  has(roomId: string, seq: number): boolean {
    return seq <= (this.#rooms.get(roomId)?.count ?? 0);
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
