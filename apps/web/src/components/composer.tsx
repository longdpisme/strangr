import {
  MAX_TEXT_LENGTH,
  STICKERS,
  type Sticker,
} from "@strangr/server/protocol";
import { Reply, SendHorizontal, Smile, X } from "lucide-react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button.tsx";
import { Textarea } from "@/components/ui/textarea.tsx";
import type { ChatLine } from "../chat.ts";
import { STICKER_EMOJI } from "../stickers.ts";
import { text } from "../vi.ts";
import { snippet } from "./chat-line.tsx";
import { ConfirmButton } from "./confirm-button.tsx";

export function Composer({
  replying,
  onCancelReply,
  onSend,
  onTyping,
  onSticker,
  onSkip,
}: {
  /** The line being answered, if any. */
  replying: ChatLine | null;
  onCancelReply: () => void;
  onSend: (text: string) => void;
  /** Called on each change while there is text; the chat spaces them out. */
  onTyping: () => void;
  onSticker: (sticker: Sticker) => void;
  onSkip: () => void;
}) {
  const [draft, setDraft] = useState("");
  const [stickers, setStickers] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);

  // Answering starts with writing.
  useEffect(() => {
    if (replying) input.current?.focus();
  }, [replying]);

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
      {replying && (
        <div className="mb-2 flex items-center gap-2 rounded-lg border-l-2 border-primary/60 bg-secondary py-1 pr-1 pl-2 text-sm">
          <Reply
            aria-hidden
            className="size-4 shrink-0 text-muted-foreground"
          />
          <p className="min-w-0 flex-1 truncate">
            <span className="sr-only">{text.chat.replyingTo} </span>
            {snippet(replying)}
          </p>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-9 shrink-0"
            aria-label={text.chat.cancelReply}
            onClick={onCancelReply}
          >
            <X className="size-4" />
          </Button>
        </div>
      )}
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
        {/* Asks once more, because it sits next to the message box. */}
        <ConfirmButton
          className="h-11 shrink-0 px-3"
          label={text.chat.skip}
          confirmLabel={text.chat.skipConfirm}
          timeoutMs={CONFIRM_SKIP_MS}
          onConfirm={onSkip}
        />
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
          onChange={(event) => {
            setDraft(event.target.value);
            if (event.target.value.trim()) onTyping();
          }}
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
