/**
 * The chat as pure data: a state, the events that change it, and the commands
 * that the shell in chat.ts carries out (docs/decision-0005).
 */
import type {
  ClientMessage,
  EndReason,
  Partner,
  Reaction,
  ServerMessage,
  Sticker,
} from "@strangr/server/protocol";
import type { CloseCause } from "./connection.ts";
import type { Search } from "./profile.ts";
import type { SavedChat } from "./saved-chats.ts";

const RETRY_DELAYS_MS = [1_000, 2_000, 4_000, 8_000, 15_000];
export const ACK_TIMEOUT_MS = 10_000;
const LIMITED_RETRY_MS = 5_000;
/** At most one `typing` per this long (docs/spec-message-details.md). */
const TYPING_EVERY_MS = 3_000;
/** How long "typing" shows after the last hint. */
const TYPING_SHOWN_MS = 5_000;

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

export interface Room {
  id: string;
  /** Null when the other person's app sent no profile. */
  partner: Partner | null;
  lines: ChatLine[];
  startedAt: number;
  /** This device keeps a copy. */
  saving: boolean;
  /** The other person said they keep a copy. */
  partnerSaved: boolean;
  /** When the other person last said they were typing, while it shows. */
  partnerTypingAt: number | null;
  /** When this device last said the user was typing, since its last line. */
  typingSentAt: number | null;
  /** The other person has seen my lines up to this `seq`. */
  readUpTo: number;
  /** I told them I have seen theirs up to this `seq`. */
  readSent: number;
}

export type ChatEndReason =
  EndReason | "connection_lost" | "blocked" | "reported";
export type Notice = Exclude<CloseCause, "lost">;

export type Screen =
  | { phase: "start"; notice: Notice | null }
  | { phase: "waiting"; limited: boolean }
  | { phase: "chatting"; room: Room }
  | { phase: "ended"; room: Room; reason: ChatEndReason };

/** Each connection gets a new id, so that late timers can tell it apart. */
export type Link =
  | { kind: "none" }
  | { kind: "connecting"; id: number }
  | { kind: "online"; id: number };

export interface ChatState {
  screen: Screen;
  link: Link;
  /** Connections lost in a row while searching. */
  failures: number;
  lineCount: number;
  linkCount: number;
}

export const INITIAL_STATE: ChatState = {
  screen: { phase: "start", notice: null },
  link: { kind: "none" },
  failures: 0,
  lineCount: 0,
  linkCount: 0,
};

export type ChatEvent =
  | { type: "find" }
  | { type: "skip" }
  | { type: "leave" }
  | { type: "send"; text: string; replyTo?: number | undefined }
  | { type: "sticker"; sticker: Sticker; replyTo?: number | undefined }
  /** The user saw the other person's lines up to `seq`. */
  | { type: "read"; seq: number }
  | { type: "react"; lineId: string; reaction: Reaction }
  | { type: "typing" }
  | { type: "typingTimeout"; at: number }
  | { type: "roomClosedByMe"; roomId: string; reason: "blocked" | "reported" }
  | { type: "offline" }
  | { type: "server"; message: ServerMessage }
  | { type: "closed"; cause: CloseCause }
  | { type: "reconnect" }
  | { type: "findAgain" }
  | { type: "ackTimeout"; lineId: string; linkId: number };

export type Command =
  | { type: "open"; linkId: number }
  | { type: "close" }
  | { type: "send"; message: ClientMessage }
  /** Replaces the one pending retry, if any. */
  | { type: "retryLater"; after: number; event: ChatEvent }
  | { type: "cancelRetry" }
  | { type: "later"; after: number; event: ChatEvent }
  | { type: "save"; chat: SavedChat };

/** What the reducer may read from the outside world. */
export interface Context {
  now: number;
  random: number;
  search: Search | null;
  autoSave: boolean;
}

export interface Step {
  state: ChatState;
  commands: Command[];
}

export function reduce(state: ChatState, event: ChatEvent, ctx: Context): Step {
  const step = next(state, event, ctx);
  return withSave(state, step, ctx);
}

function next(state: ChatState, event: ChatEvent, ctx: Context): Step {
  const { screen, link } = state;
  switch (event.type) {
    case "find": {
      if (screen.phase === "waiting" || screen.phase === "chatting") {
        return same(state);
      }
      const waiting = { ...state, screen: waitingScreen() };
      if (link.kind === "online") return done(waiting, find(ctx));
      // "ready" sends the search once connected.
      if (link.kind === "connecting") return same(waiting);
      return connect(waiting);
    }
    case "skip":
      if (screen.phase !== "chatting") return same(state);
      return done(
        { ...state, screen: waitingScreen() },
        send({ type: "skip" }),
      );
    case "leave":
      return done({ ...state, screen: { phase: "start", notice: null } }, [
        { type: "cancelRetry" },
        link.kind === "online"
          ? { type: "send", message: { type: "leave" } }
          : { type: "close" },
      ]);
    case "send":
    case "sticker": {
      if (screen.phase !== "chatting") return same(state);
      const id = String(state.lineCount + 1);
      const { replyTo } = event;
      const reply = replyTo === undefined ? {} : { replyTo };
      const line: ChatLine = {
        id,
        from: "me",
        text: event.type === "send" ? event.text : "",
        ...(event.type === "sticker" && { sticker: event.sticker }),
        status: "pending",
        reactions: {},
        at: ctx.now,
        ...reply,
      };
      const message: ClientMessage =
        event.type === "send"
          ? { type: "message", id, text: event.text, ...reply }
          : { type: "sticker", id, sticker: event.sticker, ...reply };
      const commands: Command[] = [{ type: "send", message }];
      // Browsers can take minutes to notice a dead connection. A missing
      // acknowledgement shows it much sooner.
      if (link.kind !== "none") {
        commands.push({
          type: "later",
          after: ACK_TIMEOUT_MS,
          event: { type: "ackTimeout", lineId: id, linkId: link.id },
        });
      }
      return done(
        {
          ...state,
          lineCount: state.lineCount + 1,
          // The line hides "typing" on the other side, so the next key says
          // so again at once.
          screen: chatting(screen.room, {
            lines: [...screen.room.lines, line],
            typingSentAt: null,
          }),
        },
        commands,
      );
    }
    case "react": {
      if (screen.phase !== "chatting") return same(state);
      const line = screen.room.lines.find(({ id }) => id === event.lineId);
      if (line?.seq === undefined) return same(state);
      const reaction =
        line.reactions.me === event.reaction ? null : event.reaction;
      return done(
        {
          ...state,
          screen: chatting(screen.room, {
            lines: setReaction(screen.room.lines, line.seq, "me", reaction),
          }),
        },
        send({ type: "react", seq: line.seq, reaction }),
      );
    }
    case "typing": {
      if (screen.phase !== "chatting") return same(state);
      const { typingSentAt } = screen.room;
      if (typingSentAt !== null && ctx.now - typingSentAt < TYPING_EVERY_MS) {
        return same(state);
      }
      return done(
        { ...state, screen: chatting(screen.room, { typingSentAt: ctx.now }) },
        send({ type: "typing" }),
      );
    }
    case "read":
      if (screen.phase !== "chatting" || event.seq <= screen.room.readSent) {
        return same(state);
      }
      return done(
        { ...state, screen: chatting(screen.room, { readSent: event.seq }) },
        send({ type: "read", seq: event.seq }),
      );
    case "typingTimeout":
      return screen.phase === "chatting" &&
        screen.room.partnerTypingAt === event.at
        ? same({
            ...state,
            screen: chatting(screen.room, { partnerTypingAt: null }),
          })
        : same(state);
    case "roomClosedByMe":
      return currentRoom(screen)?.id === event.roomId
        ? same(end(state, event.reason))
        : same(state);
    case "offline":
      return done(state, [{ type: "close" }]);
    case "ackTimeout": {
      if (screen.phase !== "chatting") return same(state);
      const line = screen.room.lines.find(({ id }) => id === event.lineId);
      const sameLink = link.kind !== "none" && link.id === event.linkId;
      return line?.status === "pending" && sameLink
        ? done(state, [{ type: "close" }])
        : same(state);
    }
    case "closed":
      return closed({ ...state, link: { kind: "none" } }, event.cause, ctx);
    case "reconnect":
      return screen.phase === "waiting" && link.kind === "none"
        ? connect(state)
        : same(state);
    case "findAgain":
      return screen.phase === "waiting" ? done(state, find(ctx)) : same(state);
    case "server":
      return receive(state, event.message, ctx);
  }
}

function closed(state: ChatState, cause: CloseCause, ctx: Context): Step {
  const { screen } = state;
  if (cause !== "lost") {
    return same({ ...state, screen: { phase: "start", notice: cause } });
  }
  switch (screen.phase) {
    case "chatting":
      return same(end(state, "connection_lost"));
    case "waiting": {
      const last = RETRY_DELAYS_MS.length - 1;
      const delay = RETRY_DELAYS_MS[Math.min(state.failures, last)] as number;
      return done({ ...state, failures: state.failures + 1 }, [
        {
          type: "retryLater",
          // Spread clients out when they all lost the same server.
          after: delay * (0.5 + ctx.random / 2),
          event: { type: "reconnect" },
        },
      ]);
    }
    // Stay offline until the user looks for someone, so that idle tabs do not
    // keep a free server awake.
    case "start":
    case "ended":
      return same(state);
  }
}

function receive(state: ChatState, message: ServerMessage, ctx: Context): Step {
  const { screen, link } = state;
  const room = screen.phase === "chatting" ? screen.room : null;
  switch (message.type) {
    case "ready": {
      const online: ChatState = {
        ...state,
        failures: 0,
        link: link.kind === "none" ? link : { kind: "online", id: link.id },
      };
      return screen.phase === "waiting"
        ? done(online, find(ctx))
        : same(online);
    }
    case "waiting":
      // Replies to an earlier search can arrive late, after the user has
      // already cancelled and searched again. The last one is right.
      return screen.phase === "chatting" || screen.phase === "waiting"
        ? same({ ...state, screen: waitingScreen() })
        : same(state);
    case "matched": {
      if (screen.phase !== "waiting" && screen.phase !== "chatting") {
        return same(state);
      }
      const matched: Room = {
        id: message.roomId,
        partner: message.partner ?? null,
        lines: [],
        startedAt: ctx.now,
        saving: ctx.autoSave,
        partnerSaved: false,
        partnerTypingAt: null,
        typingSentAt: null,
        readUpTo: 0,
        readSent: 0,
      };
      return done(
        { ...state, screen: { phase: "chatting", room: matched } },
        matched.saving ? send({ type: "saved" }) : [],
      );
    }
    case "message":
    case "sticker": {
      if (!room) return same(state);
      const line: ChatLine = {
        id: String(state.lineCount + 1),
        seq: message.seq,
        from: "stranger",
        text: message.type === "message" ? message.text : "",
        ...(message.type === "sticker" && { sticker: message.sticker }),
        status: "sent",
        reactions: {},
        at: ctx.now,
        ...(message.replyTo !== undefined && { replyTo: message.replyTo }),
      };
      return same({
        ...state,
        lineCount: state.lineCount + 1,
        screen: chatting(room, {
          lines: [...room.lines, line],
          partnerTypingAt: null,
        }),
      });
    }
    case "typing":
      if (!room) return same(state);
      return done(
        { ...state, screen: chatting(room, { partnerTypingAt: ctx.now }) },
        [
          {
            type: "later",
            after: TYPING_SHOWN_MS,
            event: { type: "typingTimeout", at: ctx.now },
          },
        ],
      );
    case "reaction":
      if (!room) return same(state);
      return same({
        ...state,
        screen: chatting(room, {
          lines: setReaction(
            room.lines,
            message.seq,
            "stranger",
            message.reaction,
          ),
        }),
      });
    case "read":
      if (!room || message.seq <= room.readUpTo) return same(state);
      return same({
        ...state,
        screen: chatting(room, { readUpTo: message.seq }),
      });
    case "partner_saved":
      if (room?.id !== message.roomId) return same(state);
      return same({ ...state, screen: chatting(room, { partnerSaved: true }) });
    case "sent":
      return same(
        mapLines(state, (line) =>
          line.id === message.id
            ? { ...line, status: "sent", seq: message.seq }
            : line,
        ),
      );
    case "error":
      if (message.id !== undefined) {
        return same(
          mapLines(state, (line) =>
            line.id === message.id ? { ...line, status: "failed" } : line,
          ),
        );
      }
      if (message.code === "rate_limited" && screen.phase === "waiting") {
        return done({ ...state, screen: { phase: "waiting", limited: true } }, [
          {
            type: "retryLater",
            after: LIMITED_RETRY_MS,
            event: { type: "findAgain" },
          },
        ]);
      }
      return same(state);
    case "ended":
      return room?.id === message.roomId
        ? same(end(state, message.reason))
        : same(state);
    // A tab opened from an older version can get messages it does not know.
    default:
      return same(state);
  }
}

/** Saves as the chat goes, so that closing the tab loses nothing. */
function withSave(before: ChatState, step: Step, ctx: Context): Step {
  const room = currentRoom(step.state.screen);
  const previous = currentRoom(before.screen);
  const changed =
    room?.lines !== previous?.lines ||
    step.state.screen.phase !== before.screen.phase;
  if (!room?.saving || !changed) return step;
  const lines = room.lines.filter(({ status }) => status === "sent");
  if (lines.length === 0) return step;
  const chat: SavedChat = {
    id: room.id,
    partner: room.partner,
    startedAt: room.startedAt,
    endedAt: ctx.now,
    lines: lines.map(
      ({ seq, from, text, sticker, reactions, at, replyTo }) => ({
        from,
        text,
        reactions,
        at,
        ...(seq !== undefined && { seq }),
        ...(sticker && { sticker }),
        ...(replyTo !== undefined && { replyTo }),
      }),
    ),
  };
  return { ...step, commands: [...step.commands, { type: "save", chat }] };
}

/** The room of a chat that is open or just ended. */
export function currentRoom(screen: Screen): Room | null {
  return screen.phase === "chatting" || screen.phase === "ended"
    ? screen.room
    : null;
}

/** Ends the open chat, or gives a chat that just ended a new reason. */
function end(state: ChatState, reason: ChatEndReason): ChatState {
  const room = currentRoom(state.screen);
  if (!room) return state;
  const lines = room.lines.map((line) =>
    line.status === "pending" ? { ...line, status: "failed" as const } : line,
  );
  return {
    ...state,
    screen: { phase: "ended", room: { ...room, lines }, reason },
  };
}

function connect(state: ChatState): Step {
  const id = state.linkCount + 1;
  return done({ ...state, linkCount: id, link: { kind: "connecting", id } }, [
    { type: "cancelRetry" },
    { type: "open", linkId: id },
  ]);
}

function find(ctx: Context): Command[] {
  return send({ type: "find", ...ctx.search });
}

function send(message: ClientMessage): Command[] {
  return [{ type: "send", message }];
}

function waitingScreen(): Screen {
  return { phase: "waiting", limited: false };
}

function chatting(room: Room, change: Partial<Room>): Screen {
  return { phase: "chatting", room: { ...room, ...change } };
}

function mapLines(
  state: ChatState,
  change: (line: ChatLine) => ChatLine,
): ChatState {
  const { screen } = state;
  if (screen.phase !== "chatting") return state;
  return {
    ...state,
    screen: chatting(screen.room, { lines: screen.room.lines.map(change) }),
  };
}

function setReaction(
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

function same(state: ChatState): Step {
  return { state, commands: [] };
}

function done(state: ChatState, commands: Command[]): Step {
  return { state, commands };
}
