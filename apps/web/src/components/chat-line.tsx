import { REACTIONS, type Reaction } from "@strangr/server/protocol";
import { Reply } from "lucide-react";
import type { MouseEvent } from "react";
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
  onReply,
  quote,
  seen = false,
  now,
}: {
  line: ChatLine;
  picking: boolean;
  onPick: (() => void) | undefined;
  onReact: (reaction: Reaction) => void;
  /** Missing where the line cannot get an answer. */
  onReply?: (() => void) | undefined;
  /** The line this one answers, when it is still on screen. */
  quote?: ChatLine | undefined;
  /** The other person has seen this line; shown next to the time. */
  seen?: boolean;
  /** Given for the last line of a group, which shows the time. */
  now?: number | undefined;
}) {
  const reactions = Object.values(line.reactions);
  return (
    <div
      data-seq={line.seq}
      className={cn(
        "flex max-w-[80%] flex-col",
        line.from === "me" ? "items-end self-end" : "items-start",
      )}
    >
      {quote && <Quote quote={quote} />}
      <Bubble line={line} onPick={onPick} />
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
        <ReactionBar line={line} onReact={onReact} onReply={onReply} />
      )}
      {line.status === "failed" && (
        <p className="pt-1 text-sm text-destructive">{text.chat.failed}</p>
      )}
      {now !== undefined && <LineTime at={line.at} now={now} seen={seen} />}
    </div>
  );
}

function Quote({ quote }: { quote: ChatLine }) {
  return (
    <button
      type="button"
      onClick={(event) => scrollTo(event, quote.seq)}
      className="mb-1 max-w-full truncate rounded-lg border-l-2 border-primary/60 bg-secondary px-2 py-1 text-left text-sm text-muted-foreground"
    >
      <span className="sr-only">{text.chat.quoted} </span>
      {snippet(quote)}
    </button>
  );
}

function Bubble({
  line,
  onPick,
}: {
  line: ChatLine;
  onPick: (() => void) | undefined;
}) {
  const mine = line.from === "me";
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: a button next to it serves keyboards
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
  );
}

/** The reactions to pick from, and the reply button. */
function ReactionBar({
  line,
  onReact,
  onReply,
}: {
  line: ChatLine;
  onReact: (reaction: Reaction) => void;
  onReply: (() => void) | undefined;
}) {
  return (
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
      {onReply && (
        <button
          type="button"
          aria-label={text.chat.reply}
          title={text.chat.reply}
          onClick={onReply}
          className="flex size-9 items-center justify-center rounded-full hover:bg-secondary"
        >
          <Reply className="size-5" />
        </button>
      )}
    </fieldset>
  );
}

function LineTime({
  at,
  now,
  seen,
}: {
  at: number;
  now: number;
  seen: boolean;
}) {
  return (
    <time
      dateTime={new Date(at).toISOString()}
      title={fullTime(at)}
      className="px-1 pt-0.5 text-xs text-muted-foreground"
    >
      {relativeTime(at, now)}
      {seen && ` · ${text.chat.seen}`}
    </time>
  );
}

const SNIPPET_LENGTH = 60;

/** A short form of a line, to show what a reply answers. */
export function snippet(line: ChatLine): string {
  if (line.sticker) return STICKER_EMOJI[line.sticker] ?? "";
  const characters = [...line.text];
  return characters.length > SNIPPET_LENGTH
    ? `${characters.slice(0, SNIPPET_LENGTH).join("")}…`
    : line.text;
}

/** Brings the answered line into view, in the same list of lines. */
function scrollTo(event: MouseEvent<HTMLElement>, seq: number | undefined) {
  event.currentTarget
    .closest('[role="log"]')
    ?.querySelector(`[data-seq="${seq}"]`)
    ?.scrollIntoView({ block: "center", behavior: "smooth" });
}
