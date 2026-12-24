import {
  MAX_NOTE_LENGTH,
  REPORT_REASONS,
  type ReportReason,
} from "@strangr/server/protocol";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button.tsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog.tsx";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group.tsx";
import { Textarea } from "@/components/ui/textarea.tsx";
import { text } from "../vi.ts";

interface ReportFormProps {
  onSubmit: (reason: ReportReason, note: string) => Promise<void>;
  onClose: () => void;
}

export function ReportDialog({
  open,
  onOpenChange,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: ReportFormProps["onSubmit"];
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="max-h-[calc(var(--visible-height,100dvh)-2rem)] overflow-y-auto"
      >
        <DialogTitle>{text.report.title}</DialogTitle>
        <DialogDescription>{text.report.description}</DialogDescription>
        <ReportForm onSubmit={onSubmit} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function ReportForm({ onSubmit, onClose }: ReportFormProps) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState("");
  const [status, setStatus] = useState<"editing" | "sending" | "failed">(
    "editing",
  );

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!reason) return;
    setStatus("sending");
    try {
      await onSubmit(reason, note.trim());
      onClose();
    } catch {
      setStatus("failed");
    }
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={submit}>
      <RadioGroup
        aria-label={text.report.title}
        className="gap-0"
        value={reason}
        onValueChange={(value) => setReason(value as ReportReason)}
      >
        {REPORT_REASONS.map((value) => (
          <label
            key={value}
            htmlFor={`reason-${value}`}
            className="flex min-h-11 cursor-pointer items-center gap-3"
          >
            <RadioGroupItem id={`reason-${value}`} value={value} />
            {text.report.reasons[value]}
          </label>
        ))}
      </RadioGroup>
      <Textarea
        aria-label={text.report.note}
        placeholder={text.report.note}
        className="max-h-32 resize-none md:text-base"
        maxLength={MAX_NOTE_LENGTH}
        value={note}
        onChange={(event) => setNote(event.target.value)}
      />
      {status === "failed" && (
        <p role="alert" className="text-sm text-destructive">
          {text.report.failed}
        </p>
      )}
      <div className="flex gap-2">
        <Button
          type="button"
          variant="secondary"
          className="h-11 flex-1"
          onClick={onClose}
        >
          {text.report.cancel}
        </Button>
        <Button
          type="submit"
          className="h-11 flex-1"
          disabled={!reason || status === "sending"}
        >
          {text.report.submit}
        </Button>
      </div>
    </form>
  );
}
