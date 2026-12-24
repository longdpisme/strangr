import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ANYONE, MemoryMatchmaker, type Seeker } from "../src/matchmaker.ts";
import { sides } from "../src/room.ts";

const events = { matched: vi.fn(), ended: vi.fn() };
const isBlocked = vi.fn((_a: string, _b: string) => false);
let matchmaker: MemoryMatchmaker;

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  matchmaker = new MemoryMatchmaker(events, isBlocked);
});

afterEach(() => {
  matchmaker.close();
  vi.useRealTimers();
});

function find(id: string, seeker: Seeker = ANYONE): void {
  matchmaker.find({ id, ipHash: `ip-${id}` }, seeker);
}

function state(id: string): string {
  return matchmaker.state(id).kind;
}

function partner(id: string): string | undefined {
  const current = matchmaker.state(id);
  if (current.kind !== "chatting") return undefined;
  return sides(current.room, id)?.partner.id;
}

test("pairs two waiting users in one room", () => {
  find("a");
  expect(state("a")).toBe("waiting");
  find("b");

  expect(partner("a")).toBe("b");
  expect(partner("b")).toBe("a");
  expect(matchmaker.state("a")).toEqual(matchmaker.state("b"));
  expect(events.matched).toHaveBeenCalledOnce();
});

test("never pairs a user with themselves or with more than one person", () => {
  find("a");
  find("a");
  expect(state("a")).toBe("waiting");

  find("b");
  find("c");
  find("a");
  expect(partner("a")).toBe("b");
  expect(state("c")).toBe("waiting");
});

test("a user who left the queue is not matched", () => {
  find("a");
  matchmaker.leave("a", "left");
  find("b");

  expect(state("b")).toBe("waiting");
});

test("leaving a room tells only the partner", () => {
  find("a");
  find("b");
  matchmaker.leave("a", "disconnected");

  expect(events.ended).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ id: expect.any(String) }),
    "b",
    "disconnected",
  );
  expect(state("a")).toBe("idle");
  expect(state("b")).toBe("idle");
});

test("keeps two people apart for 30 seconds, then pairs them again", () => {
  find("a");
  find("b");
  matchmaker.leave("a", "left");
  find("a");
  find("b");

  vi.advanceTimersByTime(29_999);
  expect(state("a")).toBe("waiting");
  expect(state("b")).toBe("waiting");

  vi.advanceTimersByTime(1);
  expect(partner("a")).toBe("b");
});

test("the cooldown does not stop either person from meeting others", () => {
  find("a");
  find("b");
  matchmaker.leave("a", "left");
  find("a");
  find("c");
  expect(partner("a")).toBe("c");

  find("b");
  vi.advanceTimersByTime(30_000);
  expect(partner("a")).toBe("c");
  expect(state("b")).toBe("waiting");
});

test("never pairs people who blocked each other, even after the cooldown", () => {
  find("a");
  find("b");
  matchmaker.leave("a", "left");
  isBlocked.mockReturnValue(true);
  find("a");
  find("b");

  vi.advanceTimersByTime(60_000);
  expect(state("a")).toBe("waiting");
  expect(state("b")).toBe("waiting");
  isBlocked.mockReturnValue(false);
});

test("keeps an ended room for 5 minutes, only for the two people in it", () => {
  find("a");
  find("b");
  const current = matchmaker.state("a");
  const roomId = current.kind === "chatting" ? current.room.id : "";
  expect(current).toMatchObject({
    room: { members: [{ id: "b", ipHash: "ip-b" }, { id: "a" }] },
  });
  vi.advanceTimersByTime(60 * 60_000);
  matchmaker.leave("a", "left");

  vi.advanceTimersByTime(5 * 60_000 - 1);
  expect(matchmaker.recentRoom(roomId, "b")?.id).toBe(roomId);
  expect(matchmaker.recentRoom(roomId, "c")).toBeNull();
  vi.advanceTimersByTime(1);
  expect(matchmaker.recentRoom(roomId, "a")).toBeNull();
});
