/**
 * Checks what clients send. Nothing from a socket is trusted until it passes
 * through here; protocol.ts only describes the messages.
 */
import {
  AVATARS,
  type ClientMessage,
  GENDERS,
  isAge,
  LANGUAGES,
  MAX_AGE,
  MAX_LANGUAGES,
  MAX_NICKNAME_LENGTH,
  MAX_SLOGAN_LENGTH,
  MAX_TEXT_LENGTH,
  MAX_TOPICS,
  MEET,
  MIN_AGE,
  type Prefs,
  type Profile,
  REACTIONS,
  STICKERS,
  TOPICS,
} from "./protocol.ts";

const MAX_ID_LENGTH = 64;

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
  const { nickname, slogan, avatar, age, gender, languages, topics } = value;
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
    ...(isOneOf(GENDERS, gender) && { gender }),
    languages: known(languages, LANGUAGES),
    topics: known(topics ?? [], TOPICS),
  };
}

function parsePrefs(value: unknown): Prefs | null {
  if (value === undefined) {
    return {
      ageMin: MIN_AGE,
      ageMax: MAX_AGE,
      anyLanguage: false,
      meet: "any",
    };
  }
  if (!isRecord(value)) return null;
  const {
    ageMin = MIN_AGE,
    ageMax = MAX_AGE,
    anyLanguage = false,
    meet = "any",
  } = value;
  if (!isAge(ageMin) || !isAge(ageMax) || ageMin > ageMax) return null;
  if (typeof anyLanguage !== "boolean") return null;
  // Unlike other codes, an unknown choice is refused: meeting anyone instead
  // would break what the user asked for (docs/decision-0006).
  if (!isOneOf(MEET, meet)) return null;
  return { ageMin, ageMax, anyLanguage, meet };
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
