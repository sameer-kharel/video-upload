"use client";

import { AlertCircle, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { describeAuthError, EMAIL_PATTERN, USERNAME_PATTERN } from "@/components/auth/auth-errors";
import { FormField } from "@/components/auth/form-field";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { safeNextPath } from "@/lib/redirect";

type Fields = { name: string; username: string; email: string; password: string; confirm: string };
type Errors = Partial<Record<keyof Fields, string>> & { form?: string; exists?: boolean };

function validate(fields: Fields): Errors {
  const errors: Errors = {};
  if (!fields.name.trim()) errors.name = "Tell us what to call you.";
  else if (fields.name.trim().length > 50) errors.name = "Keep your name under 50 characters.";
  if (!USERNAME_PATTERN.test(fields.username.trim())) {
    errors.username = "Use 3–30 letters, numbers, dots or underscores.";
  }
  if (!EMAIL_PATTERN.test(fields.email.trim())) errors.email = "Enter a valid email address.";
  if (fields.password.length < 8) errors.password = "Use at least 8 characters.";
  else if (fields.password.length > 128) errors.password = "Use 128 characters or fewer.";
  if (fields.confirm !== fields.password) errors.confirm = "The passwords don't match.";
  return errors;
}

export function SignupForm() {
  const router = useRouter();
  const [fields, setFields] = useState<Fields>({ name: "", username: "", email: "", password: "", confirm: "" });
  const [errors, setErrors] = useState<Errors>({});
  const [submitting, setSubmitting] = useState(false);

  const [usernameOk, setUsernameOk] = useState(false);

  async function checkUsername() {
    const value = fields.username.trim();
    setUsernameOk(false);
    if (!USERNAME_PATTERN.test(value)) return;
    const { data } = await authClient.isUsernameAvailable({ username: value });
    if (data?.available) setUsernameOk(true);
    else if (data) setErrors((current) => ({ ...current, username: "That username is taken. Try another one." }));
  }

  const update = (key: keyof Fields) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setFields((current) => ({ ...current, [key]: event.target.value }));

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found = validate(fields);
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSubmitting(true);
    const { error } = await authClient.signUp.email({
      name: fields.name.trim(),
      username: fields.username.trim(),
      email: fields.email.trim(),
      password: fields.password,
    });
    if (error) {
      setSubmitting(false);
      if (error.code?.includes("USERNAME")) {
        setErrors({ username: describeAuthError(error) });
        return;
      }
      const exists = error.code === "USER_ALREADY_EXISTS" || error.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL";
      setErrors({ form: describeAuthError(error), exists });
      return;
    }
    // Signing up also signs you in. Go back to where you came from (e.g. an invite link).
    router.replace(safeNextPath(new URLSearchParams(window.location.search).get("next")));
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      {errors.form ? (
        <Alert variant="destructive">
          <AlertCircle aria-hidden />
          <AlertDescription>
            {errors.form}{" "}
            {errors.exists ? (
              <Link href="/login" className="font-medium underline underline-offset-4">
                Go to log in
              </Link>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}
      <FormField
        id="signup-name"
        label="Display name"
        autoComplete="name"
        value={fields.name}
        onChange={update("name")}
        error={errors.name}
        hint="Shown next to the files you upload."
        required
      />
      <FormField
        id="signup-username"
        label="Username"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        value={fields.username}
        onChange={(event) => {
          update("username")(event);
          setUsernameOk(false);
        }}
        onBlur={checkUsername}
        error={errors.username}
        hint={usernameOk ? `@${fields.username.trim().toLowerCase()} is available.` : "Friends add you to workspaces with it. Letters, numbers, . and _"}
        required
      />
      <FormField
        id="signup-email"
        label="Email"
        type="email"
        autoComplete="email"
        inputMode="email"
        value={fields.email}
        onChange={update("email")}
        error={errors.email}
        required
      />
      <FormField
        id="signup-password"
        label="Password"
        type="password"
        autoComplete="new-password"
        value={fields.password}
        onChange={update("password")}
        error={errors.password}
        hint="At least 8 characters."
        required
      />
      <FormField
        id="signup-confirm"
        label="Confirm password"
        type="password"
        autoComplete="new-password"
        value={fields.confirm}
        onChange={update("confirm")}
        error={errors.confirm}
        required
      />
      <Button type="submit" size="lg" className="bg-brand mt-2 h-11 rounded-xl text-base text-white shadow-md shadow-primary/25 hover:opacity-95" disabled={submitting}>
        {submitting ? <Loader2 className="animate-spin" aria-hidden /> : null}
        {submitting ? "Creating your account…" : "Create account"}
      </Button>
    </form>
  );
}
