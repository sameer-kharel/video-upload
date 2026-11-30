import { SearchX } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center py-16 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-muted">
        <SearchX className="size-6 text-muted-foreground" aria-hidden />
      </span>
      <h1 className="mt-4 text-2xl font-semibold tracking-tight">We couldn&apos;t find that</h1>
      <p className="mt-2 text-pretty text-muted-foreground">
        The video may still be uploading, or the link might be wrong.
      </p>
      <Link href="/" className={cn(buttonVariants(), "mt-6")}>
        Back to videos
      </Link>
    </div>
  );
}
