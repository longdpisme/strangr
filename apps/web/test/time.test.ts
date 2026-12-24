import { expect, test } from "vitest";
import { fullTime, groupEnds, relativeTime } from "../src/time.ts";

const at = new Date(2026, 11, 24, 13, 49, 5).getTime();
const minute = 60_000;

test("recent times are relative, older ones show the clock and the day", () => {
  expect(relativeTime(at, at + 59_000)).toBe("Vừa xong");
  expect(relativeTime(at, at + minute)).toBe("1 phút");
  expect(relativeTime(at, at + 59 * minute)).toBe("59 phút");
  expect(relativeTime(at, at + 60 * minute)).toBe("13:49");
  expect(relativeTime(at, new Date(2026, 11, 25, 9, 0).getTime())).toBe(
    "Hôm qua 13:49",
  );
  expect(relativeTime(at, new Date(2026, 11, 27).getTime())).toBe(
    "24/12 13:49",
  );
});

test("the full time has seconds and the year", () => {
  expect(fullTime(at)).toBe("13:49:05, 24/12/2026");
});

test("a group ends when the other person writes or 5 minutes pass", () => {
  const lines = [
    { from: "me", at },
    { from: "me", at: at + minute },
    { from: "stranger", at: at + 2 * minute },
    { from: "stranger", at: at + 7 * minute },
  ];
  expect(groupEnds(lines)).toEqual([false, true, true, true]);
});
