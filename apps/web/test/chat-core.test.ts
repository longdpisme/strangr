import type { ServerMessage } from "@strangr/server/protocol";
import { expect, test } from "vitest";
import {
  type ChatEvent,
  type ChatState,
  type Context,
  INITIAL_STATE,
  reduce,
} from "../src/chat-core.ts";

const ctx: Context = { now: 0, random: 0.5, search: null, autoSave: false };

/** Runs the events in order and keeps every command. */
function run(events: ChatEvent[], context = ctx, state = INITIAL_STATE) {
  return events.reduce(
    (acc, event) => {
      const step = reduce(acc.state, event, context);
      return {
        state: step.state,
        commands: [...acc.commands, ...step.commands],
      };
    },
    { state, commands: [] as ReturnType<typeof reduce>["commands"] },
  );
}

const chatting: ChatEvent[] = [
  { type: "find" },
  { type: "server", message: { type: "ready" } },
  { type: "server", message: { type: "matched", roomId: "r1" } },
];

test("a search opens a connection and sends find once it is ready", () => {
  const { state, commands } = run(chatting.slice(0, 2));
  expect(state.link).toEqual({ kind: "online", id: 1 });
  expect(commands).toEqual([
    { type: "cancelRetry" },
    { type: "open", linkId: 1 },
    { type: "send", message: { type: "find" } },
  ]);
});

test("an acknowledgement timeout only closes the connection it was sent on", () => {
  const { state } = run([...chatting, { type: "send", text: "hi" }]);
  const timeout = (linkId: number) =>
    reduce(state, { type: "ackTimeout", lineId: "1", linkId }, ctx).commands;

  expect(timeout(1)).toEqual([{ type: "close" }]);
  expect(timeout(2)).toEqual([]);
});

test("reconnect delays grow and are spread out", () => {
  let state: ChatState = run([{ type: "find" }]).state;
  const delays: number[] = [];
  for (let i = 0; i < 6; i++) {
    const step = reduce(state, { type: "closed", cause: "lost" }, ctx);
    const retry = step.commands[0];
    if (retry?.type === "retryLater") delays.push(retry.after);
    state = reduce(step.state, { type: "reconnect" }, ctx).state;
  }
  expect(delays).toEqual([750, 1_500, 3_000, 6_000, 11_250, 11_250]);
});

test("saves only with auto-save on and only lines the server took", () => {
  const on = { ...ctx, autoSave: true };
  const { state, commands } = run(
    [
      ...chatting,
      { type: "send", text: "hi" },
      { type: "server", message: { type: "sent", id: "1", seq: 1 } },
      {
        type: "server",
        message: { type: "ended", roomId: "r1", reason: "left" },
      },
    ],
    on,
  );
  expect(state.screen).toMatchObject({ phase: "ended", reason: "left" });
  const saves = commands.filter(({ type }) => type === "save");
  expect(saves).toHaveLength(2);
  expect(saves.at(-1)).toMatchObject({
    chat: { id: "r1", lines: [{ from: "me", text: "hi" }] },
  });
  expect(commands).toContainEqual({ type: "send", message: { type: "saved" } });

  const off = run([...chatting, { type: "send", text: "hi" }]).commands;
  expect(off.some(({ type }) => type === "save")).toBe(false);
});

test("says it is typing at most every 3 seconds", () => {
  const at = (now: number) => ({ ...ctx, now });
  let { state } = run(chatting);
  const sent: number[] = [];
  for (const now of [0, 1_000, 3_000, 5_000, 6_000]) {
    const step = reduce(state, { type: "typing" }, at(now));
    if (step.commands.length > 0) sent.push(now);
    state = step.state;
  }
  expect(sent).toEqual([0, 3_000, 6_000]);

  // Sending hides "typing" over there, so the next key tells them again.
  state = reduce(state, { type: "send", text: "hi" }, at(6_500)).state;
  expect(reduce(state, { type: "typing" }, at(7_000)).commands).toEqual([
    { type: "send", message: { type: "typing" } },
  ]);
});

test("shows the other person typing until 5 seconds pass or a line comes", () => {
  const typing: ChatEvent = { type: "server", message: { type: "typing" } };
  const { state, commands } = run([...chatting, typing], { ...ctx, now: 10 });
  expect(state.screen).toMatchObject({ room: { partnerTypingAt: 10 } });
  expect(commands.at(-1)).toEqual({
    type: "later",
    after: 5_000,
    event: { type: "typingTimeout", at: 10 },
  });

  const timeout = run([{ type: "typingTimeout", at: 10 }], ctx, state);
  expect(timeout.state.screen).toMatchObject({
    room: { partnerTypingAt: null },
  });

  const line = run(
    [
      {
        type: "server",
        message: { type: "message", seq: 1, text: "hi", at: "" },
      },
    ],
    ctx,
    state,
  );
  expect(line.state.screen).toMatchObject({ room: { partnerTypingAt: null } });
});

test("typing is not saved, and messages it does not know change nothing", () => {
  const on = { ...ctx, autoSave: true };
  const { state } = run(
    [
      ...chatting,
      {
        type: "server",
        message: { type: "message", seq: 1, text: "hi", at: "" },
      },
    ],
    on,
  );
  const typing = reduce(
    state,
    { type: "server", message: { type: "typing" } },
    on,
  );
  expect(typing.commands.some(({ type }) => type === "save")).toBe(false);

  const unknown = { type: "future" } as unknown as ServerMessage;
  expect(reduce(state, { type: "server", message: unknown }, on)).toEqual({
    state,
    commands: [],
  });
});

test("a reply carries the seq it answers, and is saved with it", () => {
  const on = { ...ctx, autoSave: true };
  const theirs: ChatEvent = {
    type: "server",
    message: { type: "message", seq: 1, text: "Phim gì?", at: "" },
  };
  const { state, commands } = run(
    [...chatting, theirs, { type: "send", text: "Interstellar", replyTo: 1 }],
    on,
  );
  expect(commands).toContainEqual({
    type: "send",
    message: { type: "message", id: "2", text: "Interstellar", replyTo: 1 },
  });
  const saved = run(
    [{ type: "server", message: { type: "sent", id: "2", seq: 2 } }],
    on,
    state,
  ).commands.find(({ type }) => type === "save");
  expect(saved).toMatchObject({
    chat: { lines: [{ seq: 1 }, { seq: 2, replyTo: 1 }] },
  });
});

test("tells what was read only when it grows, and keeps what the other read", () => {
  let { state } = run(chatting);
  const sent: number[] = [];
  for (const seq of [2, 2, 1, 3]) {
    const step = reduce(state, { type: "read", seq }, ctx);
    for (const command of step.commands) {
      if (command.type === "send" && command.message.type === "read") {
        sent.push(command.message.seq);
      }
    }
    state = step.state;
  }
  expect(sent).toEqual([2, 3]);

  const read = (seq: number): ChatEvent => ({
    type: "server",
    message: { type: "read", seq },
  });
  state = run([read(4), read(2)], ctx, state).state;
  expect(state.screen).toMatchObject({ room: { readUpTo: 4 } });
});

test("searching again while waiting leaves the queue and sends the new search", () => {
  const { state } = run(chatting.slice(0, 2));
  const step = reduce(state, { type: "searchAgain" }, ctx);
  expect(step.state.screen).toEqual(state.screen);
  expect(step.commands).toEqual([
    { type: "send", message: { type: "leave" } },
    { type: "send", message: { type: "find" } },
  ]);
  // Offline, the search goes out once connected anyway.
  const offline = run([{ type: "find" }]).state;
  expect(reduce(offline, { type: "searchAgain" }, ctx).commands).toEqual([]);
});
