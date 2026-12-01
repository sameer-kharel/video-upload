// The local development database lives on globalThis because Next.js bundles
// pages, route handlers and instrumentation separately: they all have to share
// one in-process database instead of each opening their own copy.

type LocalDbHolder = { db?: unknown; ready?: Promise<void> };

export function localDbHolder(): LocalDbHolder {
  const store = globalThis as typeof globalThis & { __vidshareLocalDb?: LocalDbHolder };
  store.__vidshareLocalDb ??= {};
  return store.__vidshareLocalDb;
}
