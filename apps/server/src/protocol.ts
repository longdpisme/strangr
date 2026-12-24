/** Shared with every client. The contract is described in docs/spec-chat.md. */

export const MAX_TEXT_LENGTH = 1000;
const MAX_ID_LENGTH = 64;

export type ClientMessage =
  | { type: "hello"; token: string }
  | { type: "find" }
  | { type: "message"; id: string; text: string }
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
  | { type: "matched"; roomId: string }
  | { type: "sent"; id: string }
  | { type: "message"; text: string; at: string }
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
  if (typeof value !== "object" || value === null) return { ok: false };

  const { type, token, id, text } = value as Record<string, unknown>;
  switch (type) {
    case "find":
    case "skip":
    case "leave":
      return { ok: true, message: { type } };
    case "hello":
      return typeof token === "string"
        ? { ok: true, message: { type, token } }
        : { ok: false };
    case "message":
      if (typeof id !== "string" || !id || id.length > MAX_ID_LENGTH) {
        return { ok: false };
      }
      return isValidText(text)
        ? { ok: true, message: { type, id, text } }
        : { ok: false, id };
    default:
      return { ok: false };
  }
}

function isValidText(text: unknown): text is string {
  return (
    typeof text === "string" &&
    text.trim() !== "" &&
    // Count code points so that an emoji is one character.
    [...text].length <= MAX_TEXT_LENGTH
  );
}
