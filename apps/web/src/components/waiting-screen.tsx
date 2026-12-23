import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button.tsx";
import { text } from "../vi.ts";
import { TwoCircles } from "./two-circles.tsx";

const SLOW_AFTER_MS = 4_000;

export function WaitingScreen({
  online,
  onCancel,
}: {
  online: boolean;
  onCancel: () => void;
}) {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (online) return;
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [online]);

  const offlineText = slow ? text.waiting.slow : text.waiting.connecting;

  return (
    <div className="flex flex-1 flex-col p-6">
      <div className="my-auto flex flex-col items-center gap-8 text-center">
        <TwoCircles seeking />
        <p role="status" className="text-lg font-semibold text-balance">
          {online ? text.waiting.title : offlineText}
        </p>
      </div>
      <Button
        variant="secondary"
        className="h-12 w-full text-base"
        onClick={onCancel}
      >
        {text.waiting.cancel}
      </Button>
    </div>
  );
}
