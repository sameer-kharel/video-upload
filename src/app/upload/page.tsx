import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { UploadFormSkeleton } from "@/components/skeletons";
import { UploadForm } from "@/components/upload-form";
import { getUploadLimits } from "@/lib/env";
import { getCurrentUser } from "@/lib/session";

export const metadata: Metadata = { title: "Upload a video" };

export default function UploadPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight">Upload a video</h1>
        <p className="mt-1 text-pretty text-muted-foreground">
          It&apos;s stored in your group&apos;s private Telegram storage and listed for everyone who&apos;s signed in.
        </p>
      </div>
      <Suspense fallback={<UploadFormSkeleton />}>
        <UploadGate />
      </Suspense>
    </div>
  );
}

async function UploadGate() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/upload");
  const { maxUploadBytes, maxUploadMb } = getUploadLimits();
  return <UploadForm maxUploadBytes={maxUploadBytes} maxUploadMb={maxUploadMb} />;
}
