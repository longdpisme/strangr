import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@libsql/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { runAdmin } from "../src/admin.ts";
import { LibsqlSafetyStore } from "../src/safety-store.ts";
import { SessionTokens } from "../src/session.ts";
import { match, type Person, TestServer } from "./server.ts";

const DAY_MS = 24 * 60 * 60 * 1000;

let server: TestServer;
let store: LibsqlSafetyStore;

beforeEach(async () => {
  server = await TestServer.start();
  store = new LibsqlSafetyStore(server.databaseUrl);
});

afterEach(async () => {
  vi.useRealTimers();
  store.close();
  await server.stop();
});

/** Lets time pass for Date only, so that sockets keep working. */
function travel(ms: number): void {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + ms });
}

async function report(reporter: Person, target: Person): Promise<void> {
  const roomId = await match(target.client, reporter.client);
  const { statusCode } = await server.post("/api/reports", reporter.token, {
    roomId,
    reason: "harassment",
  });
  expect(statusCode).toBe(204);
}

async function expectNoMatch(a: Person, b: Person): Promise<void> {
  for (const { client } of [a, b]) {
    client.send({ type: "find" });
    expect(await client.next()).toEqual({ type: "waiting" });
  }
}

test("blocking ends the chat and keeps the two apart after a restart", async () => {
  const a = await server.person("192.0.2.1");
  const b = await server.person("192.0.2.2");
  const roomId = await match(a.client, b.client);

  const response = await server.post("/api/blocks", a.token, { roomId });
  expect(response.statusCode).toBe(204);
  expect(await b.client.next()).toEqual({
    type: "ended",
    roomId,
    reason: "left",
  });

  await server.restart();
  a.client = await server.connect(a.token);
  b.client = await server.connect(b.token);
  await expectNoMatch(a, b);

  const c = await server.person("192.0.2.3");
  c.client.send({ type: "find" });
  expect(await c.client.next()).toMatchObject({ type: "matched" });
});

test("a report stores the last 50 messages, and nothing else is stored", async () => {
  const a = await server.person("192.0.2.1");
  const b = await server.person("192.0.2.2");
  const roomId = await match(a.client, b.client);
  for (let i = 1; i <= 55; i++) {
    // Pass the message limit without waiting for real.
    travel(1_100);
    const sender = i % 2 ? a : b;
    sender.client.send({ type: "message", id: `${i}`, text: `text ${i}` });
    await a.client.next();
    await b.client.next();
  }
  const db = createClient({ url: server.databaseUrl });
  const dump = async () => {
    const tables = ["reports", "blocks", "bans"];
    const results = await Promise.all(
      tables.map((table) => db.execute(`SELECT * FROM ${table}`)),
    );
    return JSON.stringify(results.map(({ rows }) => rows));
  };
  expect(await dump()).toBe("[[],[],[]]");

  const response = await server.post("/api/reports", b.token, {
    roomId,
    reason: "spam",
    note: "Bán hàng",
  });
  expect(response.statusCode).toBe(204);

  const [saved] = await store.listReports(10);
  expect(saved).toMatchObject({ roomId, reason: "spam", note: "Bán hàng" });
  expect(saved?.lines).toHaveLength(50);
  expect(saved?.lines[0]).toMatchObject({
    seq: 6,
    from: "reporter",
    text: "text 6",
  });
  expect(saved?.lines[49]).toMatchObject({ from: "reported", text: "text 55" });
  expect(await dump()).not.toContain("192.0.2.");
  db.close();
});

test("reports disappear after 30 days", async () => {
  const a = await server.person("192.0.2.1");
  const b = await server.person("192.0.2.2");
  await report(a, b);

  travel(30 * DAY_MS - 60_000);
  await store.purge();
  expect(await store.listReports(10)).toHaveLength(1);
  travel(60_000);
  await store.purge();
  expect(await store.listReports(10)).toHaveLength(0);
});

test("only the people from a room can report it", async () => {
  const a = await server.person("192.0.2.1");
  const b = await server.person("192.0.2.2");
  const roomId = await match(a.client, b.client);
  const outsider = await server.createToken();
  const body = { roomId, reason: "spam" };

  const send = async (token: string, payload: object) => {
    const response = await server.post("/api/reports", token, payload);
    return [response.statusCode, response.json().error?.code];
  };
  expect(await send("forged", body)).toEqual([401, "unauthorized"]);
  expect(await send(outsider, body)).toEqual([404, "room_not_found"]);
  expect(await send(a.token, { roomId })).toEqual([400, "invalid_request"]);
  expect(await send(a.token, { ...body, reason: "x" })).toEqual([
    400,
    "invalid_request",
  ]);
  expect(await send(a.token, { ...body, note: "x".repeat(501) })).toEqual([
    400,
    "invalid_request",
  ]);
});

test("three reports from different addresses ban for 24 hours", async () => {
  const target = await server.person("203.0.113.1");
  for (const ip of ["192.0.2.1", "192.0.2.1", "192.0.2.2"]) {
    const reporter = await server.person(ip);
    await report(reporter, target);
    expect(await target.client.next()).toMatchObject({ type: "ended" });
  }
  expect(await store.activeBans()).toEqual([]);

  await report(await server.person("192.0.2.3"), target);
  expect(await target.client.closed).toBe(4004);
  expect(await (await server.open(target.token)).closed).toBe(4004);

  travel(DAY_MS + 1);
  await server.connect(target.token);
});

test("an administrator can read reports, ban an address and lift the ban", async () => {
  const a = await server.person("192.0.2.1");
  const b = await server.person("203.0.113.1");
  const roomId = await match(a.client, b.client);
  b.client.send({ type: "message", id: "1", text: "bad\u001b[2Jtext" });
  await a.client.next();
  await server.post("/api/reports", a.token, { roomId, reason: "sexual" });

  expect(await runAdmin(["reports"], store)).toContain("#1");
  expect(await runAdmin(["show", "1"], store)).toContain(
    "reported: bad [2Jtext",
  );
  await runAdmin(["ban", "1", "--ip", "--hours", "2"], store);
  await server.restart();

  const refused = await server.app.inject({
    method: "POST",
    url: "/api/sessions",
    headers: { "x-test-ip": "203.0.113.1" },
    payload: { ageConfirmed: true },
  });
  expect(refused.statusCode).toBe(403);
  expect(refused.json().error.code).toBe("banned");
  const token = await server.createToken();
  expect(await (await server.open(token, "203.0.113.1")).closed).toBe(4004);

  for (const line of (await runAdmin(["bans"], store)).split("\n")) {
    const [ban = ""] = line.split(" ");
    expect(await runAdmin(["unban", ban], store)).toBe("Ban lifted.");
  }
  await server.restart();
  await server.connect(token, "203.0.113.1");
  await expect(runAdmin(["show", "99"], store)).rejects.toThrow("No report");
  await expect(runAdmin([], store)).rejects.toThrow("Usage");
});

test("limits messages, searches and blocks for each person", async () => {
  const a = await server.person("192.0.2.1");
  const b = await server.person("192.0.2.2");
  const roomId = await match(a.client, b.client);
  for (let i = 1; i <= 5; i++) {
    a.client.send({ type: "message", id: `${i}`, text: "hi" });
    expect(await a.client.next()).toMatchObject({ type: "sent" });
  }
  a.client.send({ type: "message", id: "6", text: "hi" });
  const limited = { type: "error", code: "rate_limited" };
  expect(await a.client.next()).toEqual({ ...limited, id: "6" });

  a.client.send({ type: "leave" });
  for (let i = 2; i <= 20; i++) {
    a.client.send({ type: "find" });
    expect(await a.client.next()).toEqual({ type: "waiting" });
    a.client.send({ type: "leave" });
  }
  a.client.send({ type: "find" });
  expect(await a.client.next()).toEqual(limited);

  const statuses = [];
  for (let i = 1; i <= 11; i++) {
    const response = await server.post("/api/blocks", a.token, { roomId });
    statuses.push(response.statusCode);
  }
  expect(statuses).toEqual([...Array(10).fill(204), 429]);
});

test("stickers count as messages, reactions have their own limit, reports keep stickers", async () => {
  const a = await server.person("192.0.2.1");
  const b = await server.person("192.0.2.2");
  const roomId = await match(a.client, b.client);
  for (let i = 1; i <= 4; i++) {
    a.client.send({ type: "message", id: `${i}`, text: "hi" });
    expect(await a.client.next()).toMatchObject({ type: "sent" });
  }
  a.client.send({ type: "sticker", id: "5", sticker: "wave" });
  expect(await a.client.next()).toMatchObject({ type: "sent", seq: 5 });
  a.client.send({ type: "sticker", id: "6", sticker: "wave" });
  const limited = { type: "error", code: "rate_limited" };
  expect(await a.client.next()).toEqual({ ...limited, id: "6" });

  for (let i = 1; i <= 20; i++) {
    a.client.send({ type: "react", seq: 1, reaction: "like" });
  }
  a.client.send({ type: "react", seq: 1, reaction: "love" });
  expect(await a.client.next()).toEqual(limited);

  const response = await server.post("/api/reports", b.token, {
    roomId,
    reason: "spam",
  });
  expect(response.statusCode).toBe(204);
  const [saved] = await store.listReports(1);
  expect(saved?.lines.at(-1)).toMatchObject({ text: "[sticker:wave]" });
  expect(JSON.stringify(saved)).not.toContain("like");
});

test("limits sessions and connections for each address", async () => {
  const create = async (ip: string) => {
    const response = await server.app.inject({
      method: "POST",
      url: "/api/sessions",
      headers: { "x-test-ip": ip },
      payload: { ageConfirmed: true },
    });
    return response.statusCode;
  };
  for (let i = 0; i < 20; i++) expect(await create("192.0.2.9")).toBe(201);
  expect(await create("192.0.2.9")).toBe(429);
  expect(await create("192.0.2.8")).toBe(201);

  const sessions = new SessionTokens("s".repeat(32));
  const open = () => server.open(sessions.issue().token, "192.0.2.7");
  const clients = [];
  for (let i = 0; i < 20; i++) clients.push(await open());
  await expect(open()).rejects.toThrow("429");
  clients[0]?.socket.close();
  await clients[0]?.closed;
  await vi.waitFor(open);
});

test("adds the profiles column to a database made before it", async () => {
  const directory = mkdtempSync(join(tmpdir(), "strangr-"));
  const url = `file:${join(directory, "old.sqlite")}`;
  const db = createClient({ url });
  await db.execute(`CREATE TABLE reports (id INTEGER PRIMARY KEY, room_id TEXT NOT NULL,
    reporter_id TEXT NOT NULL, reporter_ip TEXT NOT NULL, reported_id TEXT NOT NULL,
    reported_ip TEXT NOT NULL, reason TEXT NOT NULL, note TEXT NOT NULL, lines TEXT NOT NULL,
    created_at INTEGER NOT NULL, UNIQUE (room_id, reporter_id))`);
  await db.execute(
    `INSERT INTO reports VALUES (1, 'r', 'a', 'ia', 'b', 'ib', 'spam', '', '[]', 0)`,
  );
  const store = new LibsqlSafetyStore(url);
  await store.init();
  expect((await store.getReport(1))?.profiles).toEqual({});
  store.close();
  db.close();
  rmSync(directory, { recursive: true });
});
