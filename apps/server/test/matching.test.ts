import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ANYONE, MemoryMatchmaker, type Seeker } from "../src/matchmaker.ts";
import type { Profile } from "../src/protocol.ts";
import { sides } from "../src/room.ts";
import { prefs, profile } from "./fixtures.ts";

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
