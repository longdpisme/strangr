import type { ReactNode } from "react";
import { Button } from "@/components/ui/button.tsx";

export function Field({
  label,
  htmlFor,
  error,
  children,
}: {
  label: string;
  htmlFor?: string;
  error?: string | undefined;
  children: ReactNode;
}) {
  const Label = htmlFor ? "label" : "p";
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={htmlFor} className="text-sm font-semibold">
        {label}
      </Label>
      {children}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/** Round buttons that can be pressed, for picking from a short list. */
export function Chips<T extends string>({
  items,
  selected,
  label,
  onToggle,
}: {
  items: readonly T[];
  selected: readonly T[];
  label: (item: T) => string;
  onToggle: (item: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((item) => (
        <Button
          key={item}
          type="button"
          size="sm"
          variant={selected.includes(item) ? "default" : "outline"}
          aria-pressed={selected.includes(item)}
          className="h-9 rounded-full"
          onClick={() => onToggle(item)}
        >
          {label(item)}
        </Button>
      ))}
    </div>
  );
}
