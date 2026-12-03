import { ArrowUpRight, Globe, Lock } from "lucide-react";
import Link from "next/link";
import { AvatarStack } from "@/components/avatar";
import { formatBytes, pluralize } from "@/lib/format";
import { gradientFor, initials } from "@/lib/palette";
import { cn } from "@/lib/utils";
import type { WorkspaceSummary } from "@/lib/workspaces";

/** A workspace's own color mark: a lock for Personal, initials otherwise. */
export function WorkspaceMark({
  id,
  name,
  isPersonal,
  className,
}: {
  id: string;
  name: string;
  isPersonal: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid shrink-0 place-items-center rounded-2xl bg-gradient-to-br font-semibold text-white shadow-md",
        isPersonal ? "from-slate-700 to-slate-900 dark:from-slate-600 dark:to-slate-800" : gradientFor(id),
        className,
      )}
    >
      {isPersonal ? <Lock className="size-1/3" /> : initials(name)}
    </span>
  );
}

export function WorkspaceCard({ workspace }: { workspace: WorkspaceSummary }) {
  return (
    <Link
      href={`/w/${workspace.id}`}
      className="group relative flex h-full flex-col gap-4 overflow-hidden rounded-2xl border bg-card p-5 shadow-xs transition-all duration-300 outline-none hover:-translate-y-0.5 hover:shadow-lg hover:shadow-primary/5 focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <div className="flex items-start justify-between gap-3">
        <WorkspaceMark id={workspace.id} name={workspace.name} isPersonal={workspace.isPersonal} className="size-12 text-base" />
        <ArrowUpRight
          className="size-5 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground"
          aria-hidden
        />
      </div>
      <div className="min-w-0">
        <p className="flex items-center gap-2">
          <span className="truncate text-base font-semibold tracking-tight">{workspace.name}</span>
          {workspace.isPersonal ? (
            <span className="rounded-full bg-muted px-2 py-0.5 text-[0.7rem] font-medium text-muted-foreground">Private</span>
          ) : workspace.role === "owner" ? (
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[0.7rem] font-medium text-primary">Owner</span>
          ) : null}
          {workspace.hasPublicLink ? (
            <Globe className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-label="Photos shared with a public link" />
          ) : null}
        </p>
        <p className="mt-0.5 truncate text-sm text-muted-foreground">
          {pluralize(workspace.fileCount, "file")} · {formatBytes(workspace.totalBytes)}
        </p>
      </div>
      <div className="mt-auto flex items-center justify-between gap-2 border-t pt-4">
        {workspace.isPersonal ? (
          <span className="text-sm text-muted-foreground">Only you</span>
        ) : (
          <>
            <AvatarStack names={workspace.memberNames} total={workspace.memberCount} />
            <span className="text-sm text-muted-foreground">{pluralize(workspace.memberCount, "member")}</span>
          </>
        )}
      </div>
    </Link>
  );
}
