/** Test stub for src/lib/loginSessionsFeed — the devices a test sets on
 *  globalThis.__TEST_LOGIN_SESSIONS__, never the live database. */
import type { LoginSession } from "@/lib/loginActivity";

declare global {
  var __TEST_LOGIN_SESSIONS__: LoginSession[] | undefined;
}

export function subscribeLoginSessions(onData: (list: LoginSession[]) => void): () => void {
  onData(globalThis.__TEST_LOGIN_SESSIONS__ ?? []);
  return () => {};
}
