import { Link2Off, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Avatar } from "@/components/avatar";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { JoinButton } from "@/components/workspace/join-button";
import { WorkspaceMark } from "@/components/workspace/workspace-card";
import { pluralize } from "@/lib/format";
import { gradientFor } from "@/lib/palette";
import { getCurrentUser } from "@/lib/session";
import { cn } from "@/lib/utils";
import { getInvite, getMembership } from "@/lib/workspaces";

export const metadata: Metadata = { title: "Join a workspace" };

export default function JoinPage({ params }: PageProps<"/join/[code]">) {
  return (
    <div className="mx-auto max-w-md py-4 sm:py-10">
      <Suspense fallback={<Skeleton className="h-96 rounded-3xl" />}>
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
      <div className="flex flex-col items-center rounded-3xl border bg-card px-6 py-12 text-center shadow-xs">
        <span className="grid size-14 place-items-center rounded-2xl bg-muted">
          <Link2Off className="size-7 text-muted-foreground" aria-hidden />
        </span>
        <h1 className="mt-5 text-xl font-semibold">This invite link doesn&apos;t work</h1>
        <p className="mt-1.5 text-pretty text-muted-foreground">
          It may have been replaced with a new one. Ask the person who sent it for a fresh link.
        </p>
        <Link href="/" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "mt-7 h-11 rounded-full px-6")}>
          Go to your workspaces
        </Link>
      </div>
    );
  }

  const alreadyMember = (await getMembership(user.id, invite.id)) !== null;
  return (
    <div className="relative overflow-hidden rounded-3xl border bg-card text-center shadow-xl shadow-primary/5">
      <div className={cn("h-28 bg-gradient-to-br opacity-90", gradientFor(invite.id))} aria-hidden />
      <div className="-mt-12 px-6 pb-10">
        <WorkspaceMark id={invite.id} name={invite.name} isPersonal={false} className="mx-auto size-24 text-3xl ring-[6px] ring-card" />
        <div className="mt-5 inline-flex items-center gap-2 rounded-full bg-muted px-3 py-1 text-sm">
          <Avatar name={invite.ownerName} size="xs" />
          <span className="text-muted-foreground">
            <span className="font-medium text-foreground">{invite.ownerName}</span> invited you to join
          </span>
        </div>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-balance">{invite.name}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{pluralize(invite.memberCount, "member")}</p>
        <p className="mx-auto mt-5 flex max-w-xs items-start justify-center gap-2 text-sm text-pretty text-muted-foreground">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
          Members can see, upload and download every file in this workspace. Nobody else can.
        </p>
        {alreadyMember ? (
          <Link href={`/w/${invite.id}`} className={cn(buttonVariants({ size: "lg" }), "mt-8 h-12 rounded-full px-8 text-base")}>
            You&apos;re already in. Open it
          </Link>
        ) : (
          <JoinButton code={code} />
        )}
      </div>
    </div>
  );
}
