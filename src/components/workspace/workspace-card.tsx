import { ChevronRight, Lock, Users } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { pluralize } from "@/lib/format";
import type { WorkspaceSummary } from "@/lib/workspaces";

export function WorkspaceCard({ workspace }: { workspace: WorkspaceSummary }) {
  const Icon = workspace.isPersonal ? Lock : Users;
  const who = workspace.isPersonal
    ? "Only you"
    : `${pluralize(workspace.memberCount, "member")} · ${workspace.role === "owner" ? "you own it" : `by ${workspace.ownerName}`}`;

  return (
    <Link
      href={`/w/${workspace.id}`}
      className="group flex items-center gap-4 rounded-xl border bg-card p-4 transition-shadow outline-none hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
        <Icon className="size-5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate font-medium">{workspace.name}</span>
          {workspace.isPersonal ? <Badge variant="secondary">Private</Badge> : null}
        </span>
        <span className="block truncate text-sm text-muted-foreground">
          {who} · {pluralize(workspace.fileCount, "file")}
        </span>
      </span>
      <ChevronRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
    </Link>
  );
}
