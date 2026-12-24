import type {
  ClientMessage,
  EndReason,
  Partner,
  Reaction,
  ReportReason,
  ServerMessage,
  Sticker,
} from "@strangr/server/protocol";
import type { SafetyApi } from "./api.ts";
import type { CloseCause, Connect, Connection } from "./connection.ts";
import type { Search } from "./profile.ts";
import type { ChatArchive } from "./saved-chats.ts";

const RETRY_DELAYS_MS = [1_000, 2_000, 4_000, 8_000, 15_000];
const ACK_TIMEOUT_MS = 10_000;
const LIMITED_RETRY_MS = 5_000;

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
}

export interface ChatState {
  phase: "start" | "waiting" | "chatting" | "ended";
  online: boolean;
  /** The server refused to search again so soon. */
  limited: boolean;
  /** Why the user is back on the start screen, if they did not choose to. */
  notice: Exclude<CloseCause, "lost"> | null;
  lines: ChatLine[];
  /** Who the user is talking to; null when their app sent no profile. */
  partner: Partner | null;
  /** This device keeps a copy of the current chat. */
  saving: boolean;
  /** The other person said they keep a copy. */
  partnerSaved: boolean;
  endReason: EndReason | "connection_lost" | "blocked" | "reported" | null;
}

const INITIAL_STATE: ChatState = {
  phase: "start",
  online: false,
  limited: false,
  notice: null,
  lines: [],
  partner: null,
  saving: false,
  partnerSaved: false,
  endReason: null,
};

/** The chat as the user sees it. Knows nothing about React. */
export class Chat {
  readonly #connect: Connect;
  readonly #safety: SafetyApi;
  readonly #listeners = new Set<() => void>();
  #state = INITIAL_STATE;
  #connection: Connection | null = null;
  #roomId: string | null = null;
  #lineCount = 0;
  #failures = 0;
  #retryTimer: ReturnType<typeof setTimeout> | undefined;
  #search: Search | null = null;
  readonly #archive: ChatArchive | null;
  #startedAt = 0;

  constructor(
    connect: Connect,
    safety: SafetyApi,
    archive: ChatArchive | null = null,
  ) {
    this.#connect = connect;
    this.#safety = safety;
    this.#archive = archive;
  }

  getState = (): ChatState => this.#state;

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /** Sent with every search from now on (docs/spec-profile.md). */
  setSearch(search: Search): void {
    this.#search = search;
  }

  find(): void {
    if (this.#state.phase === "waiting" || this.#state.phase === "chatting") {
      return;
    }
    this.#startWaiting();
    if (this.#state.online) this.#sendFind();
    else this.#open();
  }

  skip(): void {
    if (this.#state.phase !== "chatting") return;
    this.#startWaiting();
    this.#connection?.send({ type: "skip" });
  }

  leave(): void {
    clearTimeout(this.#retryTimer);
    if (this.#state.online) this.#connection?.send({ type: "leave" });
    else this.#connection?.close();
    this.#roomId = null;
    this.#update({ phase: "start", lines: [], endReason: null });
  }

  send(text: string): void {
    if (this.#state.phase !== "chatting") return;
    const line = this.#addLine({ from: "me", text, status: "pending" });
    this.#deliver(line, { type: "message", id: line.id, text });
  }

  sendSticker(sticker: Sticker): void {
    if (this.#state.phase !== "chatting") return;
    const line = this.#addLine({
      from: "me",
      text: "",
      sticker,
      status: "pending",
    });
    this.#deliver(line, { type: "sticker", id: line.id, sticker });
  }

  /** Sets, replaces or, with the same reaction again, removes mine. */
  react(lineId: string, reaction: Reaction): void {
    const line = this.#state.lines.find(({ id }) => id === lineId);
    if (this.#state.phase !== "chatting" || line?.seq === undefined) return;
    const next = line.reactions.me === reaction ? null : reaction;
    this.#connection?.send({ type: "react", seq: line.seq, reaction: next });
    this.#setReaction(line.seq, "me", next);
  }

  #deliver(line: ChatLine, message: ClientMessage): void {
    const connection = this.#connection;
    connection?.send(message);

    // Browsers can take minutes to notice a dead connection. A missing
    // acknowledgement shows it much sooner.
    setTimeout(() => {
      const current = this.#state.lines.find(({ id }) => id === line.id);
      if (current?.status === "pending") connection?.close();
    }, ACK_TIMEOUT_MS);
  }

  /** Works during a chat and for 5 minutes after. Throws if it failed. */
  async block(): Promise<void> {
    const roomId = this.#roomId;
    if (!roomId) return;
    await this.#safety.block(roomId);
    if (this.#roomId === roomId) this.#end("blocked");
  }

  async report(reason: ReportReason, note: string): Promise<void> {
    const roomId = this.#roomId;
    if (!roomId) return;
    await this.#safety.report(roomId, reason, note);
    if (this.#roomId === roomId) this.#end("reported");
  }

  /** The device lost its network, so the current connection is dead. */
  goOffline(): void {
    this.#connection?.close();
  }

  #sendFind(): void {
    const message: ClientMessage = { type: "find", ...this.#search };
    this.#connection?.send(message);
  }

  #startWaiting(): void {
    this.#roomId = null;
    this.#update({
      phase: "waiting",
      limited: false,
      notice: null,
      lines: [],
      saving: false,
      partnerSaved: false,
      endReason: null,
    });
  }

  #open(): void {
    clearTimeout(this.#retryTimer);
    this.#connection = this.#connect({
      message: (message) => this.#receive(message),
      closed: (cause) => this.#closed(cause),
    });
  }

  #closed(cause: CloseCause): void {
    this.#connection = null;
    this.#update({ online: false });

    if (cause !== "lost") {
      this.#roomId = null;
      this.#update({ phase: "start", notice: cause, lines: [] });
    } else if (this.#state.phase === "chatting") {
      this.#end("connection_lost");
    } else if (this.#state.phase === "waiting") {
      const last = RETRY_DELAYS_MS.length - 1;
      const delay = RETRY_DELAYS_MS[Math.min(this.#failures, last)] as number;
      this.#failures += 1;
      // Spread clients out when they all lost the same server.
      this.#retryTimer = setTimeout(
        () => this.#open(),
        delay * (0.5 + Math.random() / 2),
      );
    }
    // Otherwise stay offline until the user looks for someone, so that idle
    // tabs do not keep a free server awake.
  }

  #receive(message: ServerMessage): void {
    const { phase } = this.#state;
    switch (message.type) {
      case "ready":
        this.#failures = 0;
        this.#update({ online: true });
        if (phase === "waiting") this.#sendFind();
        break;
      case "waiting":
        // Replies to an earlier search can arrive late, after the user has
        // already cancelled and searched again. The last one is right.
        if (phase === "chatting") this.#startWaiting();
        this.#update({ limited: false });
        break;
      case "matched":
        if (phase === "start" || phase === "ended") break;
        this.#roomId = message.roomId;
        this.#startedAt = Date.now();
        this.#update({
          phase: "chatting",
          lines: [],
          partner: message.partner ?? null,
          saving: this.#archive?.enabled() === true,
          partnerSaved: false,
        });
        if (this.#state.saving) this.#connection?.send({ type: "saved" });
        break;
      case "message":
        if (phase === "chatting") {
          this.#addLine({
            from: "stranger",
            seq: message.seq,
            text: message.text,
            status: "sent",
          });
        }
        break;
      case "sticker":
        if (phase === "chatting") {
          this.#addLine({
            from: "stranger",
            seq: message.seq,
            text: "",
            sticker: message.sticker,
            status: "sent",
          });
        }
        break;
      case "reaction":
        if (phase === "chatting") {
          this.#setReaction(message.seq, "stranger", message.reaction);
        }
        break;
      case "partner_saved":
        if (phase === "chatting" && message.roomId === this.#roomId) {
          this.#update({ partnerSaved: true });
        }
        break;
      case "sent":
        this.#update({
          lines: this.#state.lines.map((line) =>
            line.id === message.id
              ? { ...line, status: "sent", seq: message.seq }
              : line,
          ),
        });
        break;
      case "error":
        if (message.id !== undefined) {
          this.#setStatus(message.id, "failed");
        } else if (message.code === "rate_limited" && phase === "waiting") {
          this.#update({ limited: true });
          clearTimeout(this.#retryTimer);
          this.#retryTimer = setTimeout(
            () => this.#sendFind(),
            LIMITED_RETRY_MS,
          );
        }
        break;
      case "ended":
        if (phase === "chatting" && message.roomId === this.#roomId) {
          this.#end(message.reason);
        }
        break;
    }
  }

  #end(endReason: ChatState["endReason"]): void {
    this.#update({
      phase: "ended",
      endReason,
      lines: this.#state.lines.map((line) =>
        line.status === "pending" ? { ...line, status: "failed" } : line,
      ),
    });
  }

  #addLine(fields: Omit<ChatLine, "id" | "reactions" | "at">): ChatLine {
    this.#lineCount += 1;
    const line = {
      ...fields,
      id: String(this.#lineCount),
      reactions: {},
      at: Date.now(),
    };
    this.#update({ lines: [...this.#state.lines, line] });
    return line;
  }

  #setStatus(id: string, status: ChatLine["status"]): void {
    this.#update({
      lines: this.#state.lines.map((line) =>
        line.id === id ? { ...line, status } : line,
      ),
    });
  }

  #setReaction(
    seq: number,
    who: "me" | "stranger",
    reaction: Reaction | null,
  ): void {
    this.#update({
      lines: this.#state.lines.map((line) => {
        if (line.seq !== seq) return line;
        const { [who]: _old, ...others } = line.reactions;
        return {
          ...line,
          reactions: reaction ? { ...others, [who]: reaction } : others,
        };
      }),
    });
  }

  #update(change: Partial<ChatState>): void {
    const before = this.#state;
    this.#state = { ...this.#state, ...change };
    // Save as the chat goes, so that closing the tab loses nothing.
    const changed =
      this.#state.lines !== before.lines || this.#state.phase !== before.phase;
    const lines = this.#state.lines.filter(({ status }) => status === "sent");
    if (this.#state.saving && this.#roomId && changed && lines.length > 0) {
      this.#archive?.save({
        id: this.#roomId,
        partner: this.#state.partner,
        startedAt: this.#startedAt,
        endedAt: Date.now(),
        lines: lines.map(({ from, text, sticker, reactions, at }) => ({
          from,
          text,
          reactions,
          at,
          ...(sticker && { sticker }),
        })),
      });
    }
    for (const listener of this.#listeners) listener();
  }
}
