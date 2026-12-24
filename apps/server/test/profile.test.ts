import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { runAdmin } from "../src/admin.ts";
import type { Profile } from "../src/protocol.ts";
import { LibsqlSafetyStore } from "../src/safety-store.ts";
import { prefs, profile } from "./fixtures.ts";
import { TestServer } from "./server.ts";

describe("profiles on a real server", () => {
  let server: TestServer;

  beforeEach(async () => {
    server = await TestServer.start();
  });

  afterEach(() => server.stop());

  test("each person sees the other's profile, without age or languages", async () => {
    const a = await server.person("192.0.2.1");
    const b = await server.person("192.0.2.2");
    a.client.send({ type: "find", profile, prefs });
    expect(await a.client.next()).toEqual({ type: "waiting" });
    const fox: Profile = {
      ...profile,
      nickname: "Cáo",
      avatar: "fox",
      topics: ["movies", "games"],
    };
    b.client.send({ type: "find", profile: fox });

    const seenByA = await a.client.next();
    const seenByB = await b.client.next();
    expect(seenByA).toEqual({
      type: "matched",
      roomId: expect.any(String),
      partner: {
        nickname: "Cáo",
        slogan: profile.slogan,
        avatar: "fox",
        commonTopics: ["movies"],
      },
    });
    expect(seenByB).toMatchObject({
      partner: { nickname: "Mèo", avatar: "cat", commonTopics: ["movies"] },
    });
    expect(JSON.stringify([seenByA, seenByB])).not.toMatch(/age|languages/);

    const roomId = seenByA.type === "matched" ? seenByA.roomId : "";
    const response = await server.post("/api/reports", b.token, {
      roomId,
      reason: "spam",
    });
    expect(response.statusCode).toBe(204);

    const store = new LibsqlSafetyStore(server.databaseUrl);
    const [saved] = await store.listReports(1);
    expect(saved?.profiles).toEqual({
      reporter: { nickname: "Cáo", slogan: profile.slogan, avatar: "fox" },
      reported: { nickname: "Mèo", slogan: profile.slogan, avatar: "cat" },
    });
    expect(await runAdmin(["show", String(saved?.id)], store)).toContain(
      "reported: Mèo (cat)",
    );
    store.close();
  });

  test("skip looks again with the same profile", async () => {
    const a = await server.person("192.0.2.1");
    const b = await server.person("192.0.2.2");
    const c = await server.person("192.0.2.3");
    a.client.send({ type: "find", profile });
    await a.client.next();
    b.client.send({ type: "find", profile });
    expect(await b.client.next()).toMatchObject({ type: "matched" });
    await a.client.next();

    b.client.send({ type: "skip" });
    expect(await b.client.next()).toEqual({ type: "waiting" });
    // Had b lost its profile, it would fit someone without one at once.
    c.client.send({ type: "find" });
    expect(await c.client.next()).toEqual({ type: "waiting" });
  });

  test("a refused profile does not queue", async () => {
    const a = await server.person("192.0.2.1");
    a.client.send({ type: "find", profile: { ...profile, age: 12 } });
    expect(await a.client.next()).toEqual({
      type: "error",
      code: "invalid_message",
    });
    a.client.send({ type: "find" });
    expect(await a.client.next()).toEqual({ type: "waiting" });
  });
});
