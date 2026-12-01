import { gradientFor, initials } from "@/lib/palette";
import { cn } from "@/lib/utils";

const SIZES = {
  xs: "size-5 text-[0.55rem]",
  sm: "size-7 text-[0.65rem]",
  md: "size-9 text-xs",
  lg: "size-12 text-sm",
  xl: "size-20 text-2xl",
} as const;

/** A person's initials on their own color (picked from the name, so it matches everywhere). */
export function Avatar({
  name,
  seed,
  size = "md",
  className,
}: {
  name: string;
  seed?: string;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-grid shrink-0 place-items-center rounded-full bg-gradient-to-br font-semibold text-white shadow-sm",
        gradientFor(seed ?? name),
        SIZES[size],
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}

/** Overlapping avatars, with "+N" when there are more people. */
export function AvatarStack({
  names,
  total,
  size = "sm",
  max = 4,
}: {
  names: string[];
  total?: number;
  size?: keyof typeof SIZES;
  max?: number;
}) {
  const shown = names.slice(0, max);
  const extra = (total ?? names.length) - shown.length;
  return (
    <span className="flex items-center">
      <span className={cn("flex", size === "xs" || size === "sm" ? "-space-x-1" : "-space-x-2")}>
        {shown.map((name, i) => (
          <Avatar key={`${name}-${i}`} name={name} size={size} className="ring-2 ring-background" />
        ))}
      </span>
      {extra > 0 ? <span className="ml-1.5 text-xs font-medium text-muted-foreground">+{extra}</span> : null}
    </span>
  );
}
