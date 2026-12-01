"use client";

import { Loader2, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { readError } from "@/lib/transfer";

/** "New workspace" → a small inline form. After creating, opens the members page to invite people. */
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
      <Button onClick={() => setOpen(true)}>
        <Plus aria-hidden />
        New workspace
      </Button>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex w-full flex-wrap items-start gap-2 sm:w-auto">
      <div className="min-w-0 flex-1 sm:w-64 sm:flex-none">
        <Input
          autoFocus
          aria-label="Workspace name"
          placeholder="e.g. Family, Football team"
          value={name}
          maxLength={60}
          className="h-9"
          aria-invalid={error ? true : undefined}
          onChange={(event) => {
            setName(event.target.value);
            setError(null);
          }}
        />
        {error ? <p className="mt-1 text-sm text-destructive">{error}</p> : null}
      </div>
      <Button type="submit" size="lg" disabled={saving}>
        {saving ? <Loader2 className="animate-spin" aria-hidden /> : null}
        Create
      </Button>
      <Button type="button" variant="ghost" size="lg" onClick={() => setOpen(false)}>
        Cancel
      </Button>
    </form>
  );
}
