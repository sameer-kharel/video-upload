import { Clapperboard, Upload } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { buttonVariants } from "@/components/ui/button";
import { UserMenu } from "@/components/user-menu";
import { APP_NAME } from "@/lib/config";
import { getCurrentUser } from "@/lib/session";
import { cn } from "@/lib/utils";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-4 px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5 rounded-lg font-semibold tracking-tight">
          <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">
            <Clapperboard className="size-4" aria-hidden />
          </span>
          {APP_NAME}
        </Link>
        <nav aria-label="Main" className="ml-auto flex items-center gap-1.5 sm:gap-2">
          {/* The session is read per request, so it streams in behind this boundary. */}
          <Suspense fallback={<div className="h-8 w-40 animate-pulse rounded-lg bg-muted" />}>
            <HeaderActions />
          </Suspense>
        </nav>
      </div>
    </header>
  );
}

async function HeaderActions() {
  const user = await getCurrentUser();

  if (!user) {
    return (
      <>
        <Link href="/login" className={buttonVariants({ variant: "ghost" })}>
          Log in
        </Link>
        <Link href="/signup" className={buttonVariants()}>
          Sign up
        </Link>
      </>
    );
  }

  return (
    <>
      <Link href="/" className={cn(buttonVariants({ variant: "ghost" }), "hidden sm:inline-flex")}>
        Workspaces
      </Link>
      <Link href="/upload" className={buttonVariants()}>
        <Upload aria-hidden />
        Upload
      </Link>
      <UserMenu name={user.name} username={user.username} />
    </>
  );
}
