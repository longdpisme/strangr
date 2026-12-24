import {
  AVATARS,
  type Avatar,
  MAX_AGE,
  MIN_AGE,
  type Prefs,
  type Profile,
} from "@strangr/server/protocol";
import { text } from "./vi.ts";

const PROFILE_KEY = "strangr.profile";
const PREFS_KEY = "strangr.prefs";

export const AVATAR_EMOJI: Record<Avatar, string> = {
  cat: "🐱",
  dog: "🐶",
  fox: "🦊",
  panda: "🐼",
  koala: "🐨",
  tiger: "🐯",
  lion: "🦁",
  frog: "🐸",
  monkey: "🐵",
  rabbit: "🐰",
  bear: "🐻",
  pig: "🐷",
  cow: "🐮",
  mouse: "🐭",
  hamster: "🐹",
  owl: "🦉",
  penguin: "🐧",
  chick: "🐥",
  duck: "🦆",
  unicorn: "🦄",
  octopus: "🐙",
  turtle: "🐢",
  whale: "🐳",
  bee: "🐝",
};

export interface Search {
  profile: Profile;
  prefs: Prefs;
}

export function defaultSearch(): Search {
  return {
    profile: {
      nickname: text.chat.stranger,
      slogan: "",
      avatar: AVATARS[Math.floor(Math.random() * AVATARS.length)] as Avatar,
      languages: ["vi"],
      topics: [],
    },
    prefs: { ageMin: MIN_AGE, ageMax: MAX_AGE, anyLanguage: false },
  };
}

/** The saved profile, or null before the user made one. */
export function loadSearch(): Search | null {
  try {
    const profile = JSON.parse(localStorage.getItem(PROFILE_KEY) ?? "null");
    const prefs = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "null");
    return profile && prefs ? { profile, prefs } : null;
  } catch {
    return null;
  }
}

export function saveSearch({ profile, prefs }: Search): void {
  localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
}
