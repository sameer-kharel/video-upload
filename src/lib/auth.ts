import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { username } from "better-auth/plugins";
import { APP_NAME } from "@/lib/config";
import { getDb } from "@/lib/db";
import { account, rateLimit, session, user, verification } from "@/lib/db/schema";
import { getAuthEnv, getAuthSecret } from "@/lib/env";
import { ensurePersonalWorkspace } from "@/lib/workspaces";

/**
 * BETTER_AUTH_URL is optional:
 * - Locally without it, any localhost port works (`next dev` may pick 3001 if 3000 is busy).
 * - On Vercel, the deployment's own URLs are accepted (production domain, branch
 *   URL, deployment URL), so sign-in works on preview deployments too.
 */
function resolveBaseURL(configured: string | undefined) {
  const vercelHosts = [
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_URL,
  ].filter((host): host is string => Boolean(host));

  if (vercelHosts.length === 0) {
    if (configured) return configured;
    return {
      allowedHosts: ["localhost:*", "127.0.0.1:*"],
      fallback: "http://localhost:3000",
      protocol: "http" as const,
    };
  }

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
    secret: getAuthSecret(),
    baseURL: resolveBaseURL(env.BETTER_AUTH_URL),
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema: { user, session, account, verification, rateLimit },
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      autoSignIn: true,
    },
    // Limits repeated sign-in/sign-up attempts (brute force). Counts live in the
    // database because Vercel runs many separate instances that don't share memory.
    rateLimit: {
      enabled: process.env.NODE_ENV === "production",
      storage: "database",
    },
    // Usernames (3–30 letters, numbers, "_" or "."; stored lowercase) so people
    // can sign in with them and be added to workspaces by them.
    plugins: [username({ minUsernameLength: 3, maxUsernameLength: 30 })],
    databaseHooks: {
      user: {
        create: {
          before: async (newUser) => {
            if (typeof newUser.username !== "string" || !newUser.username) {
              throw new APIError("BAD_REQUEST", { message: "Choose a username.", code: "USERNAME_REQUIRED" });
            }
          },
          // Everyone starts with a private Personal workspace.
          after: async (createdUser) => {
            await ensurePersonalWorkspace(createdUser.id);
          },
        },
      },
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
