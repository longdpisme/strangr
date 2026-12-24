import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@libsql/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { runAdmin } from "../src/admin.ts";
import { ANYONE, MemoryMatchmaker, type Seeker } from "../src/matchmaker.ts";
import { type Profile, parseClientMessage } from "../src/protocol.ts";
import { sides } from "../src/room.ts";
import { LibsqlSafetyStore } from "../src/safety-store.ts";
import { TestServer } from "./server.ts";

const profile: Profile = {
  nickname: "Mèo",
  slogan: "Thích nghe nhạc đêm",
  avatar: "cat",
  age: 24,
  languages: ["vi"],
  topics: ["music", "movies"],
};
const prefs = { ageMin: 20, ageMax: 30, anyLanguage: false };

function parse(message: object) {
  return parseClientMessage(JSON.stringify(message));
}

describe("find with a profile", () => {
  test("accepts a valid profile and cleans its text", () => {
    const result = parse({
      type: "find",
      profile: { ...profile, nickname: "  Mèo\u0007 " },
      prefs,
    });
    expect(result).toEqual({
      ok: true,
      message: { type: "find", profile, prefs },
    });
  });

  test("fills defaults and ignores codes it does not know", () => {
    const result = parse({
      type: "find",
      profile: {
        nickname: "Cáo",
        avatar: "dragon",
        languages: ["vi", "ja"],
        topics: ["music", "chess", "music"],
      },
    });
    expect(result).toEqual({
      ok: true,
      message: {
        type: "find",
        profile: {
          nickname: "Cáo",
          slogan: "",
          avatar: "cat",
          languages: ["vi"],
          topics: ["music"],
        },
        prefs: { ageMin: 18, ageMax: 99, anyLanguage: false },
      },
    });
  });

  test.each([
    ["an empty nickname", { profile: { ...profile, nickname: " " } }],
    ["a long nickname", { profile: { ...profile, nickname: "a".repeat(21) } }],
    ["a long slogan", { profile: { ...profile, slogan: "a".repeat(61) } }],
    ["an age under 18", { profile: { ...profile, age: 17 } }],
    ["an age that is not whole", { profile: { ...profile, age: 20.5 } }],
    ["no language", { profile: { ...profile, languages: [] } }],
    [
      "four languages",
      { profile: { ...profile, languages: ["vi", "en", "vi", "en"] } },
    ],
    ["six topics", { profile: { ...profile, topics: Array(6).fill("music") } }],
    ["a reversed age range", { profile, prefs: { ageMin: 30, ageMax: 20 } }],
    ["an age range under 18", { profile, prefs: { ageMin: 16, ageMax: 20 } }],
    [
      "anyLanguage that is not true or false",
      { profile, prefs: { anyLanguage: "yes" } },
    ],
  ])("refuses %s", (_name, fields) => {
    expect(parse({ type: "find", ...fields }).ok).toBe(false);
  });

  test("a nickname of 20 emoji fits", () => {
    const result = parse({
      type: "find",
      profile: { ...profile, nickname: "🐱".repeat(20) },
    });
    expect(result.ok).toBe(true);
  });
});

describe("matching by preference", () => {
  const events = { matched: vi.fn(), ended: vi.fn() };
  let matchmaker: MemoryMatchmaker;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    matchmaker = new MemoryMatchmaker(events, () => false);
  });

  afterEach(() => {
    matchmaker.close();
    vi.useRealTimers();
  });

  function find(id: string, seeker: Seeker = ANYONE): void {
    matchmaker.find({ id, ipHash: `ip-${id}` }, seeker);
  }

  function state(id: string): string {
    return matchmaker.state(id).kind;
  }

  function partner(id: string): string | undefined {
    const current = matchmaker.state(id);
    if (current.kind !== "chatting") return undefined;
    return sides(current.room, id)?.partner.id;
  }

  function seeker(changes: Partial<Profile> = {}, prefChanges = {}): Seeker {
    return {
      kind: "profile",
      profile: { ...profile, ...changes },
      prefs: { ...prefs, ...prefChanges },
    };
  }

  /** Seconds until a and b are matched, or null within a minute. */
  function secondsToMatch(a: Seeker, b: Seeker): number | null {
    matchmaker.close();
    matchmaker = new MemoryMatchmaker(events, () => false);
    find("a", a);
    find("b", b);
    for (let second = 0; second <= 60; second++) {
      if (partner("a") === "b") return second;
      vi.advanceTimersByTime(1_000);
    }
    return null;
  }

  test("people who fit in every way meet at once", () => {
    expect(secondsToMatch(seeker(), seeker({ topics: ["movies"] }))).toBe(0);
  });

  test("without a common topic they meet after 10 seconds", () => {
    expect(secondsToMatch(seeker(), seeker({ topics: ["games"] }))).toBe(10);
  });

  test("someone with no topics does not wait for one", () => {
    expect(secondsToMatch(seeker({ topics: [] }), seeker({ topics: [] }))).toBe(
      0,
    );
  });

  test("outside the age range they meet after 20 seconds", () => {
    expect(secondsToMatch(seeker(), seeker({ age: 40 }))).toBe(20);
    expect(secondsToMatch(seeker(), seeker({ age: undefined }))).toBe(20);
  });

  test("an unknown age fits someone who wants any age", () => {
    const anyAge = { ageMin: 18, ageMax: 99 };
    expect(
      secondsToMatch(seeker({}, anyAge), seeker({ age: undefined }, anyAge)),
    ).toBe(0);
  });

  test("different languages never meet unless both allow it", () => {
    const english = { languages: ["en" as const] };
    expect(
      secondsToMatch(seeker(), seeker(english, { anyLanguage: true })),
    ).toBe(null);
    const any = { anyLanguage: true };
    expect(secondsToMatch(seeker({}, any), seeker(english, any))).toBe(30);
  });

  test("one shared language is enough", () => {
    const both = seeker({ languages: ["en", "vi"] });
    expect(secondsToMatch(seeker(), both)).toBe(0);
  });

  test("prefers the person with the most topics in common", () => {
    find("one", seeker({ topics: ["music"] }));
    find(
      "two",
      seeker({ topics: ["music", "movies"] }, { ageMin: 50, ageMax: 60 }),
    );
    // "one" and "two" did not fit each other: "two" wants someone older.
    expect(state("one")).toBe("waiting");
    find("me", seeker());
    expect(partner("me")).toBe("one");

    matchmaker.leave("me", "left");
    vi.advanceTimersByTime(30_000);
    find("three", seeker({ topics: ["music"] }));
    find("four", seeker({ topics: ["music", "movies"] }));
    find("you", seeker());
    expect(partner("you")).toBe("four");
  });

  test("an old client without a profile meets others from level 3", () => {
    expect(secondsToMatch(ANYONE, seeker())).toBe(20);
    expect(secondsToMatch(ANYONE, ANYONE)).toBe(0);
  });
});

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
