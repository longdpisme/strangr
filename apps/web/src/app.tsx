import { useEffect, useSyncExternalStore } from "react";
import type { Chat } from "./chat.ts";
import { ChatScreen } from "./components/chat-screen.tsx";
import { StartScreen } from "./components/start-screen.tsx";
import { WaitingScreen } from "./components/waiting-screen.tsx";

export function App({ chat }: { chat: Chat }) {
  const state = useSyncExternalStore(chat.subscribe, chat.getState);
  useVisibleHeight();

  return (
    <main className="mx-auto flex h-(--visible-height,100dvh) max-w-xl flex-col sm:border-x">
      {state.phase === "start" && (
        <StartScreen notice={state.notice} onFind={() => chat.find()} />
      )}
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
