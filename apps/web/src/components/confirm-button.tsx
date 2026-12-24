import { type ComponentProps, useEffect, useState } from "react";
import { Button } from "@/components/ui/button.tsx";

/**
 * Acts on the second tap, for actions that are easy to hit by mistake. To
 * ask again after something changed, give it a new `key`.
 */
export function ConfirmButton({
  label,
  confirmLabel,
  onConfirm,
  variant = "secondary",
  timeoutMs,
  ...props
}: Omit<ComponentProps<typeof Button>, "onClick" | "children"> & {
  label: string;
  confirmLabel: string;
  onConfirm: () => void;
  /** Ask again after this long without the second tap. */
  timeoutMs?: number;
}) {
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (!confirming || timeoutMs === undefined) return;
    const timer = setTimeout(() => setConfirming(false), timeoutMs);
    return () => clearTimeout(timer);
  }, [confirming, timeoutMs]);

  return (
    <Button
      type="button"
      {...props}
      variant={confirming ? "destructive" : variant}
      onClick={() => (confirming ? onConfirm() : setConfirming(true))}
    >
      {confirming ? confirmLabel : label}
    </Button>
  );
}
