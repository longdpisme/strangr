/** Shared with every client. The contract is described in docs/spec-chat.md. */

export const MAX_TEXT_LENGTH = 1000;
const MAX_ID_LENGTH = 64;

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
export const MAX_LANGUAGES = 3;
export const MAX_TOPICS = 5;

/** What a person tells about themselves. Kept on their device. */
export interface Profile {
  nickname: string;
  slogan: string;
  avatar: Avatar;
  age?: number;
  languages: Language[];
  topics: Topic[];
}

/** Who a person wants to meet. */
export interface Prefs {
  ageMin: number;
  ageMax: number;
  anyLanguage: boolean;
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

export type ParseResult =
  { ok: true; message: ClientMessage } | { ok: false; id?: string };

export function parseClientMessage(raw: string): ParseResult {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return { ok: false };
  }
  if (!isRecord(value)) return { ok: false };

  const {
    type,
    token,
    id,
    text,
    profile,
    prefs,
    sticker,
    seq,
    reaction,
    replyTo,
  } = value;
  switch (type) {
    case "find": {
      if (profile === undefined) return { ok: true, message: { type } };
      const parsedProfile = parseProfile(profile);
      const parsedPrefs = parsePrefs(prefs);
      if (!parsedProfile || !parsedPrefs) return { ok: false };
      return {
        ok: true,
        message: { type, profile: parsedProfile, prefs: parsedPrefs },
      };
    }
    case "skip":
    case "leave":
    case "saved":
    case "typing":
      return { ok: true, message: { type } };
    case "hello":
      return typeof token === "string"
        ? { ok: true, message: { type, token } }
        : { ok: false };
    case "sticker":
      if (!isValidId(id)) return { ok: false };
      if (replyTo !== undefined && !isSeq(replyTo)) return { ok: false, id };
      return isOneOf(STICKERS, sticker)
        ? {
            ok: true,
            message: { type, id, sticker, ...(replyTo && { replyTo }) },
          }
        : { ok: false, id };
    case "read":
      return isSeq(seq) ? { ok: true, message: { type, seq } } : { ok: false };
    case "react":
      if (!isSeq(seq)) return { ok: false };
      if (reaction !== null && !isOneOf(REACTIONS, reaction)) {
        return { ok: false };
      }
      return { ok: true, message: { type, seq, reaction } };
    case "message":
      if (!isValidId(id)) return { ok: false };
      if (replyTo !== undefined && !isSeq(replyTo)) return { ok: false, id };
      return isValidText(text)
        ? { ok: true, message: { type, id, text, ...(replyTo && { replyTo }) } }
        : { ok: false, id };
    default:
      return { ok: false };
  }
}

function isValidId(id: unknown): id is string {
  return typeof id === "string" && id !== "" && id.length <= MAX_ID_LENGTH;
}

function isValidText(text: unknown): text is string {
  return (
    typeof text === "string" &&
    text.trim() !== "" &&
    // Count code points so that an emoji is one character.
    [...text].length <= MAX_TEXT_LENGTH
  );
}

function parseProfile(value: unknown): Profile | null {
  if (!isRecord(value)) return null;
  const { nickname, slogan, avatar, age, languages, topics } = value;
  const name = cleanText(nickname);
  const motto = slogan === undefined ? "" : cleanText(slogan);
  if (name === null || name === "" || length(name) > MAX_NICKNAME_LENGTH) {
    return null;
  }
  if (motto === null || length(motto) > MAX_SLOGAN_LENGTH) return null;
  if (age !== undefined && age !== null && !isAge(age)) return null;
  if (
    !isStringList(languages, 1, MAX_LANGUAGES) ||
    (topics !== undefined && !isStringList(topics, 0, MAX_TOPICS))
  ) {
    return null;
  }
  return {
    nickname: name,
    slogan: motto,
    // Codes that a newer client knows are ignored, not refused.
    avatar: isOneOf(AVATARS, avatar) ? avatar : "cat",
    ...(isAge(age) && { age }),
    languages: known(languages, LANGUAGES),
    topics: known(topics ?? [], TOPICS),
  };
}

function parsePrefs(value: unknown): Prefs | null {
  if (value === undefined) {
    return { ageMin: MIN_AGE, ageMax: MAX_AGE, anyLanguage: false };
  }
  if (!isRecord(value)) return null;
  const { ageMin = MIN_AGE, ageMax = MAX_AGE, anyLanguage = false } = value;
  if (!isAge(ageMin) || !isAge(ageMax) || ageMin > ageMax) return null;
  if (typeof anyLanguage !== "boolean") return null;
  return { ageMin, ageMax, anyLanguage };
}

/** Trims and drops control characters; null when it is not a string. */
function cleanText(value: unknown): string | null {
  return typeof value === "string"
    ? value.replace(/\p{Cc}/gu, "").trim()
    : null;
}

function length(text: string): number {
  return [...text].length;
}

/** A whole number of years that the profile accepts. */
export function isAge(value: unknown): value is number {
  return isInteger(value) && value >= MIN_AGE && value <= MAX_AGE;
}

/** A line's number in its room, which starts at 1. */
function isSeq(value: unknown): value is number {
  return isInteger(value) && value >= 1;
}

function isInteger(value: unknown): value is number {
  return Number.isInteger(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Narrows to a code from a fixed list, such as STICKERS. */
function isOneOf<T extends string>(
  list: readonly T[],
  value: unknown,
): value is T {
  return list.some((item) => item === value);
}

function isStringList(
  value: unknown,
  min: number,
  max: number,
): value is string[] {
  return (
    Array.isArray(value) &&
    value.length >= min &&
    value.length <= max &&
    value.every((item) => typeof item === "string")
  );
}

function known<T extends string>(values: string[], list: readonly T[]): T[] {
  return [...new Set(values)].filter((item) => isOneOf(list, item));
}
