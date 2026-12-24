/** Times as chat apps show them (docs/spec-message-details.md). */
import { text } from "./vi.ts";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
/** Lines of one person closer than this share one time. */
const GROUP_GAP_MS = 5 * MINUTE_MS;

/** "Vừa xong", "5 phút", "13:49", "Hôm qua 13:49" or "24/12 13:49". */
export function relativeTime(at: number, now: number): string {
  const ago = now - at;
  if (ago < MINUTE_MS) return text.time.justNow;
  if (ago < HOUR_MS) return text.time.minutes(Math.floor(ago / MINUTE_MS));
  const clock = clockTime(at);
  const days = dayNumber(now) - dayNumber(at);
  if (days === 0) return clock;
  if (days === 1) return text.time.yesterday(clock);
  const date = new Date(at);
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)} ${clock}`;
}

/** "13:49:05, 24/12/2026", for a tooltip and screen readers. */
export function fullTime(at: number): string {
  const date = new Date(at);
  const seconds = pad(date.getSeconds());
  const day = `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
  return `${clockTime(at)}:${seconds}, ${day}`;
}

/** For each line, whether it ends a group and so shows the time. */
export function groupEnds(
  lines: readonly { from: string; at: number }[],
): boolean[] {
  return lines.map((line, index) => {
    const next = lines[index + 1];
    return (
      !next || next.from !== line.from || next.at - line.at >= GROUP_GAP_MS
    );
  });
}

function clockTime(at: number): string {
  const date = new Date(at);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Days since the epoch in local time, so that midnight starts a new one. */
function dayNumber(at: number): number {
  const date = new Date(at);
  return Math.floor(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) /
      (24 * HOUR_MS),
  );
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}
