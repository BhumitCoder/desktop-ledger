import { doc, onSnapshot } from "firebase/firestore";
import { signOut, type User } from "firebase/auth";
import { nanoid } from "nanoid";
import { toast } from "sonner";
import { auth, db, isBrowser } from "@/lib/firebase";
import { stopRepos } from "@/repositories";
import { isStandalone } from "@/lib/print";
import type { LoginSession } from "@/lib/loginActivity";
import { endLoginSessionServerFn, touchLoginSessionServerFn } from "@/lib/loginSessionsServer";

/**
 * This device's place in Login Activity.
 *
 * The id lives in localStorage, so it is per device AND per browser — the
 * home-screen app on an iPhone and Safari on the same phone are two logins,
 * exactly as Firebase itself sees them.
 */
const KEY = "bz.loginSession";
const HEARTBEAT_MS = 5 * 60 * 1000;
const MIN_GAP_MS = 60 * 1000;

export function currentSessionId(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function setSessionId(id: string | null) {
  try {
    if (id) localStorage.setItem(KEY, id);
    else localStorage.removeItem(KEY);
  } catch {
    /* private mode — this device simply is not listed */
  }
}

const newId = () => nanoid(24);

/** The login page calls this just BEFORE signing in, so the sign-in that
 *  follows is recorded as a new device login, never folded into an old one. */
export function beginFreshSession() {
  setSessionId(newId());
}

let forcing = false;
async function forcedOut(endedBy: LoginSession["endedBy"]) {
  if (forcing) return;
  forcing = true;
  setSessionId(null);
  toast.error(
    endedBy === "password"
      ? "The password was changed — sign in again with the new password."
      : "This device was signed out by the owner.",
    { duration: 8000 },
  );
  try {
    stopRepos();
    await signOut(auth);
  } finally {
    forcing = false;
  }
}

/** Starts recording this device for the signed-in user; returns the stop. */
export function trackLoginSession(user: User): () => void {
  if (!isBrowser) return () => {};
  let id = currentSessionId();
  /* No id yet: a device that was already signed in before Login Activity
     existed. Its real sign-in time is the account's last sign-in at best. */
  const lastSignIn = () =>
    user.metadata.lastSignInTime ? new Date(user.metadata.lastSignInTime).toISOString() : undefined;
  let firstSeen = id ? undefined : lastSignIn();
  if (!id) {
    id = newId();
    setSessionId(id);
  }

  let stopped = false;
  let lastTouch = 0;
  let unsubDoc: (() => void) | undefined;

  const watch = (sid: string) => {
    unsubDoc?.();
    unsubDoc = onSnapshot(
      doc(db, "loginSessions", sid),
      (snap) => {
        const s = snap.data() as LoginSession | undefined;
        if (!stopped && s && s.uid === user.uid && s.active === false) {
          stopped = true;
          void forcedOut(s.endedBy);
        }
      },
      () => {
        /* offline, or not readable — the next check-in still catches it */
      },
    );
  };

  const touch = async (retried = false): Promise<void> => {
    if (stopped || !id) return;
    lastTouch = Date.now();
    try {
      const idToken = await user.getIdToken();
      const r = await touchLoginSessionServerFn({
        data: {
          idToken,
          sessionId: id,
          installedApp: isStandalone(),
          touch: (navigator.maxTouchPoints ?? 0) > 1,
          signedInAt: firstSeen,
        },
      });
      firstSeen = undefined;
      if (stopped) return;
      if (r.signedOut) {
        stopped = true;
        void forcedOut("owner");
        return;
      }
      if (!unsubDoc) watch(id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      // The id on this device was left by a different login — start afresh.
      if (!retried && /another login/.test(msg)) {
        id = newId();
        setSessionId(id);
        firstSeen = lastSignIn();
        return touch(true);
      }
      console.warn("Login activity check-in failed", err);
    }
  };

  const onVisible = () => {
    if (document.visibilityState === "visible" && Date.now() - lastTouch > MIN_GAP_MS) void touch();
  };

  void touch();
  const timer = window.setInterval(() => {
    if (document.visibilityState === "visible") void touch();
  }, HEARTBEAT_MS);
  document.addEventListener("visibilitychange", onVisible);

  return () => {
    stopped = true;
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", onVisible);
    unsubDoc?.();
  };
}

/** The one Logout: closes this device's entry in Login Activity, then signs out. */
export async function logout() {
  const id = currentSessionId();
  const user = auth.currentUser;
  if (id && user) {
    try {
      const idToken = await user.getIdToken();
      await Promise.race([
        endLoginSessionServerFn({ data: { idToken, sessionId: id } }),
        new Promise((resolve) => setTimeout(resolve, 4000)),
      ]);
    } catch {
      /* offline — still log out; the entry just shows its last activity */
    }
  }
  setSessionId(null);
  stopRepos();
  await signOut(auth);
}
