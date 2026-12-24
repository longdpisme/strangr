import { useEffect, useRef } from "react";
import { isSoundOn, playTing, titleWithCount } from "../alerts.ts";
import type { ChatLine } from "../chat.ts";

/** Counts the other person's new lines in the tab title while it is hidden. */
export function useNewMessageAlert(lines: readonly ChatLine[]): void {
  const seen = useRef(strangerCount(lines));
  const unread = useRef(0);
  const title = useRef(document.title);

  useEffect(() => {
    const original = title.current;
    const reset = () => {
      if (document.hidden) return;
      unread.current = 0;
      document.title = original;
    };
    document.addEventListener("visibilitychange", reset);
    return () => {
      document.removeEventListener("visibilitychange", reset);
      document.title = original;
    };
  }, []);

  useEffect(() => {
    const count = strangerCount(lines);
    const added = count - seen.current;
    seen.current = count;
    if (added <= 0 || !document.hidden) return;
    unread.current += added;
    document.title = titleWithCount(title.current, unread.current);
    if (isSoundOn()) playTing();
  }, [lines]);
}

function strangerCount(lines: readonly ChatLine[]): number {
  return lines.filter(({ from }) => from === "stranger").length;
}
