import { expect, test } from "vitest";
import { ANYONE, type UserState } from "../src/matchmaker.ts";
import { addLine, openRoom } from "../src/room.ts";
import { route } from "../src/route.ts";

const idle: UserState = { kind: "idle" };
const waiting: UserState = { kind: "waiting" };

function chatting(): UserState & { kind: "chatting" } {
  const room = openRoom("r", [
    { id: "a", ipHash: "1" },
    { id: "b", ipHash: "2" },
  ]);
  return { kind: "chatting", room };
}

test("searching is only for idle users; skipping is for anyone not waiting", () => {
  expect(route("a", idle, { type: "find" })).toEqual({
    kind: "find",
    seeker: ANYONE,
  });
  expect(route("a", waiting, { type: "find" })).toEqual({
    kind: "reject",
    code: "invalid_state",
  });
  expect(route("a", idle, { type: "skip" })).toEqual({ kind: "skip" });
  expect(route("a", chatting(), { type: "skip" })).toEqual({ kind: "skip" });
  expect(route("a", waiting, { type: "skip" })).toMatchObject({
    kind: "reject",
  });
});

test("a message outside a room is rejected with its id", () => {
  expect(
    route("a", waiting, { type: "message", id: "m1", text: "hi" }),
  ).toEqual({ kind: "reject", code: "invalid_state", id: "m1" });
});

test("a message and a sticker go to the partner; a report shows the sticker code", () => {
  const state = chatting();
  expect(
    route("a", state, { type: "sticker", id: "m1", sticker: "wave" }),
  ).toMatchObject({
    kind: "relay",
    partner: { id: "b" },
    logged: "[sticker:wave]",
    content: { type: "sticker", sticker: "wave" },
  });
  expect(
    route("b", state, { type: "message", id: "m2", text: "hi" }),
  ).toMatchObject({ partner: { id: "a" }, logged: "hi" });
});

test("a reaction needs a line that was sent", () => {
  const state = chatting();
  const react = { type: "react", seq: 1, reaction: "like" } as const;
  expect(route("a", state, react)).toEqual({
    kind: "reject",
    code: "invalid_message",
  });
  addLine(state.room, { from: "b", text: "hi", at: "" });
  expect(route("a", state, react)).toMatchObject({
    kind: "react",
    message: { type: "reaction", seq: 1, reaction: "like" },
  });
});

test("typing goes to the partner and is ignored outside a room", () => {
  expect(route("a", chatting(), { type: "typing" })).toMatchObject({
    kind: "typing",
    partner: { id: "b" },
  });
  expect(route("a", idle, { type: "typing" })).toEqual({ kind: "ignore" });
});

test("a reply must name a line that was sent", () => {
  const state = chatting();
  const reply = { type: "message", id: "m", text: "hi", replyTo: 1 } as const;
  expect(route("a", state, reply)).toEqual({
    kind: "reject",
    code: "invalid_message",
    id: "m",
  });
  addLine(state.room, { from: "b", text: "q", at: "" });
  expect(route("a", state, reply)).toMatchObject({ kind: "relay", replyTo: 1 });
});
