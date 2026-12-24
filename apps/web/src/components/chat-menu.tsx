import { EllipsisVertical } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button.tsx";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu.tsx";
import { isSoundOn, setSound } from "../alerts.ts";
import type { Chat } from "../chat.ts";
import type { ChatEndReason } from "../chat-core.ts";
import { text } from "../vi.ts";
import { ReportDialog } from "./report-dialog.tsx";

export function ChatMenu({
  chat,
  endReason,
}: {
  chat: Chat;
  endReason: ChatEndReason | null;
}) {
  const [reporting, setReporting] = useState(false);
  const [blockFailed, setBlockFailed] = useState(false);
  const [sound, setSoundState] = useState(isSoundOn);
  const canReport = endReason !== "reported";
  const canBlock = canReport && endReason !== "blocked";

  function block(): void {
    setBlockFailed(false);
    chat.block().catch(() => setBlockFailed(true));
  }

  return (
    <>
      {blockFailed && canBlock && (
        <p role="alert" className="text-sm text-destructive">
          {text.chat.blockFailed}
        </p>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            className="size-11"
            aria-label={text.chat.menu}
          >
            <EllipsisVertical className="size-5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="min-w-44 [&_[role=menuitem]]:min-h-11 [&_[role=menuitem]]:px-3 [&_[role=menuitem]]:text-base"
        >
          {canBlock && (
            <DropdownMenuItem onSelect={block}>
              {text.chat.block}
            </DropdownMenuItem>
          )}
          {canReport && (
            <>
              <DropdownMenuItem onSelect={() => setReporting(true)}>
                {text.report.open}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuCheckboxItem
            className="min-h-11 text-base"
            checked={sound}
            // Keep the menu open, so that the change shows.
            onSelect={(event) => event.preventDefault()}
            onCheckedChange={(on) => {
              setSound(on);
              setSoundState(on);
            }}
          >
            {text.chat.sound}
          </DropdownMenuCheckboxItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => chat.leave()}>
            {text.chat.leave}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ReportDialog
        open={reporting}
        onOpenChange={setReporting}
        onSubmit={(reason, note) => chat.report(reason, note)}
      />
    </>
  );
}
