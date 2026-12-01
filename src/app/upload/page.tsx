import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { UploadFormSkeleton } from "@/components/skeletons";
import { UploadForm } from "@/components/upload-form";
import { getUploadLimits } from "@/lib/env";
import { getCurrentUser } from "@/lib/session";
import { listMyWorkspaces } from "@/lib/workspaces";

export const metadata: Metadata = { title: "Upload a file" };

export default function UploadPage({ searchParams }: PageProps<"/upload">) {
  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-8">
        <h1 className="text-3xl font-semibold tracking-tight">Upload a file</h1>
        <p className="mt-1.5 text-pretty text-muted-foreground">
          Videos, photos, songs, PDFs: any file. Choose who can see it, and only they can download it.
        </p>
      </div>
      <Suspense fallback={<UploadFormSkeleton />}>
        <UploadGate searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function UploadGate({ searchParams }: { searchParams: PageProps<"/upload">["searchParams"] }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/upload");
  const [{ w }, workspaces] = await Promise.all([searchParams, listMyWorkspaces(user.id)]);
  const requested = typeof w === "string" ? w : undefined;
  const defaultWorkspace = workspaces.find((workspace) => workspace.id === requested) ?? workspaces[0];
  const { maxUploadBytes, maxUploadMb } = getUploadLimits();
  return (
    <UploadForm
      workspaces={workspaces.map(({ id, name, isPersonal, memberCount }) => ({ id, name, isPersonal, memberCount }))}
      defaultWorkspaceId={defaultWorkspace.id}
      maxUploadBytes={maxUploadBytes}
      maxUploadMb={maxUploadMb}
    />
  );
}
