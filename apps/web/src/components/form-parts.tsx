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

/** Round buttons where exactly one is chosen. */
export function Choice<T extends string>({
  items,
  value,
  label,
  name,
  onChange,
}: {
  items: readonly T[];
  value: T;
  label: (item: T) => string;
  /** Names the group for screen readers. */
  name: string;
  onChange: (item: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={name} className="flex flex-wrap gap-2">
      {items.map((item) => (
        <Button
          key={item}
          type="button"
          size="sm"
          role="radio"
          aria-checked={item === value}
          variant={item === value ? "default" : "outline"}
          className="h-9 rounded-full"
          onClick={() => onChange(item)}
        >
          {label(item)}
        </Button>
      ))}
    </div>
  );
}

/** A titled group of fields. */
export function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-5 rounded-xl border bg-card p-4">
      <h2 className="font-semibold">{title}</h2>
      {children}
    </section>
  );
}
