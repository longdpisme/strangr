import { once } from "node:events";
import type { AddressInfo } from "node:net";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, expect, test } from "vitest";
import { buildApp } from "../src/app.ts";
import { createToken, TestClient } from "./client.ts";

const logLines: string[] = [];
let app: FastifyInstance;
let url: string;

beforeEach(async () => {
  logLines.length = 0;
  app = await buildApp({
    sessionSecret: "s".repeat(32),
    allowedOrigins: ["https://web.example"],
    logger: { level: "trace", stream: { write: (l) => logLines.push(l) } },
  });
  await app.listen({ host: "127.0.0.1", port: 0 });
  url = `ws://127.0.0.1:${(app.server.address() as AddressInfo).port}/ws`;
});

afterEach(() => app.close());

async function connect(token?: string): Promise<TestClient> {
  const client = new TestClient(url);
  await once(client.socket, "open");
  client.send({ type: "hello", token: token ?? (await createToken(app)) });
  expect(await client.next()).toEqual({ type: "ready" });
  return client;
}

async function connectPair(): Promise<[TestClient, TestClient]> {
  const [a, b] = [await connect(), await connect()];
  a.send({ type: "find" });
  expect(await a.next()).toEqual({ type: "waiting" });
  b.send({ type: "find" });
  const matched = { type: "matched", roomId: expect.any(String) };
  expect(await a.next()).toEqual(matched);
  expect(await b.next()).toEqual(matched);
  return [a, b];
}

/** Proves that nothing else was sent: the next reply is to this message. */
async function expectSilence(client: TestClient): Promise<void> {
  client.send({ type: "hello", token: "again" });
  expect(await client.next()).toEqual({ type: "error", code: "invalid_state" });
}

test("GET /health reports ok", async () => {
  const response = await app.inject("/health");

  expect(response.statusCode).toBe(200);
  expect(response.json()).toEqual({ status: "ok" });
});

test("a session needs the age confirmation", async () => {
  const create = (payload?: object) =>
    app.inject({ method: "POST", url: "/api/sessions", payload });

  expect((await create({ ageConfirmed: true })).statusCode).toBe(201);
  for (const payload of [undefined, {}, { ageConfirmed: false }]) {
    const response = await create(payload);
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("invalid_request");
  }
});

test("two people are matched and exchange messages", async () => {
  const [a, b] = await connectPair();

  a.send({ type: "message", id: "1", text: "Chào bạn 👋" });
  expect(await a.next()).toEqual({ type: "sent", id: "1" });
  expect(await b.next()).toEqual({
    type: "message",
    text: "Chào bạn 👋",
    at: expect.any(String),
  });

  b.send({ type: "message", id: "2", text: "Hi" });
  expect(await b.next()).toEqual({ type: "sent", id: "2" });
  expect(await a.next()).toMatchObject({ type: "message", text: "Hi" });
});

test("a third person receives nothing from the room", async () => {
  const [a, b] = await connectPair();
  const c = await connect();
  c.send({ type: "find" });
  expect(await c.next()).toEqual({ type: "waiting" });

  a.send({ type: "message", id: "1", text: "secret" });
  await b.next();
  await expectSilence(c);
});

test("skip requeues the sender and ends the chat for the partner", async () => {
  const [a, b] = await connectPair();
  a.send({ type: "skip" });

  expect(await a.next()).toEqual({ type: "waiting" });
  expect(await b.next()).toMatchObject({ type: "ended", reason: "left" });

  const c = await connect();
  c.send({ type: "find" });
  expect(await a.next()).toMatchObject({ type: "matched" });
});

test("skip still finds someone when the partner left first", async () => {
  const [a, b] = await connectPair();
  b.send({ type: "leave" });
  expect(await a.next()).toMatchObject({ type: "ended", reason: "left" });

  a.send({ type: "skip" });
  expect(await a.next()).toEqual({ type: "waiting" });
});

test("a dropped connection ends the chat for the partner", async () => {
  const [a, b] = await connectPair();
  a.socket.terminate();

  expect(await b.next()).toMatchObject({
    type: "ended",
    reason: "disconnected",
  });
});

test("a second connection replaces the first", async () => {
  const token = await createToken(app);
  const first = await connect(token);
  const second = await connect(token);

  expect(await first.closed).toBe(4001);
  second.send({ type: "find" });
  expect(await second.next()).toEqual({ type: "waiting" });
});

test("refuses a connection that does not start with a valid hello", async () => {
  for (const message of [
    { type: "hello", token: "forged" },
    { type: "find" },
    "not json",
  ]) {
    const client = new TestClient(url);
    await once(client.socket, "open");
    client.send(message);
    expect(await client.closed).toBe(4003);
  }
});

test("rejects malformed messages and keeps the connection", async () => {
  const [a, b] = await connectPair();

  for (const message of ["not json", "null", "[]", { type: "unknown" }]) {
    a.send(message);
    expect(await a.next()).toEqual({ type: "error", code: "invalid_message" });
  }
  for (const text of ["", "   ", "x".repeat(1001), 5]) {
    a.send({ type: "message", id: "bad", text });
    expect(await a.next()).toEqual({
      type: "error",
      code: "invalid_message",
      id: "bad",
    });
  }

  a.send({ type: "message", id: "ok", text: "👋".repeat(1000) });
  expect(await a.next()).toEqual({ type: "sent", id: "ok" });
  expect(await b.next()).toMatchObject({ type: "message" });
});

test("rejects messages that do not fit the current state", async () => {
  const a = await connect();
  a.send({ type: "message", id: "1", text: "anyone?" });
  expect(await a.next()).toEqual({
    type: "error",
    code: "invalid_state",
    id: "1",
  });

  a.send({ type: "find" });
  expect(await a.next()).toEqual({ type: "waiting" });
  for (const type of ["find", "skip"]) {
    a.send({ type });
    expect(await a.next()).toEqual({ type: "error", code: "invalid_state" });
  }
});

test("closes a connection that sends an oversized frame", async () => {
  const [a, b] = await connectPair();
  a.send("x".repeat(8 * 1024 + 1));

  expect(await a.closed).toBe(1009);
  expect(await b.next()).toMatchObject({ reason: "disconnected" });
});

test("only opens a WebSocket for known origins", async () => {
  const ownOrigin = new URL(url.replace("ws:", "http:")).origin;
  for (const origin of [ownOrigin, "https://web.example"]) {
    const client = new TestClient(url, origin);
    await once(client.socket, "open");
  }

  const [error] = await once(
    new TestClient(url, "https://evil.example").socket,
    "error",
  );
  expect(error.message).toContain("403");
});

test("tells clients that the server is restarting", async () => {
  const client = await connect();
  await app.close();

  expect(await client.closed).toBe(1012);
});

test("never logs message text or tokens", async () => {
  const token = await createToken(app);
  const a = await connect(token);
  const b = await connect();
  a.send({ type: "find" });
  await a.next();
  b.send({ type: "find" });
  await b.next();
  await a.next();
  a.send({ type: "message", id: "1", text: "very-private-text" });
  await a.next();

  expect(logLines.length).toBeGreaterThan(0);
  const log = logLines.join("");
  expect(log).not.toContain("very-private-text");
  expect(log).not.toContain(token);
});
