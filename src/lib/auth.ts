import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APP_NAME } from "@/lib/config";
import { getDb } from "@/lib/db";
import { account, session, user, verification } from "@/lib/db/schema";
import { getAuthEnv } from "@/lib/env";

/**
 * Locally: BETTER_AUTH_URL or http://localhost:3000.
 * On Vercel: also accept this deployment's own URLs (production domain, branch
 * URL, deployment URL) so sign-in works on preview deployments too.
 */
function resolveBaseURL(configured: string | undefined) {
  const vercelHosts = [
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_URL,
  ].filter((host): host is string => Boolean(host));

  if (vercelHosts.length === 0) return configured ?? "http://localhost:3000";

  const allowedHosts = [...new Set([...(configured ? [new URL(configured).host] : []), ...vercelHosts])];
  return {
    allowedHosts,
    fallback: configured ?? `https://${vercelHosts[0]}`,
    protocol: "https" as const,
  };
}

function createAuth() {
  const env = getAuthEnv();
  return betterAuth({
    appName: APP_NAME,
    secret: env.BETTER_AUTH_SECRET,
    baseURL: resolveBaseURL(env.BETTER_AUTH_URL),
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema: { user, session, account, verification },
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      autoSignIn: true,
    },
  });
}

type Auth = ReturnType<typeof createAuth>;
let auth: Auth | undefined;

/** Created on first use, so builds don't need secrets. */
export function getAuth(): Auth {
  auth ??= createAuth();
  return auth;
}
