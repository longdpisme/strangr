import type { Reaction, ReportReason, Sticker } from "@strangr/server/protocol";
import type { SafetyApi } from "./api.ts";
import {
  type ChatEvent,
  type ChatState,
  type Command,
  currentRoom,
  INITIAL_STATE,
  reduce,
} from "./chat-core.ts";
import type { Connect, Connection } from "./connection.ts";
import type { Search } from "./profile.ts";
import type { ChatArchive } from "./saved-chats.ts";

export type { ChatLine, ChatState } from "./chat-core.ts";

/**
 * Carries out what chat-core.ts decides: holds the connection, the timers and
 * the archive. Knows nothing about React.
 */
export class Chat {
  readonly #connect: Connect;
  readonly #safety: SafetyApi;
  readonly #archive: ChatArchive | null;
  readonly #listeners = new Set<() => void>();
  #state = INITIAL_STATE;
  #connection: { id: number; connection: Connection } | null = null;
  #retryTimer: ReturnType<typeof setTimeout> | undefined;
  #search: Search | null = null;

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

  find = (): void => this.#dispatch({ type: "find" });
  skip = (): void => this.#dispatch({ type: "skip" });
  leave = (): void => this.#dispatch({ type: "leave" });
  /** Use after the search changed while waiting. */
  searchAgain = (): void => this.#dispatch({ type: "searchAgain" });
  /** `replyTo` is the `seq` of the line it answers. */
  send = (text: string, replyTo?: number): void =>
    this.#dispatch({ type: "send", text, replyTo });
  sendSticker = (sticker: Sticker, replyTo?: number): void =>
    this.#dispatch({ type: "sticker", sticker, replyTo });
  /** The user saw the other person's lines up to `seq`. */
  markRead = (seq: number): void => this.#dispatch({ type: "read", seq });
  /** Sets, replaces or, with the same reaction again, removes mine. */
  react = (lineId: string, reaction: Reaction): void =>
    this.#dispatch({ type: "react", lineId, reaction });
  /** The user is writing; tells the other person now and then. */
  typing = (): void => this.#dispatch({ type: "typing" });
  /** The device lost its network, so the current connection is dead. */
  goOffline = (): void => this.#dispatch({ type: "offline" });

  /** Works during a chat and for 5 minutes after. Throws if it failed. */
  async block(): Promise<void> {
    const roomId = currentRoom(this.#state.screen)?.id;
    if (!roomId) return;
    await this.#safety.block(roomId);
    this.#dispatch({ type: "roomClosedByMe", roomId, reason: "blocked" });
  }

  async report(reason: ReportReason, note: string): Promise<void> {
    const roomId = currentRoom(this.#state.screen)?.id;
    if (!roomId) return;
    await this.#safety.report(roomId, reason, note);
    this.#dispatch({ type: "roomClosedByMe", roomId, reason: "reported" });
  }

  #dispatch(event: ChatEvent): void {
    const step = reduce(this.#state, event, {
      now: Date.now(),
      random: Math.random(),
      search: this.#search,
      autoSave: this.#archive?.enabled() === true,
    });
    const changed = step.state !== this.#state;
    // Set first: a command can dispatch again, for example a close.
    this.#state = step.state;
    for (const command of step.commands) this.#run(command);
    if (changed) for (const listener of this.#listeners) listener();
  }

  #run(command: Command): void {
    switch (command.type) {
      case "open": {
        const id = command.linkId;
        // Events from an earlier connection are no longer about this chat.
        const current = () => this.#connection?.id === id;
        this.#connection = {
          id,
          connection: this.#connect({
            message: (message) => {
              if (current()) this.#dispatch({ type: "server", message });
            },
            closed: (cause) => {
              if (!current()) return;
              this.#connection = null;
              this.#dispatch({ type: "closed", cause });
            },
          }),
        };
        return;
      }
      case "close":
        this.#connection?.connection.close();
        return;
      case "send":
        this.#connection?.connection.send(command.message);
        return;
      case "retryLater":
        clearTimeout(this.#retryTimer);
        this.#retryTimer = setTimeout(
          () => this.#dispatch(command.event),
          command.after,
        );
        return;
      case "cancelRetry":
        clearTimeout(this.#retryTimer);
        return;
      case "later":
        setTimeout(() => this.#dispatch(command.event), command.after);
        return;
      case "save":
        this.#archive?.save(command.chat);
        return;
    }
  }
}
