import { EventEmitter } from "node:events";
import type { WebSocket } from "@fastify/websocket";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ChatGateway } from "../src/gateway.ts";
import { createLimiters } from "../src/limits.ts";
import { Safety } from "../src/safety.ts";
import { LibsqlSafetyStore } from "../src/safety-store.ts";
import { SessionTokens } from "../src/session.ts";

class FakeSocket extends EventEmitter {
  readonly OPEN = 1;
  readyState = 1;
  send = vi.fn();
  ping = vi.fn();
  close = vi.fn();
  terminate = vi.fn();
}

let socket: FakeSocket;

beforeEach(() => {
  vi.useFakeTimers();
  const sessions = new SessionTokens("s".repeat(32));
  socket = new FakeSocket();
  const onError = vi.fn();
  const store = new LibsqlSafetyStore(":memory:");
  const safety = new Safety({ store, onError });
  new ChatGateway({
    sessions,
    safety,
    limits: createLimiters(),
    onError,
  }).accept(socket as unknown as WebSocket, "ip");
  return () => socket.emit("close");
});

afterEach(() => {
  vi.useRealTimers();
});

test("closes a connection that stays silent for 5 seconds", () => {
  vi.advanceTimersByTime(4_999);
  expect(socket.close).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(socket.close).toHaveBeenCalledWith(4003);
});

test("drops a connection after two unanswered pings", () => {
  vi.advanceTimersByTime(40_000);
  expect(socket.ping).toHaveBeenCalledTimes(2);
  expect(socket.terminate).not.toHaveBeenCalled();

  vi.advanceTimersByTime(20_000);
  expect(socket.terminate).toHaveBeenCalledOnce();
});

test("keeps a connection that answers pings", () => {
  socket.ping.mockImplementation(() => socket.emit("pong"));

  vi.advanceTimersByTime(10 * 60_000);
  expect(socket.terminate).not.toHaveBeenCalled();
});
