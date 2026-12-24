import type { Prefs, Profile } from "../src/protocol.ts";

export const profile: Profile = {
  nickname: "Mèo",
  slogan: "Thích nghe nhạc đêm",
  avatar: "cat",
  age: 24,
  languages: ["vi"],
  topics: ["music", "movies"],
};

export const prefs: Prefs = { ageMin: 20, ageMax: 30, anyLanguage: false };
