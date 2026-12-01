"use client";

import { House, UploadCloud } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

/** "Home" is active on the dashboard and inside workspaces and files. */
export function isHomePath(pathname: string) {
  return pathname === "/" || pathname.startsWith("/w/") || pathname.startsWith("/videos/");
}

/** Desktop header links with the current page highlighted. */
export function NavLinks() {
  const pathname = usePathname();
  const links = [
    { href: "/", label: "Home", icon: House, active: isHomePath(pathname) },
    { href: "/upload", label: "Upload", icon: UploadCloud, active: pathname.startsWith("/upload") },
  ];
  return (
    <div className="hidden items-center gap-1 rounded-full border bg-muted/40 p-1 sm:flex">
      {links.map(({ href, label, icon: Icon, active }) => (
        <Link
          key={href}
          href={href}
          aria-current={active ? "page" : undefined}
          className={cn(
            "inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            active ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <Icon className="size-4" aria-hidden />
          {label}
        </Link>
      ))}
    </div>
  );
}
