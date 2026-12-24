import { describe, expect, test } from "vitest";
import { parseClientMessage } from "../src/parse.ts";
import { prefs, profile } from "./fixtures.ts";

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
        gender: "robot",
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
        prefs: { ageMin: 18, ageMax: 99, anyLanguage: false, meet: "any" },
      },
    });
  });

  test("keeps a known gender and the choice of who to meet", () => {
    const result = parse({
      type: "find",
      profile: { ...profile, gender: "female" },
      prefs: { ...prefs, meet: "male" },
    });
    expect(result).toMatchObject({
      ok: true,
      message: { profile: { gender: "female" }, prefs: { meet: "male" } },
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
    ["an unknown choice of who to meet", { profile, prefs: { meet: "robot" } }],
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
