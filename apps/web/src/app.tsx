import { useEffect, useState, useSyncExternalStore } from "react";
import type { Chat, ChatState } from "./chat.ts";
import { ChatScreen } from "./components/chat-screen.tsx";
import { ProfileScreen } from "./components/profile-screen.tsx";
import { SavedDrawer } from "./components/saved-drawer.tsx";
import { StartScreen } from "./components/start-screen.tsx";
import { WaitingScreen } from "./components/waiting-screen.tsx";
import {
  defaultSearch,
  loadSearch,
  type Search,
  saveSearch,
} from "./profile.ts";

export function App({ chat }: { chat: Chat }) {
  const state = useSyncExternalStore(chat.subscribe, chat.getState);
  const [search, setSearch] = useState(loadSearch);
  /** Where to go after the profile screen, when it is open. */
  const [editing, setEditing] = useState<"start" | "find" | null>(null);
  const [savedOpen, setSavedOpen] = useState(false);
  useVisibleHeight();

  useEffect(() => {
    if (search) chat.setSearch(search);
  }, [chat, search]);

  function save(saved: Search): void {
    saveSearch(saved);
    setSearch(saved);
    chat.setSearch(saved);
    if (editing === "find") chat.find();
    setEditing(null);
  }

  return (
    <main className="mx-auto flex h-(--visible-height,100dvh) max-w-xl flex-col sm:border-x">
      <Screen
        chat={chat}
        state={state}
        search={search}
        editing={editing}
        onEdit={setEditing}
        onSave={save}
        onOpenSaved={() => setSavedOpen(true)}
      />
      <SavedDrawer open={savedOpen} onOpenChange={setSavedOpen} />
    </main>
  );
}

function Screen({
  chat,
  state,
  search,
  editing,
  onEdit,
  onSave,
  onOpenSaved,
}: {
  chat: Chat;
  state: ChatState;
  search: Search | null;
  editing: "start" | "find" | null;
  onEdit: (next: "start" | "find") => void;
  onSave: (search: Search) => void;
  onOpenSaved: () => void;
}) {
  const { screen } = state;
  switch (screen.phase) {
    case "start":
      return editing ? (
        <ProfileScreen initial={search ?? defaultSearch()} onSave={onSave} />
      ) : (
        <StartScreen
          notice={screen.notice}
          onFind={() => (search ? chat.find() : onEdit("find"))}
          onEditProfile={() => onEdit("start")}
          onOpenSaved={onOpenSaved}
        />
      );
    case "waiting":
      return (
        <WaitingScreen
          online={state.link.kind === "online"}
          limited={screen.limited}
          onCancel={() => chat.leave()}
        />
      );
    case "chatting":
      return (
        <ChatScreen
          key={screen.room.id}
          chat={chat}
          room={screen.room}
          endReason={null}
        />
      );
    case "ended":
      return (
        <ChatScreen
          key={screen.room.id}
          chat={chat}
          room={screen.room}
          endReason={screen.reason}
        />
      );
  }
}

/**
 * iOS does not shrink the page when the on-screen keyboard opens, which would
 * hide the message box behind it.
 */
function useVisibleHeight(): void {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () => {
      // Leave the layout alone while the user is zoomed in.
      if (viewport.scale !== 1) return;
      document.documentElement.style.setProperty(
        "--visible-height",
        `${viewport.height}px`,
      );
      window.scrollTo(0, 0);
    };
    viewport.addEventListener("resize", update);
    return () => viewport.removeEventListener("resize", update);
  }, []);
}
