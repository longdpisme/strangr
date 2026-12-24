import { MAX_TEXT_LENGTH } from "@strangr/server/protocol";
import { SendHorizontal } from "lucide-react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button.tsx";
import { Textarea } from "@/components/ui/textarea.tsx";
import { cn } from "@/lib/utils.ts";
import type { Chat, ChatLine, ChatState } from "../chat.ts";
import { AVATAR_EMOJI } from "../profile.ts";
import { text } from "../vi.ts";
import { ChatMenu } from "./chat-menu.tsx";

export function ChatScreen({ chat, state }: { chat: Chat; state: ChatState }) {
  const { partner } = state;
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
        <ChatMenu chat={chat} endReason={state.endReason} />
      </header>
      <Lines
        lines={state.lines}
        endReason={state.endReason}
        partner={partner}
      />
      <footer className="border-t p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {state.phase === "ended" ? (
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
}: Pick<ChatState, "lines" | "endReason" | "partner">) {
  const bottom = useRef<HTMLDivElement>(null);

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
      {lines.map((line) => (
        <Line key={line.id} line={line} />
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

function Line({ line }: { line: ChatLine }) {
  const mine = line.from === "me";
  return (
    <div className={cn("flex max-w-[80%] flex-col", mine && "self-end")}>
      <p
        className={cn(
          "rounded-2xl px-4 py-2.5 break-words whitespace-pre-wrap",
          mine
            ? "rounded-br-sm bg-primary text-primary-foreground"
            : "self-start rounded-bl-sm bg-stranger text-stranger-foreground",
          line.status === "pending" && "opacity-60",
        )}
      >
        <span className="sr-only">
          {mine ? text.chat.me : text.chat.stranger}:{" "}
        </span>
        {line.text}
        {line.status === "pending" && (
          <span className="sr-only"> ({text.chat.pending})</span>
        )}
      </p>
      {line.status === "failed" && (
        <p className="self-end pt-1 text-sm text-destructive">
          {text.chat.failed}
        </p>
      )}
    </div>
  );
}

function Composer({
  onSend,
  onSkip,
}: {
  onSend: (text: string) => void;
  onSkip: () => void;
}) {
  const [draft, setDraft] = useState("");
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
    <form
      className="flex items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <SkipButton onSkip={onSkip} />
      <Textarea
        ref={input}
        autoFocus
        rows={1}
        enterKeyHint="send"
        className="max-h-32 min-h-11 flex-1 resize-none md:text-base"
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
      className="h-11 shrink-0"
      onClick={() => (confirming ? onSkip() : setConfirming(true))}
    >
      {confirming ? text.chat.skipConfirm : text.chat.skip}
    </Button>
  );
}
