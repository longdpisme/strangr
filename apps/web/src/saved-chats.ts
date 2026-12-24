import type { Partner, Reaction, Sticker } from "@strangr/server/protocol";

const DB_NAME = "strangr";
const STORE = "chats";
const AUTO_SAVE_KEY = "strangr.autoSave";
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_CHATS = 200;

export interface SavedLine {
  /** Missing in copies saved before replies. */
  seq?: number;
  from: "me" | "stranger";
  text: string;
  sticker?: Sticker;
  reactions: { me?: Reaction; stranger?: Reaction };
  at: number;
  replyTo?: number;
}

export interface SavedChat {
  /** The room's id, so that saving again replaces the copy. */
  id: string;
  partner: Partner | null;
  startedAt: number;
  endedAt: number;
  lines: SavedLine[];
}

/** Where the chat keeps copies. Kept on this device only (docs/spec-saved-chats.md). */
export interface ChatArchive {
  enabled(): boolean;
  save(chat: SavedChat): void;
}

export function isAutoSaveOn(): boolean {
  return localStorage.getItem(AUTO_SAVE_KEY) === "true";
}

export function setAutoSave(on: boolean): void {
  localStorage.setItem(AUTO_SAVE_KEY, String(on));
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<T> | undefined,
): Promise<T | undefined> {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const request = work(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request?.result);
      transaction.onerror = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

/** Newest first. */
export async function listChats(): Promise<SavedChat[]> {
  const chats = (await run("readonly", (store) => store.getAll())) ?? [];
  return (chats as SavedChat[]).sort((a, b) => b.endedAt - a.endedAt);
}

export async function deleteChats(ids: string[]): Promise<void> {
  await run("readwrite", (store) => {
    for (const id of ids) store.delete(id);
    return undefined;
  });
}

/** Drops chats older than 30 days, and the oldest past 200. */
export async function purgeChats(now = Date.now()): Promise<void> {
  const chats = await listChats();
  const old = chats.filter(
    (chat, index) => chat.endedAt < now - KEEP_MS || index >= MAX_CHATS,
  );
  if (old.length > 0) await deleteChats(old.map(({ id }) => id));
}

/** The chat saved last, so that only a new chat checks the 200 limit. */
let lastSaved: string | null = null;

export const browserArchive: ChatArchive = {
  enabled: isAutoSaveOn,
  save(chat) {
    const isNew = chat.id !== lastSaved;
    lastSaved = chat.id;
    // The chat is saved again on every line; reading all chats each time
    // would grow with the archive.
    run("readwrite", (store) => store.put(chat))
      .then(() => (isNew ? purgeChats() : undefined))
      .catch(() => {
        // Private browsing can refuse storage; the chat itself goes on.
      });
  },
};
