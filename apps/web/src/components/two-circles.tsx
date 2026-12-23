import { cn } from "@/lib/utils.ts";

/** The mark: me and a stranger. They drift apart and back while searching. */
export function TwoCircles({
  className,
  seeking = false,
}: {
  className?: string;
  seeking?: boolean;
}) {
  return (
    <div aria-hidden className={cn("flex h-14", className)}>
      <div
        className={cn(
          "aspect-square h-full rounded-full bg-primary",
          seeking && "motion-safe:animate-seek-left",
        )}
      />
      <div
        className={cn(
          "-ml-5 aspect-square h-full rounded-full bg-stranger-mark/90",
          seeking && "motion-safe:animate-seek-right",
        )}
      />
    </div>
  );
}
