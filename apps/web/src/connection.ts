import {
  type ClientMessage,
  CloseCode,
  type ServerMessage,
} from "@strangr/server/protocol";
import { BannedError, forgetToken, getToken } from "./api.ts";

export type CloseCause = "lost" | "replaced" | "banned";

export interface ConnectionEvents {
  message(message: ServerMessage): void;
  /** Fires once for each connection that failed or dropped. */
  closed(cause: CloseCause): void;
}

/** One WebSocket connection. Create a new one to reconnect. */
export interface Connection {
  send(message: ClientMessage): void;
  close(): void;
}

export type Connect = (events: ConnectionEvents) => Connection;

export const connect: Connect = (events) => {
  let socket: WebSocket | undefined;
  let done = false;

  function finish(cause: CloseCause): void {
    if (done) return;
    done = true;
    socket?.close();
    events.closed(cause);
  }

  async function open(): Promise<void> {
    const token = await getToken();
    if (done) return;

    const scheme = location.protocol === "https:" ? "wss:" : "ws:";
    socket = new WebSocket(`${scheme}//${location.host}/ws`);
    socket.onopen = () => {
      socket?.send(JSON.stringify({ type: "hello", token }));
    };
    socket.onmessage = ({ data }) => {
      if (!done) events.message(JSON.parse(data));
    };
    socket.onclose = ({ code }) => {
      if (code === CloseCode.unauthorized) forgetToken();
      if (code === CloseCode.replaced) finish("replaced");
      else if (code === CloseCode.banned) finish("banned");
      else finish("lost");
    };
  }

  open().catch((error) => {
    finish(error instanceof BannedError ? "banned" : "lost");
  });

  return {
    send: (message) => socket?.send(JSON.stringify(message)),
    close: () => finish("lost"),
  };
};
