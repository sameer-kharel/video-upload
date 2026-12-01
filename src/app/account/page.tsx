import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AccountForm } from "@/components/account/account-form";
import { Avatar } from "@/components/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { getCurrentUser } from "@/lib/session";

export const metadata: Metadata = { title: "Account" };

export default function AccountPage() {
  return (
    <div className="mx-auto max-w-xl">
      <Suspense
        fallback={
          <div className="space-y-6" aria-busy="true">
            <Skeleton className="h-40 rounded-3xl" />
            <Skeleton className="h-80 rounded-3xl" />
          </div>
        }
      >
        <Account />
      </Suspense>
    </div>
  );
}

async function Account() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/account");
  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-3xl border bg-card p-6 text-center shadow-xs sm:p-8">
        <div className="bg-brand absolute inset-x-0 top-0 h-20 opacity-20" aria-hidden />
        <Avatar name={user.name} size="xl" className="relative mx-auto ring-4 ring-card" />
        <h1 className="relative mt-4 text-2xl font-semibold tracking-tight">{user.name}</h1>
        <p className="relative text-muted-foreground">@{user.username}</p>
        <p className="relative mt-1 text-sm text-muted-foreground">{user.email}</p>
      </section>
      <div>
        <h2 className="mb-3 font-semibold">Profile</h2>
        <AccountForm name={user.name} username={user.username} email={user.email} />
      </div>
    </div>
  );
}
