"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

/**
 * Link between /login and /signup that keeps `?next=…`, so someone who opened an
 * invite link comes back to it after creating an account.
 */
export function AuthSwitchLink({ href, children }: { href: "/login" | "/signup"; children: ReactNode }) {
  const router = useRouter();
  return (
    <Link
      href={href}
      className="font-medium text-primary underline-offset-4 hover:underline"
      onClick={(event) => {
        if (!window.location.search) return;
        event.preventDefault();
        router.push(`${href}${window.location.search}`);
      }}
    >
      {children}
    </Link>
  );
}
