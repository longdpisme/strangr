/**
 * What a chat message from a connected user asks for, decided from the
 * message and the user's state alone (docs/decision-0005). The gateway carries
 * it out.
 */
import { ANYONE, type Seeker, type UserState } from "./matchmaker.ts";
import type {
  ClientMessage,
  ErrorCode,
  ServerMessage,
  Sticker,
} from "./protocol.ts";
import { hasLine, type Member, type Room, sides } from "./room.ts";

export type Route =
  | { kind: "reject"; code: ErrorCode; id?: string }
  | { kind: "find"; seeker: Seeker }
  /** Leaves the room, then searches again with the last seeker. */
  | { kind: "skip" }
  | { kind: "leave" }
  | {
      kind: "relay";
      room: Room;
      partner: Member;
      id: string;
      /** How a report shows it. */
      logged: string;
      /** What the partner gets, with the line's number and time added. */
      content:
        | { type: "message"; text: string }
        | { type: "sticker"; sticker: Sticker };
      replyTo?: number;
    }
  | { kind: "react"; partner: Member; message: ServerMessage }
  | { kind: "saved"; room: Room; partner: Member }
  | { kind: "typing"; partner: Member }
  | { kind: "read"; partner: Member; seq: number }
  /** Hints that can arrive just after the room closed need no answer. */
  | { kind: "ignore" };

export function route(
  userId: string,
  state: UserState,
  message: ClientMessage,
): Route {
  const room = state.kind === "chatting" ? state.room : null;
  const partner = room && sides(room, userId)?.partner;
  switch (message.type) {
    case "find":
      return state.kind === "idle"
        ? { kind: "find", seeker: seekerOf(message) }
        : reject("invalid_state");
    case "skip":
      // The partner may have left just before, so an idle user can skip too.
      return state.kind === "waiting"
        ? reject("invalid_state")
        : { kind: "skip" };
    case "leave":
      return { kind: "leave" };
    case "message": {
      const { id, text, replyTo } = message;
      if (!room || !partner) return reject("invalid_state", id);
      if (replyTo !== undefined && !hasLine(room, replyTo)) {
        return reject("invalid_message", id);
      }
      return {
        kind: "relay",
        room,
        partner,
        id,
        logged: text,
        content: { type: "message", text },
        ...(replyTo !== undefined && { replyTo }),
      };
    }
    case "sticker": {
      const { id, sticker, replyTo } = message;
      if (!room || !partner) return reject("invalid_state", id);
      if (replyTo !== undefined && !hasLine(room, replyTo)) {
        return reject("invalid_message", id);
      }
      return {
        kind: "relay",
        room,
        partner,
        id,
        logged: `[sticker:${sticker}]`,
        content: { type: "sticker", sticker },
        ...(replyTo !== undefined && { replyTo }),
      };
    }
    case "react": {
      const { seq, reaction } = message;
      if (!room || !partner) return reject("invalid_state");
      if (!hasLine(room, seq)) return reject("invalid_message");
      // Reactions are not logged, so a report never contains them.
      return {
        kind: "react",
        partner,
        message: { type: "reaction", seq, reaction },
      };
    }
    case "saved":
      return room && partner
        ? { kind: "saved", room, partner }
        : reject("invalid_state");
    case "typing":
      return partner ? { kind: "typing", partner } : { kind: "ignore" };
    case "read":
      if (!room || !partner) return { kind: "ignore" };
      return hasLine(room, message.seq)
        ? { kind: "read", partner, seq: message.seq }
        : reject("invalid_message");
    case "hello":
      return reject("invalid_state");
  }
}

function seekerOf({
  profile,
  prefs,
}: Extract<ClientMessage, { type: "find" }>): Seeker {
  return profile && prefs ? { kind: "profile", profile, prefs } : ANYONE;
}

function reject(code: ErrorCode, id?: string): Route {
  return { kind: "reject", code, ...(id !== undefined && { id }) };
}
