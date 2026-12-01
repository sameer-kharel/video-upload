"use client";

import { RotateCw, TriangleAlert } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto flex max-w-md flex-col items-center py-16 text-center sm:py-24">
      <span className="grid size-20 place-items-center rounded-3xl border bg-card shadow-lg">
        <TriangleAlert className="size-9 text-destructive" aria-hidden />
      </span>
      <h1 className="mt-6 text-3xl font-semibold tracking-tight">Something went wrong</h1>
      <p className="mt-2 text-pretty text-muted-foreground">
        This page couldn&apos;t load. It&apos;s usually temporary, so try again in a moment.
      </p>
      <Button size="lg" className="mt-8 h-11 rounded-full px-6" onClick={() => retry()}>
        <RotateCw aria-hidden />
        Try again
      </Button>
    </div>
  );
}
