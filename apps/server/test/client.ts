import { WebSocket } from "ws";
import type { ServerMessage } from "../src/protocol.ts";

/** A minimal chat client that hands out server messages in order. */
export class TestClient {
  readonly socket: WebSocket;
  readonly closed: Promise<number>;
  readonly #inbox: ServerMessage[] = [];
  #wake = () => {};

  constructor(url: string, headers: Record<string, string> = {}) {
    this.socket = new WebSocket(url, { headers });
    this.closed = new Promise((resolve) => {
      this.socket.once("close", resolve);
    });
    this.socket.on("message", (data) => {
      this.#inbox.push(JSON.parse(data.toString()));
      this.#wake();
    });
  }

  send(message: unknown): void {
    this.socket.send(
      typeof message === "string" ? message : JSON.stringify(message),
    );
  }

  async next(): Promise<ServerMessage> {
    while (this.#inbox.length === 0) {
      await new Promise<void>((resolve) => {
        this.#wake = resolve;
      });
    }
    return this.#inbox.shift() as ServerMessage;
  }
}
