import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";

/** Sends signed-in visitors away from the login/sign-up pages. Render inside <Suspense>. */
export async function RedirectIfSignedIn() {
  const user = await getCurrentUser();
  if (user) redirect("/");
  return null;
}
