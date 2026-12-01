import { Clapperboard } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { MobileNav } from "@/components/nav/mobile-nav";
import { NavLinks } from "@/components/nav/nav-links";
import { buttonVariants } from "@/components/ui/button";
import { UserMenu } from "@/components/user-menu";
import { APP_NAME } from "@/lib/config";
import { getCurrentUser } from "@/lib/session";
import { cn } from "@/lib/utils";

export function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2.5 rounded-lg font-semibold tracking-tight outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
      <span className="bg-brand grid size-9 place-items-center rounded-xl text-white shadow-md shadow-primary/25">
        <Clapperboard className="size-[1.1rem]" aria-hidden />
      </span>
      <span className="text-lg">{APP_NAME}</span>
    </Link>
  );
}

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/75 backdrop-blur-xl">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-4 px-4 sm:px-6">
        <Logo />
        {/* The session is read per request, so it streams in behind this boundary. */}
        <Suspense fallback={<div className="ml-auto h-9 w-36 animate-pulse rounded-full bg-muted" />}>
          <HeaderActions />
        </Suspense>
      </div>
    </header>
  );
}

async function HeaderActions() {
  const user = await getCurrentUser();

  if (!user) {
    return (
      <nav aria-label="Account" className="ml-auto flex items-center gap-2">
        <Link href="/login" className={buttonVariants({ variant: "ghost" })}>
          Log in
        </Link>
        <Link href="/signup" className={cn(buttonVariants(), "bg-brand rounded-full px-4 text-white hover:opacity-90")}>
          Get started
        </Link>
      </nav>
    );
  }

  return (
    <nav aria-label="Main" className="ml-auto flex items-center gap-3">
      <NavLinks />
      <UserMenu name={user.name} username={user.username} />
    </nav>
  );
}

/**
 * The phone bottom bar, for signed-in people. Rendered outside the header on
 * purpose: the header's backdrop blur would make a fixed element inside it
 * position itself relative to the header instead of the screen.
 */
export async function SiteBottomNav() {
  const user = await getCurrentUser();
  return user ? <MobileNav /> : null;
}
