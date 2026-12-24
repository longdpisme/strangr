import type { ClientMessage } from "@strangr/server/protocol";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Chat } from "../src/chat.ts";
import type { ConnectionEvents } from "../src/connection.ts";
import type { SavedChat } from "../src/saved-chats.ts";

let connections: { events: ConnectionEvents; sent: ClientMessage[] }[];
let chat: Chat;
const safety = {
  block: vi.fn(async () => {}),
  report: vi.fn(async () => {}),
};

beforeEach(() => {
  vi.useFakeTimers();
  connections = [];
  chat = new Chat((events) => {
    const sent: ClientMessage[] = [];
    connections.push({ events, sent });
    return {
      send: (message) => sent.push(message),
      close: () => events.closed("lost"),
    };
  }, safety);
});

afterEach(() => {
  vi.useRealTimers();
});

function server() {
  const connection = connections.at(-1);
  if (!connection) throw new Error("Not connected");
  return connection;
}

function startChatting(roomId = "r1"): void {
  chat.find();
  server().events.message({ type: "ready" });
  server().events.message({ type: "matched", roomId });
}

test("connects on the first search and reuses the connection after", () => {
  expect(connections).toHaveLength(0);
  startChatting();
  expect(chat.getState().phase).toBe("chatting");

  chat.leave();
  chat.find();
  expect(connections).toHaveLength(1);
  expect(server().sent.map(({ type }) => type)).toEqual([
    "find",
    "leave",
    "find",
  ]);
});

test("a line stays pending until the server confirms or rejects it", () => {
  startChatting();
  chat.send("one");
  chat.send("two");
  const statuses = () => chat.getState().lines.map(({ status }) => status);
  expect(statuses()).toEqual(["pending", "pending"]);

  const [first, second] = chat.getState().lines;
  server().events.message({
    type: "sent",
    id: first?.id as string,
    seq: 1,
  });
  server().events.message({
    type: "error",
    code: "invalid_state",
    id: second?.id as string,
  });
  expect(statuses()).toEqual(["sent", "failed"]);
});

test("losing the connection ends the chat and does not reconnect", () => {
  startChatting();
  chat.send("lost");
  server().events.closed("lost");

  expect(chat.getState()).toMatchObject({
    phase: "ended",
    endReason: "connection_lost",
    lines: [{ status: "failed" }],
  });
  vi.advanceTimersByTime(60_000);
  expect(connections).toHaveLength(1);
});

test("a message without an answer for 10 seconds means a lost connection", () => {
  startChatting();
  chat.send("anyone?");
  vi.advanceTimersByTime(10_000);

  expect(chat.getState().endReason).toBe("connection_lost");
});

test("keeps searching through failures, waiting at most 15 seconds", () => {
  chat.find();
  for (let attempt = 1; attempt <= 8; attempt++) {
    expect(connections).toHaveLength(attempt);
    server().events.closed("lost");
    expect(chat.getState().phase).toBe("waiting");
    vi.advanceTimersByTime(15_000);
  }

  server().events.message({ type: "ready" });
  expect(server().sent).toEqual([{ type: "find" }]);
});

test("cancelling while offline stops reconnecting", () => {
  chat.find();
  server().events.closed("lost");
  chat.leave();

  vi.advanceTimersByTime(60_000);
  expect(connections).toHaveLength(1);
  expect(chat.getState().phase).toBe("start");
});

test("stops when another tab takes over", () => {
  startChatting();
  server().events.closed("replaced");

  expect(chat.getState()).toMatchObject({
    phase: "start",
    notice: "replaced",
  });
});

test("ignores what still arrives from a room that was left", () => {
  startChatting("r1");
  chat.skip();
  server().events.message({
    type: "message",
    seq: 1,
    text: "late",
    at: "",
  });
  server().events.message({ type: "matched", roomId: "r2" });
  server().events.message({ type: "ended", roomId: "r1", reason: "left" });

  expect(chat.getState()).toMatchObject({ phase: "chatting", lines: [] });
});

test("ignores a match that arrives after cancelling", () => {
  chat.find();
  server().events.message({ type: "ready" });
  chat.leave();
  server().events.message({ type: "matched", roomId: "r1" });

  expect(chat.getState().phase).toBe("start");
});

test("a ban sends the user back to the start and stops searching", () => {
  chat.find();
  server().events.closed("banned");

  vi.advanceTimersByTime(60_000);
  expect(connections).toHaveLength(1);
  expect(chat.getState()).toMatchObject({ phase: "start", notice: "banned" });
});

test("searches again by itself after the server says to slow down", () => {
  startChatting();
  chat.skip();
  server().events.message({ type: "error", code: "rate_limited" });
  expect(chat.getState()).toMatchObject({ phase: "waiting", limited: true });

  vi.advanceTimersByTime(5_000);
  expect(server().sent.at(-1)).toEqual({ type: "find" });
  server().events.message({ type: "waiting" });
  expect(chat.getState().limited).toBe(false);
});

test("a chat can be reported after it ended", async () => {
  startChatting("r1");
  server().events.message({ type: "ended", roomId: "r1", reason: "left" });
  await chat.report("spam", "note");

  expect(safety.report).toHaveBeenCalledWith("r1", "spam", "note");
  expect(chat.getState().endReason).toBe("reported");
});

test("a failed block leaves the chat open", async () => {
  startChatting();
  safety.block.mockRejectedValueOnce(new Error("offline"));

  await expect(chat.block()).rejects.toThrow("offline");
  expect(chat.getState().phase).toBe("chatting");
});

test("sends the profile with every search and keeps the partner", () => {
  const search = {
    profile: {
      nickname: "Mèo",
      slogan: "",
      avatar: "cat" as const,
      languages: ["vi" as const],
      topics: ["music" as const],
    },
    prefs: { ageMin: 18, ageMax: 99, anyLanguage: false },
  };
  chat.setSearch(search);
  chat.find();
  server().events.message({ type: "ready" });
  expect(server().sent).toEqual([{ type: "find", ...search }]);

  const partner = {
    nickname: "Cáo",
    slogan: "Hi",
    avatar: "fox" as const,
    commonTopics: ["music" as const],
  };
  server().events.message({ type: "matched", roomId: "r1", partner });
  expect(chat.getState().partner).toEqual(partner);

  chat.skip();
  server().events.message({ type: "matched", roomId: "r2" });
  expect(chat.getState().partner).toBeNull();
});

test("stickers and reactions follow the server's numbers", () => {
  startChatting();
  chat.sendSticker("wave");
  const [mine] = chat.getState().lines;
  expect(server().sent.at(-1)).toEqual({
    type: "sticker",
    id: mine?.id,
    sticker: "wave",
  });
  // A line cannot get a reaction before the server numbered it.
  chat.react(mine?.id as string, "like");
  expect(server().sent.at(-1)?.type).toBe("sticker");

  server().events.message({ type: "sent", id: mine?.id as string, seq: 1 });
  server().events.message({ type: "message", seq: 2, text: "hi", at: "" });
  const theirs = chat.getState().lines[1];
  chat.react(theirs?.id as string, "haha");
  expect(server().sent.at(-1)).toEqual({
    type: "react",
    seq: 2,
    reaction: "haha",
  });
  chat.react(theirs?.id as string, "haha");
  expect(server().sent.at(-1)).toEqual({
    type: "react",
    seq: 2,
    reaction: null,
  });

  server().events.message({ type: "reaction", seq: 1, reaction: "love" });
  const reactions = () => chat.getState().lines.map((line) => line.reactions);
  expect(reactions()).toEqual([{ stranger: "love" }, {}]);
  server().events.message({ type: "reaction", seq: 1, reaction: null });
  expect(reactions()).toEqual([{}, {}]);
});

test("with auto-save on, says so and keeps a copy of the sent lines", () => {
  const saved: SavedChat[] = [];
  let on = false;
  chat = new Chat(
    (events) => {
      const sent: ClientMessage[] = [];
      connections.push({ events, sent });
      return { send: (message) => sent.push(message), close: () => {} };
    },
    safety,
    { enabled: () => on, save: (copy) => saved.push(copy) },
  );
  startChatting("r1");
  chat.send("not kept");
  server().events.message({ type: "sent", id: "1", seq: 1 });
  expect(saved).toHaveLength(0);
  expect(chat.getState().saving).toBe(false);

  on = true;
  chat.skip();
  server().events.message({ type: "matched", roomId: "r2" });
  expect(server().sent.at(-1)).toEqual({ type: "saved" });
  expect(chat.getState().saving).toBe(true);

  chat.send("kept");
  expect(saved).toHaveLength(0);
  server().events.message({ type: "sent", id: "2", seq: 1 });
  server().events.message({ type: "sticker", seq: 2, sticker: "wave", at: "" });
  server().events.message({ type: "partner_saved", roomId: "r2" });
  expect(chat.getState().partnerSaved).toBe(true);
  expect(saved.at(-1)).toMatchObject({
    id: "r2",
    lines: [
      { from: "me", text: "kept" },
      { from: "stranger", sticker: "wave" },
    ],
  });
});
