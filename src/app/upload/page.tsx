import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { UploadFormSkeleton } from "@/components/skeletons";
import { UploadForm } from "@/components/upload-form";
import { getUploadLimits } from "@/lib/env";
import { getCurrentUser } from "@/lib/session";
import { listMyWorkspaces } from "@/lib/workspaces";

export const metadata: Metadata = { title: "Upload" };

export default function UploadPage({ searchParams }: PageProps<"/upload">) {
  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-8">
        <h1 className="text-3xl font-semibold tracking-tight">Upload</h1>
        <p className="mt-1.5 text-pretty text-muted-foreground">
          One file, many files or a whole folder: videos, photos, songs, PDFs, anything. Choose who can see them, and only they can download them.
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
  const { maxUploadBytes, maxUploadMb, maxFilesAtOnce } = getUploadLimits();
  return (
    <UploadForm
      workspaces={workspaces.map(({ id, name, isPersonal, memberCount, hasPublicLink }) => ({ id, name, isPersonal, memberCount, hasPublicLink }))}
      defaultWorkspaceId={defaultWorkspace.id}
      preselected={Boolean(requested && workspaces.some((workspace) => workspace.id === requested))}
      maxUploadBytes={maxUploadBytes}
      maxUploadMb={maxUploadMb}
      maxFilesAtOnce={maxFilesAtOnce}
    />
  );
}
