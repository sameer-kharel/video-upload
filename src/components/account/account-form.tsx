"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { describeAuthError, USERNAME_PATTERN } from "@/components/auth/auth-errors";
import { FormField } from "@/components/auth/form-field";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";

export function AccountForm({ name, username, email }: { name: string; username: string; email: string }) {
  const router = useRouter();
  const [fields, setFields] = useState({ name, username });
  const [errors, setErrors] = useState<{ name?: string; username?: string }>({});
  const [saving, setSaving] = useState(false);
  const changed = fields.name.trim() !== name || fields.username.trim() !== username;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found: typeof errors = {};
    if (!fields.name.trim()) found.name = "Tell us what to call you.";
    if (!USERNAME_PATTERN.test(fields.username.trim())) {
      found.username = "Use 3–30 letters, numbers, dots or underscores.";
    }
    setErrors(found);
    if (found.name || found.username) return;

    setSaving(true);
    const update: { name?: string; username?: string; displayUsername?: string } = {};
    if (fields.name.trim() !== name) update.name = fields.name.trim();
    if (fields.username.trim() !== username) {
      // username is the lowercase handle used for lookups; displayUsername keeps your capitals.
      update.username = fields.username.trim();
      update.displayUsername = fields.username.trim();
    }
    const { error } = await authClient.updateUser(update);
    setSaving(false);
    if (error) {
      const message = describeAuthError(error);
      if (error.code?.includes("USERNAME")) setErrors({ username: message });
      else toast.error(message);
      return;
    }
    toast.success("Saved.");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4 rounded-3xl border bg-card p-6 shadow-xs sm:p-7">
      <FormField
        id="account-name"
        label="Display name"
        value={fields.name}
        onChange={(event) => setFields((current) => ({ ...current, name: event.target.value }))}
        error={errors.name}
        hint="Shown next to the files you upload."
      />
      <FormField
        id="account-username"
        label="Username"
        value={fields.username}
        autoCapitalize="none"
        autoComplete="username"
        spellCheck={false}
        onChange={(event) => setFields((current) => ({ ...current, username: event.target.value }))}
        error={errors.username}
        hint="People can add you to a workspace with @username."
      />
      <FormField id="account-email" label="Email" value={email} disabled readOnly hint="You log in with this email or your username." />
      <div>
        <Button type="submit" size="lg" className="bg-brand h-11 rounded-full px-6 text-white hover:opacity-95" disabled={saving || !changed}>
          {saving ? <Loader2 className="animate-spin" aria-hidden /> : null}
          Save changes
        </Button>
      </div>
    </form>
  );
}
