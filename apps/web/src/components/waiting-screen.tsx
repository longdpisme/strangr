import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button.tsx";
import { text } from "../vi.ts";
import { TwoCircles } from "./two-circles.tsx";

const SLOW_AFTER_MS = 4_000;
/** When the server starts to relax the match (docs/spec-profile.md). */
const WIDEN_AFTER_MS = 10_000;
/** When to suggest dropping the gender filter (docs/decision-0006). */
const FEW_AFTER_MS = 30_000;

export function WaitingScreen({
  online,
  limited,
  filtering,
  onMeetAnyone,
  onCancel,
}: {
  online: boolean;
  limited: boolean;
  /** Only people of one gender will do. */
  filtering: boolean;
  onMeetAnyone: () => void;
  onCancel: () => void;
}) {
  const [slow, setSlow] = useState(false);
  const [widened, setWidened] = useState(false);
  const [few, setFew] = useState(false);

  useEffect(() => {
    if (!online || !filtering) return;
    const timer = setTimeout(() => setFew(true), FEW_AFTER_MS);
    return () => {
      clearTimeout(timer);
      setFew(false);
    };
  }, [online, filtering]);

  useEffect(() => {
    if (!online) return;
    const timer = setTimeout(() => setWidened(true), WIDEN_AFTER_MS);
    return () => {
      clearTimeout(timer);
      setWidened(false);
    };
  }, [online]);

  useEffect(() => {
    if (online) return;
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [online]);

  function status(): string {
    if (!online) return slow ? text.waiting.slow : text.waiting.connecting;
    return limited ? text.waiting.limited : text.waiting.title;
  }

  return (
    <div className="flex flex-1 flex-col p-6">
      <div className="my-auto flex flex-col items-center gap-8 text-center">
        <TwoCircles seeking />
        <p role="status" className="text-lg font-semibold text-balance">
          {status()}
        </p>
        {online && !limited && (
          <p className="-mt-6 text-muted-foreground">
            {widened ? text.waiting.widening : text.waiting.fitting}
          </p>
        )}
        {online && few && (
          <div className="flex flex-col items-center gap-3">
            <p className="text-sm text-muted-foreground">{text.waiting.few}</p>
            <Button variant="outline" onClick={onMeetAnyone}>
              {text.waiting.meetAnyone}
            </Button>
          </div>
        )}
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
