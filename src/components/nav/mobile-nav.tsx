"use client";

import { House, Plus, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { isHomePath } from "./nav-links";

/** App-style bottom bar on phones, with a raised Upload button in the middle. */
export function MobileNav() {
  const pathname = usePathname();
  const homeActive = isHomePath(pathname);
  const accountActive = pathname.startsWith("/account");
  const uploadActive = pathname.startsWith("/upload");

  const side = (active: boolean) =>
    cn(
      "flex flex-col items-center justify-center gap-0.5 py-2 text-[0.7rem] font-medium transition-colors outline-none focus-visible:text-foreground",
      active ? "text-primary" : "text-muted-foreground",
    );

  return (
    <nav
      aria-label="Main"
      className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t bg-background/90 backdrop-blur-xl sm:hidden"
    >
      <ul className="mx-auto grid max-w-md grid-cols-3 items-end px-6">
        <li>
          <Link href="/" aria-current={homeActive ? "page" : undefined} className={side(homeActive)}>
            <House className="size-5" aria-hidden />
            Home
          </Link>
        </li>
        <li className="flex justify-center">
          <Link
            href="/upload"
            aria-label="Upload a file"
            aria-current={uploadActive ? "page" : undefined}
            className="bg-brand -mt-6 grid size-14 place-items-center rounded-full text-white shadow-lg shadow-primary/30 ring-4 ring-background transition-transform outline-none active:scale-95 focus-visible:ring-ring"
          >
            <Plus className="size-6" aria-hidden />
          </Link>
        </li>
        <li>
          <Link href="/account" aria-current={accountActive ? "page" : undefined} className={side(accountActive)}>
            <UserRound className="size-5" aria-hidden />
            Account
          </Link>
        </li>
      </ul>
    </nav>
  );
}
