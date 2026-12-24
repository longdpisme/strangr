import { useEffect, useState, useSyncExternalStore } from "react";
import type { Chat } from "./chat.ts";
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
      {state.phase === "start" && editing && (
        <ProfileScreen initial={search ?? defaultSearch()} onSave={save} />
      )}
      {state.phase === "start" && !editing && (
        <StartScreen
          notice={state.notice}
          onFind={() => (search ? chat.find() : setEditing("find"))}
          onEditProfile={() => setEditing("start")}
          onOpenSaved={() => setSavedOpen(true)}
        />
      )}
      <SavedDrawer open={savedOpen} onOpenChange={setSavedOpen} />
      {state.phase === "waiting" && (
        <WaitingScreen
          online={state.online}
          limited={state.limited}
          onCancel={() => chat.leave()}
        />
      )}
      {(state.phase === "chatting" || state.phase === "ended") && (
        <ChatScreen chat={chat} state={state} />
      )}
    </main>
  );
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
