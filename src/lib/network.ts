import net from "node:net";

/**
 * Node connects to a host's IPv4/IPv6 addresses one at a time and abandons each
 * attempt after 250 ms. Telegram's servers can take 200–300 ms just to connect
 * to, so on a network with broken IPv6, requests failed at random with
 * "ETIMEDOUT <ipv4>, ENETUNREACH <ipv6>". Give each attempt 2 seconds instead.
 * Process-wide and idempotent; called at server start and by the Telegram client.
 */
export function allowSlowConnections(): void {
  if (net.getDefaultAutoSelectFamilyAttemptTimeout() < 2000) {
    net.setDefaultAutoSelectFamilyAttemptTimeout(2000);
  }
}
