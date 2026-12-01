import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AccountForm } from "@/components/account/account-form";
import { Skeleton } from "@/components/ui/skeleton";
import { getCurrentUser } from "@/lib/session";

export const metadata: Metadata = { title: "Account" };

export default function AccountPage() {
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="text-2xl font-semibold tracking-tight">Account</h1>
      <p className="mt-1 text-muted-foreground">How other people see you, and how they can add you to a workspace.</p>
      <Suspense fallback={<Skeleton className="mt-8 h-72 rounded-2xl" />}>
        <Account />
      </Suspense>
    </div>
  );
}

async function Account() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/account");
  return <AccountForm name={user.name} username={user.username} email={user.email} />;
}
