"use client";

import { Dialog } from "@base-ui/react/dialog";
import { Switch } from "@base-ui/react/switch";
import { Check, Copy, ExternalLink, Globe, Images, Loader2, Lock, RefreshCw, Share2, Users, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { readError } from "@/lib/transfer";
import { cn } from "@/lib/utils";

type Props = {
  workspace: { id: string; name: string; isPersonal: boolean };
  isOwner: boolean;
  memberCount: number;
  photoCount: number;
  /** Secret part of the public link, or null when it's off. */
  publicCode: string | null;
  origin: string;
  className?: string;
};

const photos = (n: number) => (n === 1 ? "1 photo" : `${n.toLocaleString("en")} photos`);

/**
 * "Share" for a workspace, like sharing a folder in Google Drive: members see
 * everything; with the public link on, anyone with the link sees its photos.
 */
export function ShareDialog({ workspace, isOwner, memberCount, photoCount, publicCode, origin, className }: Props) {
  const router = useRouter();
  const [code, setCode] = useState(publicCode);
  const [busy, setBusy] = useState<"toggle" | "reset" | null>(null);
  const [copied, setCopied] = useState(false);
  const url = code ? `${origin}/s/${code}` : null;
  const isOn = Boolean(code);

  async function call(method: "POST" | "DELETE", body?: unknown) {
    const response = await fetch(`/api/workspaces/${workspace.id}/public-link`, {
      method,
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) throw new Error(await readError(response));
    return ((await response.json()) as { code: string | null }).code;
  }

  async function toggle(next: boolean) {
    setBusy("toggle");
    try {
      setCode(await call(next ? "POST" : "DELETE"));
      toast.success(next ? "Public link is on. Copy it and send it to anyone." : "Public link is off. It no longer works.");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't change the link. Try again.");
    } finally {
      setBusy(null);
    }
  }

  async function reset() {
    if (!window.confirm("Make a new public link? The current link will stop working for everyone who has it.")) return;
    setBusy("reset");
    try {
      setCode(await call("POST", { reset: true }));
      toast.success("New public link ready. The old one no longer works.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't make a new link. Try again.");
    } finally {
      setBusy(null);
    }
  }

  async function copy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Couldn't copy. Select the link and copy it yourself.");
    }
  }

  return (
    <Dialog.Root>
      <Dialog.Trigger
        render={
          <Button
            variant="outline"
            size="lg"
            className={cn("h-10 rounded-full px-4", isOn && "border-emerald-500/40 text-emerald-700 dark:text-emerald-400", className)}
          />
        }
      >
        {isOn ? <Globe aria-hidden /> : <Share2 aria-hidden />}
        Share
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-[60] bg-black/50 backdrop-blur-sm transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Popup
          className={cn(
            "fixed z-[60] flex max-h-[calc(100dvh-2rem)] flex-col overflow-y-auto bg-popover text-popover-foreground shadow-2xl outline-none",
            "transition-all duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0",
            // Phone: a sheet from the bottom. Larger screens: a centered card.
            "inset-x-0 bottom-0 rounded-t-3xl border-t p-5 pb-[max(env(safe-area-inset-bottom),1.25rem)] data-[ending-style]:translate-y-8 data-[starting-style]:translate-y-8",
            "sm:inset-x-auto sm:bottom-auto sm:top-1/2 sm:left-1/2 sm:w-[calc(100%-2rem)] sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:border sm:p-6",
            "sm:data-[ending-style]:-translate-y-1/2 sm:data-[ending-style]:scale-95 sm:data-[starting-style]:-translate-y-1/2 sm:data-[starting-style]:scale-95",
          )}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <Dialog.Title className="truncate text-lg font-semibold">Share “{workspace.name}”</Dialog.Title>
              <Dialog.Description className="mt-0.5 text-sm text-pretty text-muted-foreground">
                {workspace.isPersonal
                  ? "Your Personal workspace is private."
                  : "Members see every file. A public link shows only the photos."}
              </Dialog.Description>
            </div>
            <Dialog.Close render={<Button variant="ghost" size="icon" className="-mt-1 -mr-2 rounded-full" />} aria-label="Close">
              <X aria-hidden />
            </Dialog.Close>
          </div>

          {workspace.isPersonal ? (
            <div className="mt-5 rounded-2xl bg-muted/60 p-4 text-sm text-pretty">
              <p className="flex items-center gap-2 font-medium">
                <Lock className="size-4" aria-hidden /> Only you can see files here
              </p>
              <p className="mt-1.5 text-muted-foreground">
                To share photos with a link, create a shared workspace from{" "}
                <Link href="/" className="font-medium text-foreground underline underline-offset-4">
                  Home
                </Link>
                , upload the photos there, then turn on its public link.
              </p>
            </div>
          ) : (
            <>
              {/* People */}
              <div className="mt-5 flex items-center gap-3 rounded-2xl border p-3.5">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                  <Users className="size-5" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{memberCount === 1 ? "Only you" : `${memberCount} members`}</p>
                  <p className="text-xs text-muted-foreground">Can see, upload and download every file</p>
                </div>
                <Link
                  href={`/w/${workspace.id}/members`}
                  className="shrink-0 rounded-full px-3 py-1.5 text-sm font-medium text-primary hover:bg-primary/10"
                >
                  {isOwner ? "Manage" : "View"}
                </Link>
              </div>

              {/* General access */}
              <h3 className="mt-5 text-sm font-semibold">General access</h3>
              <div className={cn("mt-2 rounded-2xl border p-3.5 transition-colors", isOn && "border-emerald-500/30 bg-emerald-500/5")}>
                <div className="flex items-center gap-3">
                  <span
                    className={cn(
                      "grid size-10 shrink-0 place-items-center rounded-full transition-colors",
                      isOn ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" : "bg-muted text-muted-foreground",
                    )}
                  >
                    {isOn ? <Globe className="size-5" aria-hidden /> : <Lock className="size-5" aria-hidden />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p id="public-link-label" className="text-sm font-medium">
                      {isOn ? "Anyone with the link" : "Only members"}
                    </p>
                    <p className="text-xs text-pretty text-muted-foreground">
                      {isOn
                        ? `Can see the ${photos(photoCount)} here. No account needed.`
                        : isOwner
                          ? "Turn on to share the photos with anyone."
                          : "Only the owner can turn on a public link."}
                    </p>
                  </div>
                  {isOwner ? (
                    busy === "toggle" ? (
                      <Loader2 className="size-5 animate-spin text-muted-foreground" aria-label="Saving" />
                    ) : (
                      <Switch.Root
                        checked={isOn}
                        onCheckedChange={(next) => void toggle(next)}
                        aria-labelledby="public-link-label"
                        className="relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full bg-input p-0.5 transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 data-[checked]:bg-emerald-500"
                      >
                        <Switch.Thumb className="size-5 rounded-full bg-white shadow-sm transition-transform data-[checked]:translate-x-5" />
                      </Switch.Root>
                    )
                  ) : null}
                </div>

                {url ? (
                  <div className="mt-3.5 space-y-2">
                    <div className="flex gap-2">
                      <Input
                        readOnly
                        value={url}
                        aria-label="Public link"
                        className="h-10 min-w-0 flex-1 font-mono text-xs"
                        onFocus={(event) => event.currentTarget.select()}
                      />
                      <Button size="lg" className="h-10 shrink-0 px-4" onClick={copy}>
                        {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
                        {copied ? "Copied" : "Copy"}
                      </Button>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <a
                        href={url}
                        target="_blank"
                        rel="noopener"
                        className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        <ExternalLink className="size-3.5" aria-hidden />
                        Open
                      </a>
                      {isOwner ? (
                        <button
                          type="button"
                          onClick={reset}
                          disabled={busy !== null}
                          className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
                        >
                          {busy === "reset" ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <RefreshCw className="size-3.5" aria-hidden />}
                          New link
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </div>

              <p className="mt-3 flex gap-2 text-xs text-pretty text-muted-foreground">
                <Images className="mt-px size-3.5 shrink-0" aria-hidden />
                Only photos are shared, including ones added later. Videos, music and documents stay private to members.
              </p>
            </>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
