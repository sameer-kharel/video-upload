import { Link2Off, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { JoinButton } from "@/components/workspace/join-button";
import { pluralize } from "@/lib/format";
import { getCurrentUser } from "@/lib/session";
import { cn } from "@/lib/utils";
import { getInvite, getMembership } from "@/lib/workspaces";

export const metadata: Metadata = { title: "Join a workspace" };

export default function JoinPage({ params }: PageProps<"/join/[code]">) {
  return (
    <div className="mx-auto max-w-md py-6 sm:py-12">
      <Suspense fallback={<Skeleton className="h-64 rounded-2xl" />}>
        <Invite params={params} />
      </Suspense>
    </div>
  );
}

async function Invite({ params }: { params: PageProps<"/join/[code]">["params"] }) {
  const { code } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/join/${code}`)}`);

  const invite = await getInvite(code);
  if (!invite) {
    return (
      <div className="flex flex-col items-center rounded-2xl border bg-card px-6 py-10 text-center">
        <span className="grid size-12 place-items-center rounded-full bg-muted">
          <Link2Off className="size-6 text-muted-foreground" aria-hidden />
        </span>
        <h1 className="mt-4 text-xl font-semibold">This invite link doesn&apos;t work</h1>
        <p className="mt-1 text-pretty text-muted-foreground">
          It may have been replaced with a new one. Ask the person who sent it for a fresh link.
        </p>
        <Link href="/" className={cn(buttonVariants({ variant: "outline" }), "mt-6")}>
          Go to your workspaces
        </Link>
      </div>
    );
  }

  const alreadyMember = (await getMembership(user.id, invite.id)) !== null;
  return (
    <div className="flex flex-col items-center rounded-2xl border bg-card px-6 py-10 text-center shadow-sm">
      <span className="grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary">
        <Users className="size-7" aria-hidden />
      </span>
      <p className="mt-5 text-sm text-muted-foreground">{invite.ownerName} invited you to join</p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">{invite.name}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{pluralize(invite.memberCount, "member")}</p>
      <p className="mt-4 text-pretty text-muted-foreground">
        Members can see, upload and download every file in this workspace.
      </p>
      {alreadyMember ? (
        <Link href={`/w/${invite.id}`} className={cn(buttonVariants({ size: "lg" }), "mt-7 h-11 px-6 text-base")}>
          You&apos;re already in. Open it
        </Link>
      ) : (
        <JoinButton code={code} />
      )}
    </div>
  );
}
