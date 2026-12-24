import type { Reaction } from "@strangr/server/protocol";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button.tsx";
import type { Chat } from "../chat.ts";
import type { ChatEndReason, Room } from "../chat-core.ts";
import { AVATAR_EMOJI } from "../profile.ts";
import { text } from "../vi.ts";
import { Line } from "./chat-line.tsx";
import { ChatMenu } from "./chat-menu.tsx";
import { Composer } from "./composer.tsx";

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
