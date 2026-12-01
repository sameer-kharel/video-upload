"use client";

import { Loader2, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { readError } from "@/lib/transfer";

/** Shown to the uploader and the workspace owner. Deleting removes the file for everyone. */
export function DeleteFileButton({ fileId, title, shared }: { fileId: string; title: string; shared: boolean }) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);

  async function onDelete() {
    const question = shared
      ? `Delete “${title}”? It will be removed for everyone in this workspace. This can't be undone.`
      : `Delete “${title}”? This can't be undone.`;
    if (!window.confirm(question)) return;

    setDeleting(true);
    try {
      const response = await fetch(`/api/videos/${fileId}`, { method: "DELETE" });
      if (!response.ok) {
        toast.error(await readError(response));
        setDeleting(false);
        return;
      }
      const { workspaceId } = (await response.json()) as { workspaceId: string };
      toast.success("File deleted.");
      router.replace(`/w/${workspaceId}`);
      router.refresh();
    } catch {
      toast.error("Couldn't delete right now. Check your connection and try again.");
      setDeleting(false);
    }
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={onDelete}
      disabled={deleting}
      className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
    >
      {deleting ? <Loader2 className="animate-spin" aria-hidden /> : <Trash2 aria-hidden />}
      {deleting ? "Deleting…" : "Delete file"}
    </Button>
  );
}
