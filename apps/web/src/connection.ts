import {
  type ClientMessage,
  CloseCode,
  type ServerMessage,
} from "@strangr/server/protocol";

const TOKEN_KEY = "strangr.token";

export interface ConnectionEvents {
  message(message: ServerMessage): void;
  /** Fires once for each connection that failed or dropped. */
  closed(info: { replaced: boolean }): void;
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

  function finish(replaced: boolean): void {
    if (done) return;
    done = true;
    socket?.close();
    events.closed({ replaced });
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
      if (code === CloseCode.unauthorized) localStorage.removeItem(TOKEN_KEY);
      finish(code === CloseCode.replaced);
    };
  }

  open().catch(() => finish(false));

  return {
    send: (message) => socket?.send(JSON.stringify(message)),
    close: () => finish(false),
  };
};

async function getToken(): Promise<string> {
  const saved = localStorage.getItem(TOKEN_KEY);
  if (saved) return saved;

  // The start screen only lets people through once they confirm their age.
  const response = await fetch("/api/sessions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ageConfirmed: true }),
  });
  if (!response.ok) throw new Error(`Session refused: ${response.status}`);
  const { token } = await response.json();
  localStorage.setItem(TOKEN_KEY, token);
  return token;
}
