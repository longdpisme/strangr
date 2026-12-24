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
