/** Shared with every client. The contract is described in docs/spec-chat.md. */

export const MAX_TEXT_LENGTH = 1000;

export const AVATARS = [
  "cat",
  "dog",
  "fox",
  "panda",
  "koala",
  "tiger",
  "lion",
  "frog",
  "monkey",
  "rabbit",
  "bear",
  "pig",
  "cow",
  "mouse",
  "hamster",
  "owl",
  "penguin",
  "chick",
  "duck",
  "unicorn",
  "octopus",
  "turtle",
  "whale",
  "bee",
] as const;
export const LANGUAGES = ["vi", "en"] as const;
export const TOPICS = [
  "music",
  "movies",
  "games",
  "sports",
  "travel",
  "books",
  "tech",
  "study",
  "work",
  "love",
  "food",
  "pets",
  "art",
  "anime",
  "talk",
] as const;

export const STICKERS = [
  "wave",
  "laugh",
  "rofl",
  "smile",
  "wink",
  "love",
  "kiss",
  "cool",
  "think",
  "shock",
  "cry",
  "sob",
  "angry",
  "sleepy",
  "shy",
  "party",
  "heart",
  "broken",
  "fire",
  "star",
  "clap",
  "pray",
  "muscle",
  "ok",
  "thumbs",
  "hug",
  "coffee",
  "beer",
  "cake",
  "flower",
  "ghost",
  "poop",
] as const;
export const REACTIONS = [
  "like",
  "love",
  "haha",
  "wow",
  "sad",
  "angry",
] as const;

export type Sticker = (typeof STICKERS)[number];
export type Reaction = (typeof REACTIONS)[number];

export type Avatar = (typeof AVATARS)[number];
export type Language = (typeof LANGUAGES)[number];
export type Topic = (typeof TOPICS)[number];

export const MAX_NICKNAME_LENGTH = 20;
export const MAX_SLOGAN_LENGTH = 60;
export const MIN_AGE = 18;
export const MAX_AGE = 99;

export const GENDERS = ["male", "female"] as const;
/** Who someone wants to meet; `any` also meets people who did not say. */
export const MEET = ["male", "female", "any"] as const;
export type Gender = (typeof GENDERS)[number];
export type Meet = (typeof MEET)[number];

export const MAX_LANGUAGES = 3;
export const MAX_TOPICS = 5;

/** The server and the profile form check ages with the same rule. */
export function isAge(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= MIN_AGE &&
    value <= MAX_AGE
  );
}

/** What a person tells about themselves. Kept on their device. */
export interface Profile {
  nickname: string;
  slogan: string;
  avatar: Avatar;
  age?: number;
  gender?: Gender;
  languages: Language[];
  topics: Topic[];
}

/** Who a person wants to meet. */
export interface Prefs {
  ageMin: number;
  ageMax: number;
  anyLanguage: boolean;
  meet: Meet;
}

/** What the other person sees after a match. */
export interface Partner {
  nickname: string;
  slogan: string;
  avatar: Avatar;
  commonTopics: Topic[];
}

export type ClientMessage =
  | { type: "hello"; token: string }
  | { type: "find"; profile?: Profile; prefs?: Prefs }
  | { type: "message"; id: string; text: string; replyTo?: number }
  | { type: "sticker"; id: string; sticker: Sticker; replyTo?: number }
  | { type: "read"; seq: number }
  | { type: "react"; seq: number; reaction: Reaction | null }
  | { type: "saved" }
  | { type: "typing" }
  | { type: "skip" }
  | { type: "leave" };

export type EndReason = "left" | "disconnected";

export type ErrorCode = "invalid_message" | "invalid_state" | "rate_limited";

export const REPORT_REASONS = [
  "minor",
  "sexual",
  "harassment",
  "spam",
  "other",
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number];

export const MAX_NOTE_LENGTH = 500;

export type ServerMessage =
  | { type: "ready" }
  | { type: "waiting" }
  | { type: "matched"; roomId: string; partner?: Partner }
  | { type: "sent"; id: string; seq: number }
  | { type: "message"; seq: number; text: string; at: string; replyTo?: number }
  | {
      type: "sticker";
      seq: number;
      sticker: Sticker;
      at: string;
      replyTo?: number;
    }
  | { type: "read"; seq: number }
  | { type: "reaction"; seq: number; reaction: Reaction | null }
  | { type: "partner_saved"; roomId: string }
  | { type: "typing" }
  | { type: "ended"; roomId: string; reason: EndReason }
  | { type: "error"; code: ErrorCode; id?: string };

export const CloseCode = {
  internalError: 1011,
  serviceRestart: 1012,
  replaced: 4001,
  unauthorized: 4003,
  banned: 4004,
} as const;
