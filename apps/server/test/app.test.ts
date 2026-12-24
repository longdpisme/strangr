import { once } from "node:events";
import { afterEach, beforeEach, expect, test } from "vitest";
import { TestClient } from "./client.ts";
import { match, TestServer } from "./server.ts";

let server: TestServer;

beforeEach(async () => {
  server = await TestServer.start();
});

afterEach(() => server.stop());

/** Proves that nothing else was sent: the next reply is to this message. */
async function expectSilence(client: TestClient): Promise<void> {
  client.send({ type: "hello", token: "again" });
  expect(await client.next()).toEqual({ type: "error", code: "invalid_state" });
}

test("GET /health reports ok", async () => {
  const response = await server.app.inject("/health");

  expect(response.statusCode).toBe(200);
  expect(response.json()).toEqual({ status: "ok" });
});

test("a session needs the age confirmation", async () => {
  const create = (payload?: object) =>
    server.app.inject({ method: "POST", url: "/api/sessions", payload });

  expect((await create({ ageConfirmed: true })).statusCode).toBe(201);
  for (const payload of [undefined, {}, { ageConfirmed: false }]) {
    const response = await create(payload);
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("invalid_request");
  }
});

test("two people are matched and exchange messages", async () => {
  const [a, b] = await server.connectPair();

  a.send({ type: "message", id: "1", text: "Chào bạn 👋" });
  expect(await a.next()).toEqual({ type: "sent", id: "1", seq: 1 });
  expect(await b.next()).toEqual({
    type: "message",
    seq: 1,
    text: "Chào bạn 👋",
    at: expect.any(String),
  });

  b.send({ type: "message", id: "2", text: "Hi" });
  expect(await b.next()).toEqual({ type: "sent", id: "2", seq: 2 });
  expect(await a.next()).toMatchObject({ type: "message", text: "Hi" });
});

test("a third person receives nothing from the room", async () => {
  const [a, b] = await server.connectPair();
  const c = await server.connect();
  c.send({ type: "find" });
  expect(await c.next()).toEqual({ type: "waiting" });

  a.send({ type: "message", id: "1", text: "secret" });
  await b.next();
  await expectSilence(c);
});

test("skip requeues the sender and ends the chat for the partner", async () => {
  const [a, b] = await server.connectPair();
  a.send({ type: "skip" });

  expect(await a.next()).toEqual({ type: "waiting" });
  expect(await b.next()).toMatchObject({ type: "ended", reason: "left" });

  const c = await server.connect();
  c.send({ type: "find" });
  expect(await a.next()).toMatchObject({ type: "matched" });
});

test("skip still finds someone when the partner left first", async () => {
  const [a, b] = await server.connectPair();
  b.send({ type: "leave" });
  expect(await a.next()).toMatchObject({ type: "ended", reason: "left" });

  a.send({ type: "skip" });
  expect(await a.next()).toEqual({ type: "waiting" });
});

test("a dropped connection ends the chat for the partner", async () => {
  const [a, b] = await server.connectPair();
  a.socket.terminate();

  expect(await b.next()).toMatchObject({
    type: "ended",
    reason: "disconnected",
  });
});

test("a second connection replaces the first", async () => {
  const token = await server.createToken();
  const first = await server.connect(token);
  const second = await server.connect(token);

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
    const client = new TestClient(server.url);
    await once(client.socket, "open");
    client.send(message);
    expect(await client.closed).toBe(4003);
  }
});

test("rejects malformed messages and keeps the connection", async () => {
  const [a, b] = await server.connectPair();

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
  expect(await a.next()).toEqual({ type: "sent", id: "ok", seq: 1 });
  expect(await b.next()).toMatchObject({ type: "message" });
});

test("rejects messages that do not fit the current state", async () => {
  const a = await server.connect();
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
  const [a, b] = await server.connectPair();
  a.send("x".repeat(8 * 1024 + 1));

  expect(await a.closed).toBe(1009);
  expect(await b.next()).toMatchObject({ reason: "disconnected" });
});

test("only opens a WebSocket for known origins", async () => {
  const ownOrigin = new URL(server.url.replace("ws:", "http:")).origin;
  for (const origin of [ownOrigin, "https://web.example"]) {
    const client = new TestClient(server.url, { origin });
    await once(client.socket, "open");
  }

  const [error] = await once(
    new TestClient(server.url, { origin: "https://evil.example" }).socket,
    "error",
  );
  expect(error.message).toContain("403");
});

test("tells clients that the server is restarting", async () => {
  const client = await server.connect();
  await server.app.close();

  expect(await client.closed).toBe(1012);
});

test("never logs message text or tokens", async () => {
  const token = await server.createToken();
  const a = await server.connect(token);
  const b = await server.connect();
  a.send({ type: "find" });
  await a.next();
  b.send({ type: "find" });
  await b.next();
  await a.next();
  a.send({ type: "message", id: "1", text: "very-private-text" });
  await a.next();

  expect(server.logLines.length).toBeGreaterThan(0);
  const log = server.logLines.join("");
  expect(log).not.toContain("very-private-text");
  expect(log).not.toContain(token);
});

test("stickers and reactions reach the partner", async () => {
  const [a, b] = await server.connectPair();

  a.send({ type: "sticker", id: "s1", sticker: "wave" });
  expect(await a.next()).toEqual({ type: "sent", id: "s1", seq: 1 });
  expect(await b.next()).toEqual({
    type: "sticker",
    seq: 1,
    sticker: "wave",
    at: expect.any(String),
  });

  b.send({ type: "react", seq: 1, reaction: "haha" });
  expect(await a.next()).toEqual({
    type: "reaction",
    seq: 1,
    reaction: "haha",
  });
  b.send({ type: "react", seq: 1, reaction: null });
  expect(await a.next()).toEqual({ type: "reaction", seq: 1, reaction: null });
});

test("refuses unknown stickers, reactions and messages", async () => {
  const [a] = await server.connectPair();

  a.send({ type: "sticker", id: "s1", sticker: "dragon" });
  expect(await a.next()).toEqual({
    type: "error",
    code: "invalid_message",
    id: "s1",
  });
  for (const react of [
    { seq: 1, reaction: "like" },
    { seq: 0, reaction: "like" },
    { seq: "1", reaction: "like" },
  ]) {
    a.send({ type: "react", ...react });
    expect(await a.next()).toEqual({ type: "error", code: "invalid_message" });
  }
  a.send({ type: "message", id: "m", text: "hi" });
  await a.next();
  a.send({ type: "react", seq: 1, reaction: "smile" });
  expect(await a.next()).toEqual({ type: "error", code: "invalid_message" });
});

test("the partner hears once that the chat is being saved", async () => {
  const a = await server.connect();
  a.send({ type: "saved" });
  expect(await a.next()).toEqual({ type: "error", code: "invalid_state" });

  const b = await server.connect();
  const roomId = await match(a, b);
  a.send({ type: "saved" });
  a.send({ type: "saved" });
  expect(await b.next()).toEqual({ type: "partner_saved", roomId });
  await expectSilence(b);
});

test("typing reaches the partner, is dropped when too often, and needs no room", async () => {
  const a = await server.connect();
  a.send({ type: "typing" });
  await expectSilence(a);

  const b = await server.connect();
  await match(a, b);
  for (let i = 0; i < 25; i++) a.send({ type: "typing" });
  for (let i = 0; i < 20; i++) {
    expect(await b.next()).toEqual({ type: "typing" });
  }
  await expectSilence(b);
  await expectSilence(a);
});

test("a reply names a line of the room, and reads go to the partner", async () => {
  const [a, b] = await server.connectPair();
  a.send({ type: "message", id: "m1", text: "Phim gì?" });
  await a.next();
  await b.next();

  b.send({ type: "read", seq: 1 });
  expect(await a.next()).toEqual({ type: "read", seq: 1 });
  b.send({ type: "message", id: "m2", text: "Interstellar", replyTo: 1 });
  expect(await b.next()).toEqual({ type: "sent", id: "m2", seq: 2 });
  expect(await a.next()).toMatchObject({
    type: "message",
    seq: 2,
    replyTo: 1,
  });

  for (const replyTo of [9, 0, "1"]) {
    b.send({ type: "sticker", id: "s", sticker: "wave", replyTo });
    expect(await b.next()).toEqual({
      type: "error",
      code: "invalid_message",
      id: "s",
    });
  }
  b.send({ type: "read", seq: 9 });
  expect(await b.next()).toEqual({ type: "error", code: "invalid_message" });
});

test("a read outside a room needs no answer", async () => {
  const a = await server.connect();
  a.send({ type: "read", seq: 1 });
  await expectSilence(a);
});
