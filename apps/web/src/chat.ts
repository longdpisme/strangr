import type { EndReason, ServerMessage } from "@strangr/server/protocol";
import type { Connect, Connection } from "./connection.ts";

const RETRY_DELAYS_MS = [1_000, 2_000, 4_000, 8_000, 15_000];
const ACK_TIMEOUT_MS = 10_000;

export interface ChatLine {
  id: string;
  from: "me" | "stranger";
  text: string;
  status: "pending" | "sent" | "failed";
}

export interface ChatState {
  phase: "start" | "waiting" | "chatting" | "ended";
  online: boolean;
  /** Another tab took over this session. */
  replaced: boolean;
  lines: ChatLine[];
  endReason: EndReason | "connection_lost" | null;
}

const INITIAL_STATE: ChatState = {
  phase: "start",
  online: false,
  replaced: false,
  lines: [],
  endReason: null,
};

/** The chat as the user sees it. Knows nothing about React. */
export class Chat {
  readonly #connect: Connect;
  readonly #listeners = new Set<() => void>();
  #state = INITIAL_STATE;
  #connection: Connection | null = null;
  #roomId: string | null = null;
  #lineCount = 0;
  #failures = 0;
  #retryTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(connect: Connect) {
    this.#connect = connect;
  }

  getState = (): ChatState => this.#state;

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  find(): void {
    if (this.#state.phase === "waiting" || this.#state.phase === "chatting") {
      return;
    }
    this.#startWaiting();
    if (this.#state.online) this.#connection?.send({ type: "find" });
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
    this.#update({ phase: "start", lines: [], endReason: null });
  }

  send(text: string): void {
    if (this.#state.phase !== "chatting") return;
    const line = this.#addLine("me", text, "pending");
    const connection = this.#connection;
    connection?.send({ type: "message", id: line.id, text });

    // Browsers can take minutes to notice a dead connection. A missing
    // acknowledgement shows it much sooner.
    setTimeout(() => {
      const current = this.#state.lines.find(({ id }) => id === line.id);
      if (current?.status === "pending") connection?.close();
    }, ACK_TIMEOUT_MS);
  }

  /** The device lost its network, so the current connection is dead. */
  goOffline(): void {
    this.#connection?.close();
  }

  #startWaiting(): void {
    this.#roomId = null;
    this.#update({
      phase: "waiting",
      replaced: false,
      lines: [],
      endReason: null,
    });
  }

  #open(): void {
    clearTimeout(this.#retryTimer);
    this.#connection = this.#connect({
      message: (message) => this.#receive(message),
      closed: ({ replaced }) => this.#closed(replaced),
    });
  }

  #closed(replaced: boolean): void {
    this.#connection = null;
    this.#update({ online: false });

    if (replaced) {
      this.#update({ phase: "start", replaced: true, lines: [] });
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
        if (phase === "waiting") this.#connection?.send({ type: "find" });
        break;
      case "waiting":
        // Replies to an earlier search can arrive late, after the user has
        // already cancelled and searched again. The last one is right.
        if (phase === "chatting") this.#startWaiting();
        break;
      case "matched":
        if (phase === "start" || phase === "ended") break;
        this.#roomId = message.roomId;
        this.#update({ phase: "chatting", lines: [] });
        break;
      case "message":
        if (phase === "chatting") {
          this.#addLine("stranger", message.text, "sent");
        }
        break;
      case "sent":
        this.#setStatus(message.id, "sent");
        break;
      case "error":
        if (message.id !== undefined) this.#setStatus(message.id, "failed");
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

  #addLine(
    from: ChatLine["from"],
    text: string,
    status: ChatLine["status"],
  ): ChatLine {
    this.#lineCount += 1;
    const line = { id: String(this.#lineCount), from, text, status };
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

  #update(change: Partial<ChatState>): void {
    this.#state = { ...this.#state, ...change };
    for (const listener of this.#listeners) listener();
  }
}
