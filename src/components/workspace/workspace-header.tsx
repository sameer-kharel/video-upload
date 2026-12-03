import { ArrowLeft, Globe } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { AvatarStack } from "@/components/avatar";
import { WorkspaceMark } from "@/components/workspace/workspace-card";
import { gradientFor } from "@/lib/palette";
import { cn } from "@/lib/utils";

/** The banner at the top of a workspace and its members page. */
export function WorkspaceHeader({
  id,
  name,
  isPersonal,
  role,
  memberNames,
  memberCount,
  actions,
  publicLink = false,
  back = { href: "/", label: "Home" },
}: {
  id: string;
  name: string;
  isPersonal: boolean;
  role: "owner" | "member";
  memberNames: string[];
  memberCount: number;
  actions?: ReactNode;
  /** Anyone with the workspace's public link can see its photos. */
  publicLink?: boolean;
  back?: { href: string; label: string };
}) {
  return (
    <div>
      <Link
        href={back.href}
        className="inline-flex items-center gap-1.5 rounded-md text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {back.label}
      </Link>
      <div className="relative mt-3 overflow-hidden rounded-3xl border bg-card shadow-xs">
        <div
          aria-hidden
          className={cn(
            "absolute inset-x-0 top-0 h-24 bg-gradient-to-r opacity-25 sm:h-28",
            isPersonal ? "from-slate-500 to-slate-300" : gradientFor(id),
          )}
        />
        <div className="relative flex flex-col gap-5 p-5 pt-12 sm:flex-row sm:items-end sm:justify-between sm:p-7 sm:pt-16">
          <div className="flex min-w-0 items-end gap-4">
            <WorkspaceMark
              id={id}
              name={name}
              isPersonal={isPersonal}
              className="size-16 text-xl ring-4 ring-card sm:size-20 sm:text-2xl"
            />
            <div className="min-w-0 pb-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-2xl font-semibold tracking-tight sm:text-3xl">{name}</h1>
                <span
                  className={cn(
                    "rounded-full px-2.5 py-0.5 text-xs font-medium",
                    isPersonal
                      ? "bg-muted text-muted-foreground"
                      : role === "owner"
                        ? "bg-primary/10 text-primary"
                        : "bg-muted text-muted-foreground",
                  )}
                >
                  {isPersonal ? "Private" : role === "owner" ? "Owner" : "Member"}
                </span>
                {publicLink ? (
                  <span
                    className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-400"
                    title="Anyone with the public link can see the photos here"
                  >
                    <Globe className="size-3" aria-hidden />
                    Public photos
                  </span>
                ) : null}
              </div>
              <div className="mt-1.5 flex items-center gap-2 text-sm text-muted-foreground">
                {isPersonal ? (
                  "Only you can see files here."
                ) : (
                  <>
                    <AvatarStack names={memberNames} total={memberCount} size="xs" max={5} />
                    <span>
                      {memberCount === 1
                        ? "Only you so far. Invite people to share."
                        : `${memberCount} members can see these files`}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>
          {actions ? <div className="flex flex-wrap gap-2 sm:flex-nowrap">{actions}</div> : null}
        </div>
      </div>
    </div>
  );
}
