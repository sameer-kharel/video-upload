import { ArrowLeft, Lock, Users } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";

/** Breadcrumb + workspace name + who can see it. Shared by the workspace and members pages. */
export function WorkspaceHeader({
  name,
  isPersonal,
  role,
  memberCount,
  actions,
  back = { href: "/", label: "Workspaces" },
}: {
  name: string;
  isPersonal: boolean;
  role: "owner" | "member";
  memberCount: number;
  actions?: ReactNode;
  back?: { href: string; label: string };
}) {
  const Icon = isPersonal ? Lock : Users;
  return (
    <div>
      <Link
        href={back.href}
        className="inline-flex items-center gap-1.5 rounded-md text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {back.label}
      </Link>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <Icon className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
              <span className="truncate">{name}</span>
              <Badge variant="secondary">{isPersonal ? "Private" : role === "owner" ? "Owner" : "Member"}</Badge>
            </h1>
            <p className="text-sm text-muted-foreground">
              {isPersonal
                ? "Only you can see files here."
                : memberCount === 1
                  ? "Only you so far. Invite people to share files with them."
                  : `${memberCount} members can see and download the files here.`}
            </p>
          </div>
        </div>
        {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
      </div>
    </div>
  );
}
