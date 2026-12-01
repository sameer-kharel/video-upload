import { FileQuestion } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center py-16 text-center sm:py-24">
      <div className="relative">
        <div className="bg-brand absolute inset-0 -z-10 rounded-full opacity-25 blur-2xl" aria-hidden />
        <span className="grid size-20 place-items-center rounded-3xl border bg-card shadow-lg">
          <FileQuestion className="size-9 text-primary" aria-hidden />
        </span>
      </div>
      <p className="mt-6 text-sm font-semibold tracking-wide text-primary uppercase">404</p>
      <h1 className="mt-1 text-3xl font-semibold tracking-tight">We couldn&apos;t find that</h1>
      <p className="mt-2 text-pretty text-muted-foreground">
        It may have been removed, the link might be wrong, or it belongs to a workspace you&apos;re not in.
      </p>
      <Link href="/" className={cn(buttonVariants({ size: "lg" }), "mt-8 h-11 rounded-full px-6")}>
        Back to home
      </Link>
    </div>
  );
}
