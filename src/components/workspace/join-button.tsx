"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { readError } from "@/lib/transfer";

export function JoinButton({ code }: { code: string }) {
  const router = useRouter();
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function join() {
    setJoining(true);
    setError(null);
    const response = await fetch(`/api/invites/${encodeURIComponent(code)}`, { method: "POST" });
    if (!response.ok) {
      setJoining(false);
      setError(await readError(response));
      return;
    }
    const { workspaceId } = (await response.json()) as { workspaceId: string };
    router.push(`/w/${workspaceId}`);
    router.refresh();
  }

  return (
    <div className="mt-8 flex flex-col items-center gap-2">
      <Button size="lg" className="bg-brand h-12 rounded-full px-10 text-base text-white shadow-lg shadow-primary/30 hover:opacity-95" onClick={join} disabled={joining}>
        {joining ? <Loader2 className="animate-spin" aria-hidden /> : null}
        Join workspace
      </Button>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
    </div>
  );
}
