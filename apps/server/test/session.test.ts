import { afterEach, expect, test, vi } from "vitest";
import { SessionTokens } from "../src/session.ts";

const sessions = new SessionTokens("a".repeat(32));

afterEach(() => {
  vi.useRealTimers();
});

test("a token identifies the same anonymous user every time", () => {
  const { token } = sessions.issue();

  expect(sessions.verify(token)).toEqual(expect.any(String));
  expect(sessions.verify(token)).toBe(sessions.verify(token));
  expect(sessions.verify(sessions.issue().token)).not.toBe(
    sessions.verify(token),
  );
});

test("rejects forged and malformed tokens", () => {
  const { token } = sessions.issue();
  const [id, expiry, signature] = token.split(".");

  expect(new SessionTokens("b".repeat(32)).verify(token)).toBeNull();
  expect(sessions.verify(`other.${expiry}.${signature}`)).toBeNull();
  expect(
    sessions.verify(`${id}.${Number(expiry) + 1}.${signature}`),
  ).toBeNull();
  for (const bad of ["", "a.b.c", `${token}.x`, `${id}.${expiry}.`]) {
    expect(sessions.verify(bad)).toBeNull();
  }
});

test("rejects a token after 30 days", () => {
  vi.useFakeTimers();
  const { token } = sessions.issue();

  vi.advanceTimersByTime(30 * 24 * 60 * 60 * 1000 - 1);
  expect(sessions.verify(token)).not.toBeNull();
  vi.advanceTimersByTime(1);
  expect(sessions.verify(token)).toBeNull();
});
