const MAX_LINES = 50;

export interface Member {
  id: string;
  ipHash: string;
  /** What the other person saw of them, kept for a report. */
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

/** Two people in a chat, and what a report needs of it. */
export interface Room {
  id: string;
  members: [Member, Member];
  /** The last lines, kept in memory only, as evidence for a report. */
  lines: RoomLine[];
  /** Messages and stickers sent so far; each one's number is its `seq`. */
  count: number;
  /** Who said they keep a copy of the room. */
  savedBy: Set<string>;
}

export function openRoom(id: string, members: [Member, Member]): Room {
  return { id, members, lines: [], count: 0, savedBy: new Set() };
}

/** Logs a line in the room and returns its `seq`. */
export function addLine(room: Room, line: RoomLine): number {
  room.lines.push(line);
  if (room.lines.length > MAX_LINES) room.lines.shift();
  room.count += 1;
  return room.count;
}

/** Records that someone saves the room; false if they already had. */
export function markSaved(room: Room, userId: string): boolean {
  if (room.savedBy.has(userId)) return false;
  room.savedBy.add(userId);
  return true;
}

/** Whether a line with this `seq` was sent in the room. */
export function hasLine(room: Room, seq: number): boolean {
  return seq <= room.count;
}

/** The two members seen from one of them, or null for an outsider. */
export function sides(
  room: Room,
  userId: string,
): { me: Member; partner: Member } | null {
  const [a, b] = room.members;
  if (a.id === userId) return { me: a, partner: b };
  if (b.id === userId) return { me: b, partner: a };
  return null;
}
