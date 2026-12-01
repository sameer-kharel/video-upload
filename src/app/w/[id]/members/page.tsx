import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { MembersManager } from "@/components/workspace/members-manager";
import { WorkspaceHeader } from "@/components/workspace/workspace-header";
import { getCurrentUser } from "@/lib/session";
import { getMembership, listMembers } from "@/lib/workspaces";

export const metadata: Metadata = { title: "Members" };

export default function MembersPage({ params, searchParams }: PageProps<"/w/[id]/members">) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-4xl space-y-4" aria-busy="true">
          <Skeleton className="h-16" />
          <Skeleton className="h-40" />
          <Skeleton className="h-56" />
        </div>
      }
    >
      <Members params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Members({
  params,
  searchParams,
}: {
  params: PageProps<"/w/[id]/members">["params"];
  searchParams: PageProps<"/w/[id]/members">["searchParams"];
}) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/w/${id}/members`)}`);
  const workspace = await getMembership(user.id, id);
  if (!workspace) notFound();
  if (workspace.isPersonal) redirect(`/w/${id}`);

  const members = await listMembers(id);
  const { new: isNew } = await searchParams;

  // The invite link is only shown to the owner.
  let inviteUrl: string | null = null;
  if (workspace.role === "owner") {
    const h = await headers();
    const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
    const protocol = h.get("x-forwarded-proto") ?? (/^(localhost|127\.0\.0\.1)/.test(host) ? "http" : "https");
    inviteUrl = `${protocol}://${host}/join/${workspace.inviteCode}`;
  }

  return (
    <div className="mx-auto max-w-4xl">
      <WorkspaceHeader
        id={id}
        name={workspace.name}
        isPersonal={false}
        role={workspace.role}
        memberNames={members.map((m) => m.name)}
        memberCount={members.length}
        back={{ href: `/w/${id}`, label: `Back to ${workspace.name}` }}
      />
      <MembersManager
        workspace={{ id, name: workspace.name }}
        role={workspace.role}
        currentUserId={user.id}
        members={members.map((member) => ({ ...member, joinedAt: member.joinedAt.toISOString() }))}
        inviteUrl={inviteUrl}
        justCreated={isNew === "1"}
      />
    </div>
  );
}
