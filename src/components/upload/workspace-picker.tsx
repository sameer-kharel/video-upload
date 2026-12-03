"use client";

import { Check, FolderPlus, Lock, Users } from "lucide-react";
import { gradientFor } from "@/lib/palette";
import { cn } from "@/lib/utils";

export type UploadWorkspace = { id: string; name: string; isPersonal: boolean; memberCount: number; hasPublicLink: boolean };

/** Value of the "new workspace" option. */
export const NEW_WORKSPACE = "new";

/** Who will see what's being uploaded, in one or two sentences. */
export function audience(
  workspace: UploadWorkspace | undefined,
  { total, photos }: { total: number; photos: number },
): string {
  if (!workspace) return "";
  const them = total === 1 ? "it" : "them";
  if (workspace.isPersonal) return `Only you will see ${them}.`;
  const members =
    workspace.memberCount === 1
      ? `Only you are in ${workspace.name} so far. Invite people from its Members page.`
      : `All ${workspace.memberCount} members of ${workspace.name} will see ${them}.`;
  if (!workspace.hasPublicLink) return members;
  if (photos === 0) return `${members} (${workspace.name} has a public link, but it only shows photos.)`;
  const which = total === 1 ? "this photo" : photos === 1 ? "the photo" : `the ${photos} photos`;
  return `${members} ${workspace.name} has a public link, so anyone with that link will see ${which} too.`;
}

/** Radio cards: the user's workspaces, plus an optional "new workspace" card. */
export function WorkspacePicker({
  workspaces,
  value,
  onChange,
  newWorkspaceName,
}: {
  workspaces: UploadWorkspace[];
  value: string;
  onChange: (value: string) => void;
  /** When set, offers to create a workspace with this name (for an uploaded folder). */
  newWorkspaceName?: string | null;
}) {
  return (
    <fieldset>
      <legend className="sr-only">Share with</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {newWorkspaceName ? (
          <Card
            selected={value === NEW_WORKSPACE}
            onSelect={() => onChange(NEW_WORKSPACE)}
            value={NEW_WORKSPACE}
            mark={
              <span className="grid size-10 shrink-0 place-items-center rounded-xl border-2 border-dashed border-primary/50 text-primary" aria-hidden>
                <FolderPlus className="size-4" />
              </span>
            }
            title={`New: ${newWorkspaceName}`}
            subtitle="A new workspace for this folder"
          />
        ) : null}
        {workspaces.map((w) => (
          <Card
            key={w.id}
            selected={w.id === value}
            onSelect={() => onChange(w.id)}
            value={w.id}
            mark={
              <span
                className={cn(
                  "grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-sm font-semibold text-white",
                  w.isPersonal ? "from-slate-700 to-slate-900 dark:from-slate-600 dark:to-slate-800" : gradientFor(w.id),
                )}
                aria-hidden
              >
                {w.isPersonal ? <Lock className="size-4" /> : <Users className="size-4" />}
              </span>
            }
            title={w.isPersonal ? "Personal" : w.name}
            subtitle={w.isPersonal ? "Only you" : `${w.memberCount} ${w.memberCount === 1 ? "member" : "members"}`}
          />
        ))}
      </div>
    </fieldset>
  );
}

function Card({
  selected,
  onSelect,
  value,
  mark,
  title,
  subtitle,
}: {
  selected: boolean;
  onSelect: () => void;
  value: string;
  mark: React.ReactNode;
  title: string;
  subtitle: string;
}) {
  return (
    <label
      className={cn(
        "relative flex cursor-pointer items-center gap-3 rounded-2xl border bg-card p-3.5 transition-all has-[input:focus-visible]:ring-3 has-[input:focus-visible]:ring-ring/50",
        selected ? "border-primary bg-primary/5 shadow-sm ring-1 ring-primary" : "hover:border-foreground/20",
      )}
    >
      <input type="radio" name="workspace" value={value} checked={selected} onChange={onSelect} className="sr-only" />
      {mark}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{title}</span>
        <span className="block truncate text-xs text-muted-foreground">{subtitle}</span>
      </span>
      <span
        aria-hidden
        className={cn(
          "grid size-5 shrink-0 place-items-center rounded-full border",
          selected ? "border-primary bg-primary text-primary-foreground" : "border-input",
        )}
      >
        {selected ? <Check className="size-3" /> : null}
      </span>
    </label>
  );
}
