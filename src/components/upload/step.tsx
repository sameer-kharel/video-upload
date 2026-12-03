/** A numbered step heading on the upload screen. */
export function Step({ number, title, children }: { number: number; title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-3 flex items-center gap-2.5 font-semibold">
        <span className="grid size-7 place-items-center rounded-full bg-foreground text-xs font-semibold text-background tabular-nums">
          {number}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}
