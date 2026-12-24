/**
 * The lines of one chat, as pure functions over arrays (docs/decision-0005).
 */
import type {
  ClientMessage,
  Reaction,
  ServerMessage,
  Sticker,
} from "@strangr/server/protocol";
import type { SavedLine } from "./saved-chats.ts";

export interface ChatLine {
  id: string;
  /** The number the server gave it, once known; reactions refer to it. */
  seq?: number;
  from: "me" | "stranger";
  text: string;
  sticker?: Sticker;
  status: "pending" | "sent" | "failed";
  reactions: { me?: Reaction; stranger?: Reaction };
  at: number;
  /** The `seq` of the line this one answers. */
  replyTo?: number;
}

/** What the user can send: some text or a sticker. */
export type Content =
  { type: "send"; text: string } | { type: "sticker"; sticker: Sticker };

/** A line the user writes, and the message that carries it. */
export function outgoing(
  id: string,
  content: Content,
  at: number,
  replyTo: number | undefined,
): { line: ChatLine; message: ClientMessage } {
  const reply = replyTo === undefined ? {} : { replyTo };
  const line: ChatLine = {
    id,
    from: "me",
    text: content.type === "send" ? content.text : "",
    ...(content.type === "sticker" && { sticker: content.sticker }),
    status: "pending",
    reactions: {},
    at,
    ...reply,
  };
  const message: ClientMessage =
    content.type === "send"
      ? { type: "message", id, text: content.text, ...reply }
      : { type: "sticker", id, sticker: content.sticker, ...reply };
  return { line, message };
}

/** A line from the other person. */
export function incoming(
  id: string,
  message: Extract<ServerMessage, { type: "message" | "sticker" }>,
  at: number,
): ChatLine {
  return {
    id,
    seq: message.seq,
    from: "stranger",
    text: message.type === "message" ? message.text : "",
    ...(message.type === "sticker" && { sticker: message.sticker }),
    status: "sent",
    reactions: {},
    at,
    ...(message.replyTo !== undefined && { replyTo: message.replyTo }),
  };
}

export function markSent(lines: ChatLine[], id: string, seq: number) {
  return lines.map((line) =>
    line.id === id ? { ...line, status: "sent" as const, seq } : line,
  );
}

export function markFailed(lines: ChatLine[], id: string) {
  return lines.map((line) =>
    line.id === id ? { ...line, status: "failed" as const } : line,
  );
}

/** When the chat ends, nothing still waiting will arrive. */
export function failPending(lines: ChatLine[]) {
  return lines.map((line) =>
    line.status === "pending" ? { ...line, status: "failed" as const } : line,
  );
}

/** Sets or, with null, removes one side's reaction to the line `seq`. */
export function setReaction(
  lines: ChatLine[],
  seq: number,
  who: "me" | "stranger",
  reaction: Reaction | null,
): ChatLine[] {
  return lines.map((line) => {
    if (line.seq !== seq) return line;
    const { [who]: _old, ...others } = line.reactions;
    return {
      ...line,
      reactions: reaction ? { ...others, [who]: reaction } : others,
    };
  });
}

/** The lines worth keeping: those that reached the other person. */
export function toSaved(lines: ChatLine[]): SavedLine[] {
  return lines
    .filter(({ status }) => status === "sent")
    .map(({ seq, from, text, sticker, reactions, at, replyTo }) => ({
      from,
      text,
      reactions,
      at,
      ...(seq !== undefined && { seq }),
      ...(sticker && { sticker }),
      ...(replyTo !== undefined && { replyTo }),
    }));
}
