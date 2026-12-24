import {
  MAX_TEXT_LENGTH,
  REACTIONS,
  type Reaction,
  STICKERS,
  type Sticker,
} from "@strangr/server/protocol";
import { SendHorizontal, Smile } from "lucide-react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button.tsx";
import { Textarea } from "@/components/ui/textarea.tsx";
import { cn } from "@/lib/utils.ts";
import type { Chat, ChatLine } from "../chat.ts";
import type { ChatEndReason, Room } from "../chat-core.ts";
import { AVATAR_EMOJI } from "../profile.ts";
import { REACTION_EMOJI, STICKER_EMOJI } from "../stickers.ts";
import { text } from "../vi.ts";
import { ChatMenu } from "./chat-menu.tsx";

export function ChatScreen({
  chat,
  room,
  endReason,
}: {
  chat: Chat;
  room: Room;
  /** Null while the chat is open. */
  endReason: ChatEndReason | null;
}) {
  const { partner } = room;
  return (
    <>
      <header className="flex items-center gap-3 border-b py-2 pr-2 pl-4">
        {partner ? (
          <span aria-hidden className="text-2xl">
            {AVATAR_EMOJI[partner.avatar] ?? AVATAR_EMOJI.cat}
          </span>
        ) : (
          <span aria-hidden className="size-3 rounded-full bg-stranger-mark" />
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <h1 className="truncate font-semibold">
            {partner?.nickname ?? text.chat.stranger}
          </h1>
          {partner?.slogan && (
            <p className="truncate text-sm text-muted-foreground">
              {partner.slogan}
            </p>
          )}
        </div>
        <ChatMenu chat={chat} endReason={endReason} />
      </header>
      <Lines
        lines={room.lines}
        endReason={endReason}
        partner={partner}
        saving={room.saving}
        partnerSaved={room.partnerSaved}
        onReact={
          endReason
            ? undefined
            : (lineId, reaction) => chat.react(lineId, reaction)
        }
      />
      <footer className="border-t p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {endReason ? (
          <Button
            autoFocus
            className="h-12 w-full text-base"
            onClick={() => chat.find()}
          >
            {text.chat.findNext}
          </Button>
        ) : (
          <Composer
            onSend={(message) => chat.send(message)}
            onSticker={(sticker) => chat.sendSticker(sticker)}
            onSkip={() => chat.skip()}
          />
        )}
      </footer>
    </>
  );
}

function Lines({
  lines,
  endReason,
  partner,
  saving,
  partnerSaved,
  onReact,
}: Pick<Room, "lines" | "partner" | "saving" | "partnerSaved"> & {
  endReason: ChatEndReason | null;
  /** Missing once the chat has ended. */
  onReact: ((lineId: string, reaction: Reaction) => void) | undefined;
}) {
  const bottom = useRef<HTMLDivElement>(null);
  const [picking, setPicking] = useState<string | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll on new content
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [lines.length, endReason]);

  return (
    <div
      role="log"
      aria-label={text.chat.log}
      className="flex flex-1 flex-col gap-2 overflow-y-auto p-4"
    >
      <Notice>{text.chat.matched}</Notice>
      {partner && partner.commonTopics.length > 0 && (
        <Notice>
          {`${text.chat.common} ${partner.commonTopics
            .map((topic) => text.topics[topic])
            .join(", ")}`}
        </Notice>
      )}
      {saving && <Notice>{text.chat.saving}</Notice>}
      {partnerSaved && <Notice>{text.chat.partnerSaved}</Notice>}
      {lines.map((line) => (
        <Line
          key={line.id}
          line={line}
          picking={picking === line.id}
          onPick={
            onReact && line.seq !== undefined
              ? () => setPicking(picking === line.id ? null : line.id)
              : undefined
          }
          onReact={(reaction) => {
            onReact?.(line.id, reaction);
            setPicking(null);
          }}
        />
      ))}
      {endReason && <Notice>{text.chat.ended[endReason]}</Notice>}
      <div ref={bottom} />
    </div>
  );
}

function Notice({ children }: { children: string }) {
  return (
    <p className="py-2 text-center text-sm text-muted-foreground">{children}</p>
  );
}

export function Line({
  line,
  picking,
  onPick,
  onReact,
}: {
  line: ChatLine;
  picking: boolean;
  onPick: (() => void) | undefined;
  onReact: (reaction: Reaction) => void;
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
    </div>
  );
}

function Composer({
  onSend,
  onSticker,
  onSkip,
}: {
  onSend: (text: string) => void;
  onSticker: (sticker: Sticker) => void;
  onSkip: () => void;
}) {
  const [draft, setDraft] = useState("");
  const [stickers, setStickers] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);

  function submit(): void {
    if (!draft.trim()) return;
    onSend(draft.trim());
    setDraft("");
    // Keep the on-screen keyboard open after a tap on the send button.
    input.current?.focus();
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (event.key !== "Enter" || event.shiftKey) return;
    // Enter first confirms a word that an input method is still composing.
    if (event.nativeEvent.isComposing) return;
    event.preventDefault();
    submit();
  }

  return (
    <>
      {stickers && (
        <fieldset
          aria-label={text.chat.stickers}
          className="m-0 mb-3 grid min-w-0 grid-cols-8 gap-1 border-0 p-0"
        >
          {STICKERS.map((sticker) => (
            <button
              key={sticker}
              type="button"
              className="flex aspect-square items-center justify-center rounded-md text-2xl hover:bg-secondary"
              onClick={() => {
                onSticker(sticker);
                setStickers(false);
              }}
            >
              {STICKER_EMOJI[sticker]}
            </button>
          ))}
        </fieldset>
      )}
      <form
        className="flex items-end gap-1.5"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <SkipButton onSkip={onSkip} />
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-10 shrink-0 self-center"
          aria-label={text.chat.stickers}
          aria-expanded={stickers}
          onClick={() => setStickers(!stickers)}
        >
          <Smile className="size-6" />
        </Button>
        <Textarea
          ref={input}
          autoFocus
          rows={1}
          enterKeyHint="send"
          className="max-h-32 min-h-11 min-w-0 flex-1 resize-none px-2.5 md:text-base"
          aria-label={text.chat.placeholder}
          placeholder={text.chat.placeholder}
          maxLength={MAX_TEXT_LENGTH}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
        />
        <Button
          type="submit"
          size="icon"
          className="size-11"
          aria-label={text.chat.send}
          disabled={!draft.trim()}
        >
          <SendHorizontal className="size-5" />
        </Button>
      </form>
    </>
  );
}

const CONFIRM_SKIP_MS = 3_000;

/** Asks once more, because it sits next to the message box. */
function SkipButton({ onSkip }: { onSkip: () => void }) {
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (!confirming) return;
    const timer = setTimeout(() => setConfirming(false), CONFIRM_SKIP_MS);
    return () => clearTimeout(timer);
  }, [confirming]);

  return (
    <Button
      type="button"
      variant={confirming ? "destructive" : "secondary"}
      className="h-11 shrink-0 px-3"
      onClick={() => (confirming ? onSkip() : setConfirming(true))}
    >
      {confirming ? text.chat.skipConfirm : text.chat.skip}
    </Button>
  );
}
