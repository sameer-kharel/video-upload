import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { AuthSwitchLink } from "@/components/auth/auth-switch-link";
import { RedirectIfSignedIn } from "@/components/auth/redirect-if-signed-in";
import { SignupForm } from "@/components/auth/signup-form";

export const metadata: Metadata = { title: "Create an account" };

export default function SignupPage() {
  return (
    <AuthShell
      title="Create your account"
      description="It takes a few seconds. All you need is an email address."
      footer={
        <>
          Already have an account?{" "}
          <AuthSwitchLink href="/login">Log in</AuthSwitchLink>
        </>
      }
    >
      <SignupForm />
      <Suspense fallback={null}>
        <RedirectIfSignedIn />
      </Suspense>
    </AuthShell>
  );
}
