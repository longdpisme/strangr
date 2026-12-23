import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { normalizeIp } from "../src/client-ip.ts";
import { RateLimiter } from "../src/rate-limiter.ts";
import { RoomLog } from "../src/room-log.ts";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

test("an IPv6 /64 counts as one address", () => {
  expect(normalizeIp("192.0.2.1")).toBe("192.0.2.1");
  expect(normalizeIp("::ffff:192.0.2.1")).toBe("192.0.2.1");
  expect(normalizeIp("2001:DB8:0:1::5")).toBe("2001:db8:0:1");
  expect(normalizeIp("2001:db8:0:1:aaaa:bbbb:cccc:dddd")).toBe("2001:db8:0:1");
  expect(normalizeIp("2001:db8::1")).toBe("2001:db8:0:0");
  expect(normalizeIp("::1")).toBe("0:0:0:0");
});

test("the rate limit slides and is separate for each key", () => {
  const limiter = new RateLimiter(2, 1_000);
  expect(limiter.take("a")).toBe(true);
  vi.advanceTimersByTime(600);
  expect(limiter.take("a")).toBe(true);
  expect(limiter.take("a")).toBe(false);
  expect(limiter.take("b")).toBe(true);

  vi.advanceTimersByTime(400);
  expect(limiter.take("a")).toBe(true);
  expect(limiter.take("a")).toBe(false);
});

test("forgets a room 5 minutes after it ends", () => {
  const rooms = new RoomLog();
  rooms.open("r", [
    { id: "a", ipHash: "1" },
    { id: "b", ipHash: "2" },
  ]);
  vi.advanceTimersByTime(60 * 60_000);
  rooms.end("r");
  vi.advanceTimersByTime(5 * 60_000 - 1);
  expect(rooms.find("r", "a")).not.toBeNull();
  vi.advanceTimersByTime(1);
  expect(rooms.find("r", "a")).toBeNull();
});
