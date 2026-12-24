import { REACTIONS, type Reaction } from "@strangr/server/protocol";
import { cn } from "@/lib/utils.ts";
import type { ChatLine } from "../chat.ts";
import { REACTION_EMOJI, STICKER_EMOJI } from "../stickers.ts";
import { fullTime, relativeTime } from "../time.ts";
import { text } from "../vi.ts";

/** One message or sticker, in a chat or in a saved copy. */
export function Line({
  line,
  picking,
  onPick,
  onReact,
  now,
}: {
  line: ChatLine;
  picking: boolean;
  onPick: (() => void) | undefined;
  onReact: (reaction: Reaction) => void;
  /** Given for the last line of a group, which shows the time. */
  now?: number | undefined;
}) {
  const mine = line.from === "me";
  const reactions = Object.values(line.reactions);
  return (
    <div
      className={cn(
        "flex max-w-[80%] flex-col",
        mine ? "items-end self-end" : "items-start",
      )}
    >
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: the button below serves keyboards */}
      <p
        onClick={onPick}
        className={cn(
          "break-words whitespace-pre-wrap",
          line.sticker
            ? "text-6xl leading-none"
            : [
                "rounded-2xl px-4 py-2.5",
                mine
                  ? "rounded-br-sm bg-primary text-primary-foreground"
                  : "rounded-bl-sm bg-stranger text-stranger-foreground",
              ],
          line.status === "pending" && "opacity-60",
          onPick && "cursor-pointer",
        )}
      >
        <span className="sr-only">
          {mine ? text.chat.me : text.chat.stranger}:{" "}
        </span>
        {line.sticker ? (
          <span role="img" aria-label={text.chat.sticker}>
            {STICKER_EMOJI[line.sticker] ?? ""}
          </span>
        ) : (
          line.text
        )}
        {line.status === "pending" && (
          <span className="sr-only"> ({text.chat.pending})</span>
        )}
      </p>
      {reactions.length > 0 && (
        <p className="-mt-1 rounded-full border bg-background px-1.5 text-sm">
          <span className="sr-only">{text.chat.reactions}: </span>
          {reactions.map((reaction) => REACTION_EMOJI[reaction]).join(" ")}
        </p>
      )}
      {onPick && (
        <button
          type="button"
          className="sr-only focus:not-sr-only focus:text-sm"
          aria-expanded={picking}
          onClick={onPick}
        >
          {text.chat.react}
        </button>
      )}
      {picking && (
        <fieldset
          aria-label={text.chat.react}
          className="m-0 mt-1 flex min-w-0 gap-1 rounded-full border bg-background p-1 shadow-sm"
        >
          {REACTIONS.map((reaction) => (
            <button
              key={reaction}
              type="button"
              aria-label={text.reactions[reaction]}
              aria-pressed={line.reactions.me === reaction}
              onClick={() => onReact(reaction)}
              className={cn(
                "flex size-9 items-center justify-center rounded-full text-xl",
                line.reactions.me === reaction
                  ? "bg-primary/15"
                  : "hover:bg-secondary",
              )}
            >
              {REACTION_EMOJI[reaction]}
            </button>
          ))}
        </fieldset>
      )}
      {line.status === "failed" && (
        <p className="pt-1 text-sm text-destructive">{text.chat.failed}</p>
      )}
      {now !== undefined && (
        <time
          dateTime={new Date(line.at).toISOString()}
          title={fullTime(line.at)}
          className="px-1 pt-0.5 text-xs text-muted-foreground"
        >
          {relativeTime(line.at, now)}
        </time>
      )}
    </div>
  );
}
