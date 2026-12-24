import { ChevronLeft } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button.tsx";
import { Checkbox } from "@/components/ui/checkbox.tsx";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet.tsx";
import { Switch } from "@/components/ui/switch.tsx";
import { AVATAR_EMOJI } from "../profile.ts";
import {
  deleteChats,
  isAutoSaveOn,
  listChats,
  purgeChats,
  type SavedChat,
  setAutoSave,
} from "../saved-chats.ts";
import { STICKER_EMOJI } from "../stickers.ts";
import { groupEnds } from "../time.ts";
import { text } from "../vi.ts";
import { Line } from "./chat-line.tsx";
import { ConfirmButton } from "./confirm-button.tsx";
import { useNow } from "./use-now.ts";

export function SavedDrawer({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [autoSave, setAutoSaveState] = useState(isAutoSaveOn);
  const [chats, setChats] = useState<SavedChat[]>([]);
  const [reading, setReading] = useState<SavedChat | null>(null);
  const [selected, setSelected] = useState<Set<string> | null>(null);

  useEffect(() => {
    if (!open) return;
    setReading(null);
    setSelected(null);
    purgeChats()
      .then(listChats)
      .then(setChats, () => setChats([]));
  }, [open]);

  function toggleAutoSave(on: boolean): void {
    setAutoSave(on);
    setAutoSaveState(on);
  }

  function toggle(id: string): void {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  }

  async function remove(): Promise<void> {
    if (!selected || selected.size === 0) return;
    await deleteChats([...selected]);
    setChats(chats.filter(({ id }) => !selected.has(id)));
    setSelected(null);
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 sm:max-w-md">
        <SheetHeader className="border-b">
          <SheetTitle>{text.saved.title}</SheetTitle>
          <SheetDescription className="sr-only">
            {text.saved.autoSaveHint}
          </SheetDescription>
        </SheetHeader>
        {reading ? (
          <Reader chat={reading} onBack={() => setReading(null)} />
        ) : (
          <>
            <label
              htmlFor="auto-save"
              className="flex cursor-pointer items-start gap-3 border-b p-4"
            >
              <span className="flex flex-1 flex-col gap-1">
                <span className="font-semibold">{text.saved.autoSave}</span>
                <span className="text-sm text-muted-foreground">
                  {text.saved.autoSaveHint}
                </span>
              </span>
              <Switch
                id="auto-save"
                checked={autoSave}
                onCheckedChange={toggleAutoSave}
              />
            </label>
            {chats.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground">
                {text.saved.empty}
              </p>
            ) : (
              <>
                <div className="flex justify-end px-2 pt-2">
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setSelected(selected ? null : new Set());
                    }}
                  >
                    {selected ? text.saved.done : text.saved.select}
                  </Button>
                </div>
                <ul className="flex-1 overflow-y-auto">
                  {chats.map((chat) => (
                    <li key={chat.id}>
                      <ChatRow
                        chat={chat}
                        selected={selected?.has(chat.id)}
                        onClick={() =>
                          selected ? toggle(chat.id) : setReading(chat)
                        }
                      />
                    </li>
                  ))}
                </ul>
                {selected && (
                  <div className="flex gap-2 border-t p-3">
                    <Button
                      variant="secondary"
                      className="h-11 flex-1"
                      onClick={() => {
                        setSelected(new Set(chats.map(({ id }) => id)));
                      }}
                    >
                      {text.saved.selectAll}
                    </Button>
                    <ConfirmButton
                      // A new selection asks again.
                      key={[...selected].join()}
                      variant="destructive"
                      className="h-11 flex-1"
                      disabled={selected.size === 0}
                      label={text.saved.delete(selected.size)}
                      confirmLabel={text.saved.confirm}
                      onConfirm={remove}
                    />
                  </div>
                )}
              </>
            )}
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function ChatRow({
  chat,
  selected,
  onClick,
}: {
  chat: SavedChat;
  /** Undefined when not choosing. */
  selected: boolean | undefined;
  onClick: () => void;
}) {
  const first = chat.lines[0];
  const preview = first?.sticker
    ? STICKER_EMOJI[first.sticker]
    : (first?.text ?? "");
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-secondary"
    >
      {selected !== undefined && (
        <Checkbox checked={selected} tabIndex={-1} className="size-5" />
      )}
      <span aria-hidden className="text-2xl">
        {chat.partner ? AVATAR_EMOJI[chat.partner.avatar] : "💬"}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex justify-between gap-2">
          <span className="truncate font-semibold">
            {chat.partner?.nickname ?? text.chat.stranger}
          </span>
          <span className="shrink-0 text-sm text-muted-foreground">
            {new Date(chat.endedAt).toLocaleDateString("vi-VN")}
          </span>
        </span>
        <span className="truncate text-sm text-muted-foreground">
          {preview}
        </span>
      </span>
    </button>
  );
}

function Reader({ chat, onBack }: { chat: SavedChat; onBack: () => void }) {
  const now = useNow();
  const ends = groupEnds(chat.lines);
  const bySeq = new Map(chat.lines.map((line, index) => [line.seq, index]));
  const asLine = (index: number) => {
    const line = chat.lines[index];
    return line && { ...line, id: String(index), status: "sent" as const };
  };
  return (
    <>
      <div className="flex items-center gap-2 border-b px-2 py-2">
        <Button
          variant="ghost"
          size="icon"
          aria-label={text.saved.back}
          onClick={onBack}
        >
          <ChevronLeft className="size-5" />
        </Button>
        <span className="font-semibold">
          {chat.partner?.nickname ?? text.chat.stranger}
        </span>
      </div>
      <div
        role="log"
        aria-label={text.chat.log}
        className="flex flex-1 flex-col gap-2 overflow-y-auto p-4"
      >
        {chat.lines.map((line, index) => (
          <Line
            // Saved lines never change, so their order is their identity.
            // biome-ignore lint/suspicious/noArrayIndexKey: see above
            key={index}
            line={{ ...line, id: String(index), status: "sent" }}
            quote={
              line.replyTo === undefined
                ? undefined
                : asLine(bySeq.get(line.replyTo) ?? -1)
            }
            picking={false}
            onPick={undefined}
            onReact={() => {}}
            now={ends[index] ? now : undefined}
          />
        ))}
      </div>
    </>
  );
}
