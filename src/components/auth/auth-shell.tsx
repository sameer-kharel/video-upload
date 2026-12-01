import { Film, FileText, Image as ImageIcon, Link2, ShieldCheck, Zap } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const POINTS = [
  { icon: ShieldCheck, text: "Files are visible only to the people in a workspace" },
  { icon: Link2, text: "Invite friends by username, email or a link" },
  { icon: Zap, text: "Fast uploads and downloads with live progress" },
];

/** Login/sign-up layout: a colorful panel on large screens, the form everywhere. */
export function AuthShell({
  title,
  description,
  footer,
  children,
}: {
  title: string;
  description: string;
  footer: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="grid items-stretch gap-10 lg:min-h-[640px] lg:grid-cols-2">
      <aside className="bg-brand relative hidden overflow-hidden rounded-[2rem] p-10 text-white shadow-2xl shadow-primary/20 lg:flex lg:flex-col lg:justify-between">
        <div className="pointer-events-none absolute -top-20 -right-20 size-80 rounded-full bg-white/10 blur-2xl" aria-hidden />
        <div className="pointer-events-none absolute -bottom-24 -left-10 size-72 rounded-full bg-black/10 blur-2xl" aria-hidden />

        <div className="relative">
          <h2 className="max-w-sm text-3xl leading-tight font-semibold tracking-tight text-balance">
            Your files, shared only with your people.
          </h2>
          <ul className="mt-8 space-y-4">
            {POINTS.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3 text-white/90">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/15 ring-1 ring-white/20">
                  <Icon className="size-4" aria-hidden />
                </span>
                {text}
              </li>
            ))}
          </ul>
        </div>

        {/* A little stack of "file cards", for flavor. */}
        <div className="relative mt-10 h-40" aria-hidden>
          {[
            { icon: Film, label: "Wedding highlights.mp4", meta: "Video · 4:32", pos: "left-0 top-6 -rotate-6" },
            { icon: ImageIcon, label: "Trip photos.jpg", meta: "Photo · 3.1 MB", pos: "left-28 top-0 rotate-3" },
            { icon: FileText, label: "Recipes.pdf", meta: "PDF · 820 KB", pos: "left-56 top-10 -rotate-2" },
          ].map(({ icon: Icon, label, meta, pos }) => (
            <div
              key={label}
              className={cn(
                "absolute w-48 rounded-2xl bg-white/15 p-3 shadow-xl ring-1 ring-white/25 backdrop-blur-md",
                pos,
              )}
            >
              <span className="grid size-9 place-items-center rounded-xl bg-white/20">
                <Icon className="size-4" />
              </span>
              <p className="mt-2 truncate text-sm font-medium">{label}</p>
              <p className="text-xs text-white/75">{meta}</p>
            </div>
          ))}
        </div>
      </aside>

      <div className="flex flex-col justify-center py-2 sm:py-6">
        <div className="mx-auto w-full max-w-sm">
          <div className="text-center lg:text-left">
            <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
            <p className="mt-2 text-pretty text-muted-foreground">{description}</p>
          </div>
          <div className="mt-8 rounded-3xl border bg-card p-6 shadow-sm sm:p-7">{children}</div>
          <p className="mt-6 text-center text-sm text-muted-foreground lg:text-left">{footer}</p>
        </div>
      </div>
    </div>
  );
}
