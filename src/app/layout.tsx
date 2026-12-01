import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import { Suspense } from "react";
import { SiteBottomNav, SiteHeader } from "@/components/site-header";
import { Toaster } from "@/components/ui/sonner";
import { APP_NAME, APP_TAGLINE } from "@/lib/config";
import { cn } from "@/lib/utils";
import "./globals.css";

const geist = Geist({ subsets: ["latin"], variable: "--font-sans" });

export const metadata: Metadata = {
  title: { default: `${APP_NAME} · ${APP_TAGLINE}`, template: `%s · ${APP_NAME}` },
  description: "Private workspaces for sharing videos, photos, music and any other file with the people you choose.",
};

export const viewport: Viewport = {
  // Lets the phone bottom bar sit above the home indicator.
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={cn("font-sans antialiased", geist.variable)}>
      <body className="relative flex min-h-dvh flex-col">
        {/* A soft brand glow at the top of every page. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[420px] bg-[radial-gradient(60%_60%_at_50%_0%,color-mix(in_oklch,var(--brand-via)_14%,transparent),transparent)]"
        />
        <a
          href="#main"
          className="sr-only rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50"
        >
          Skip to content
        </a>
        <SiteHeader />
        {/* Extra bottom space on phones for the bottom navigation bar. */}
        <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 pt-6 pb-28 sm:px-6 sm:pt-10 sm:pb-16">
          {children}
        </main>
        <footer className="hidden border-t border-border/60 sm:block">
          <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-6 py-6 text-sm text-muted-foreground">
            <span>
              <span className="font-medium text-foreground">{APP_NAME}</span> · Private workspaces for sharing files
            </span>
            <span>Made for the people you trust</span>
          </div>
        </footer>
        <Suspense fallback={null}>
          <SiteBottomNav />
        </Suspense>
        <Toaster position="top-center" richColors closeButton />
      </body>
    </html>
  );
}
