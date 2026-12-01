"use client";

import { Loader2, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { readError } from "@/lib/transfer";

/**
 * A dashed "New workspace" tile in the workspace grid. Click it to type a name;
 * after creating, the members page opens so you can invite people right away.
 */
export function NewWorkspaceButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      setError("Give the workspace a name.");
      return;
    }
    setSaving(true);
    const response = await fetch("/api/workspaces", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name }),
    });
    if (!response.ok) {
      setSaving(false);
      setError(await readError(response));
      return;
    }
    const created = (await response.json()) as { id: string };
    router.push(`/w/${created.id}/members?new=1`);
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="group flex h-full min-h-48 w-full flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed p-5 text-center transition-colors outline-none hover:border-primary/50 hover:bg-primary/5 focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span className="grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary transition-transform group-hover:scale-110">
          <Plus className="size-6" aria-hidden />
        </span>
        <span>
          <span className="block font-semibold">New workspace</span>
          <span className="block text-sm text-muted-foreground">For family, friends or a team</span>
        </span>
      </button>
    );
  }

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className="flex h-full min-h-48 flex-col justify-center gap-3 rounded-2xl border-2 border-primary/40 bg-primary/5 p-5"
    >
      <p className="font-semibold">Name your workspace</p>
      <Input
        autoFocus
        aria-label="Workspace name"
        placeholder="e.g. Family, Football team"
        value={name}
        maxLength={60}
        className="h-10 bg-background"
        aria-invalid={error ? true : undefined}
        onChange={(event) => {
          setName(event.target.value);
          setError(null);
        }}
      />
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <div className="flex gap-2">
        <Button type="submit" size="lg" className="h-9 flex-1" disabled={saving}>
          {saving ? <Loader2 className="animate-spin" aria-hidden /> : null}
          Create
        </Button>
        <Button type="button" variant="ghost" size="lg" className="h-9" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
