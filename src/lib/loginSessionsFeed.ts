import { collection, limit, onSnapshot, orderBy, query } from "firebase/firestore";
import { db, isBrowser } from "@/lib/firebase";
import type { LoginSession } from "@/lib/loginActivity";

/** Live list of login activity for the owner's Login Activity page —
 *  newest first, capped so a years-old history never loads all at once.
 *  Its own module so the screen tests can feed it known devices. */
export function subscribeLoginSessions(
  onData: (list: LoginSession[]) => void,
  onError: (err: unknown) => void,
): () => void {
  if (!isBrowser) {
    onData([]);
    return () => {};
  }
  return onSnapshot(
    query(collection(db, "loginSessions"), orderBy("lastSeenAt", "desc"), limit(300)),
    (snap) => onData(snap.docs.map((d) => ({ ...(d.data() as LoginSession), id: d.id }))),
    onError,
  );
}
