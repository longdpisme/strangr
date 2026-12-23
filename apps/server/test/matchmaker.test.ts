import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { MemoryMatchmaker } from "../src/matchmaker.ts";

const events = { matched: vi.fn(), ended: vi.fn() };
let matchmaker: MemoryMatchmaker;

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  matchmaker = new MemoryMatchmaker(events);
});

afterEach(() => {
  matchmaker.close();
  vi.useRealTimers();
});

test("pairs two waiting users and tells both the same room", () => {
  matchmaker.find("a");
  expect(matchmaker.state("a")).toBe("waiting");
  matchmaker.find("b");

  expect(matchmaker.partner("a")).toBe("b");
  expect(matchmaker.partner("b")).toBe("a");
  const [first, second] = events.matched.mock.calls;
  expect(first?.[1]).toBe(second?.[1]);
});

test("never pairs a user with themselves or with more than one person", () => {
  matchmaker.find("a");
  matchmaker.find("a");
  expect(matchmaker.state("a")).toBe("waiting");

  matchmaker.find("b");
  matchmaker.find("c");
  matchmaker.find("a");
  expect(matchmaker.partner("a")).toBe("b");
  expect(matchmaker.state("c")).toBe("waiting");
});

test("a user who left the queue is not matched", () => {
  matchmaker.find("a");
  matchmaker.leave("a", "left");
  matchmaker.find("b");

  expect(matchmaker.state("b")).toBe("waiting");
});

test("leaving a room tells only the partner", () => {
  matchmaker.find("a");
  matchmaker.find("b");
  matchmaker.leave("a", "disconnected");

  expect(events.ended).toHaveBeenCalledExactlyOnceWith(
    "b",
    expect.any(String),
    "disconnected",
  );
  expect(matchmaker.state("a")).toBe("idle");
  expect(matchmaker.state("b")).toBe("idle");
});

test("keeps two people apart for 30 seconds, then pairs them again", () => {
  matchmaker.find("a");
  matchmaker.find("b");
  matchmaker.leave("a", "left");
  matchmaker.find("a");
  matchmaker.find("b");

  vi.advanceTimersByTime(29_999);
  expect(matchmaker.state("a")).toBe("waiting");
  expect(matchmaker.state("b")).toBe("waiting");

  vi.advanceTimersByTime(1);
  expect(matchmaker.partner("a")).toBe("b");
});

test("the cooldown does not stop either person from meeting others", () => {
  matchmaker.find("a");
  matchmaker.find("b");
  matchmaker.leave("a", "left");
  matchmaker.find("a");
  matchmaker.find("c");
  expect(matchmaker.partner("a")).toBe("c");

  matchmaker.find("b");
  vi.advanceTimersByTime(30_000);
  expect(matchmaker.partner("a")).toBe("c");
  expect(matchmaker.state("b")).toBe("waiting");
});
