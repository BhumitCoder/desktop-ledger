import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader, getRequestIP } from "@tanstack/react-start/server";
import { getAdminAuth, getAdminDb, requireOwner } from "@/lib/firebaseAdmin";
import { SESSION_ID_RE, describeDevice, placeFrom, type LoginSession } from "@/lib/loginActivity";

/**
 * The only writer of loginSessions/{id}. Every call proves who is calling
 * with the caller's own ID token, and the device, IP and place are read from
 * the request here — a browser cannot claim to be somewhere it is not.
 */

const checkId = (v: unknown, what = "session"): string => {
  if (typeof v !== "string" || !SESSION_ID_RE.test(v)) throw new Error(`Bad ${what} id`);
  return v;
};
const checkToken = (v: unknown): string => {
  if (typeof v !== "string" || !v) throw new Error("Not signed in");
  return v;
};

type TouchInput = {
  idToken: string;
  sessionId: string;
  installedApp: boolean;
  touch: boolean;
  /** Only used when this device is seen for the first time. */
  signedInAt?: string;
};

/** Called when the app opens and every few minutes while it is in use. */
export const touchLoginSessionServerFn = createServerFn({ method: "POST" })
  .validator((data: unknown): TouchInput => {
    const d = (data ?? {}) as Partial<TouchInput>;
    const signedInAt =
      typeof d.signedInAt === "string" && Number.isFinite(Date.parse(d.signedInAt))
        ? new Date(d.signedInAt).toISOString()
        : undefined;
    return {
      idToken: checkToken(d.idToken),
      sessionId: checkId(d.sessionId),
      installedApp: d.installedApp === true,
      touch: d.touch === true,
      signedInAt,
    };
  })
  .handler(async ({ data }): Promise<{ signedOut: boolean }> => {
    const auth = await getAdminAuth();
    const decoded = await auth.verifyIdToken(data.idToken);
    const db = await getAdminDb();
    const ref = db.doc(`loginSessions/${data.sessionId}`);
    const snap = await ref.get();
    const prev = snap.data() as LoginSession | undefined;
    if (prev && prev.uid !== decoded.uid) throw new Error("This session belongs to another login");
    // Signed out from elsewhere — tell the device, never quietly revive it.
    if (prev && !prev.active) return { signedOut: true };

    const userAgent = (getRequestHeader("user-agent") ?? "").slice(0, 400);
    const ip = getRequestIP({ xForwardedFor: true }) ?? "";
    const place = placeFrom(
      getRequestHeader("x-vercel-ip-city"),
      getRequestHeader("x-vercel-ip-country-region"),
      getRequestHeader("x-vercel-ip-country"),
    );
    const teamSnap = await db.doc(`teamUsers/${decoded.uid}`).get();
    const team = teamSnap.data() as
      | { name?: string; email?: string; isOwner?: boolean }
      | undefined;
    const email = decoded.email ?? "";
    const now = new Date().toISOString();

    const next: Partial<LoginSession> = {
      uid: decoded.uid,
      email,
      name: team?.name || email.split("@")[0] || "Unknown",
      isOwner: team?.isOwner === true,
      ...describeDevice(userAgent, { touch: data.touch }),
      installedApp: data.installedApp,
      userAgent,
      ip,
      place,
      lastSeenAt: now,
      active: true,
    };
    if (!prev) {
      next.id = data.sessionId;
      next.signedInAt = data.signedInAt ?? now;
    }
    await ref.set(next, { merge: true });

    // After an email change the login carries the new address — keep the
    // Team list saying the same thing.
    if (teamSnap.exists && email && team?.email !== email) {
      await teamSnap.ref.update({ email });
    }
    return { signedOut: false };
  });

type EndInput = { idToken: string; sessionId: string };

/** Logout on this device. */
export const endLoginSessionServerFn = createServerFn({ method: "POST" })
  .validator((data: unknown): EndInput => {
    const d = (data ?? {}) as Partial<EndInput>;
    return { idToken: checkToken(d.idToken), sessionId: checkId(d.sessionId) };
  })
  .handler(async ({ data }) => {
    const auth = await getAdminAuth();
    const decoded = await auth.verifyIdToken(data.idToken);
    const db = await getAdminDb();
    const ref = db.doc(`loginSessions/${data.sessionId}`);
    const snap = await ref.get();
    const prev = snap.data() as LoginSession | undefined;
    if (!prev || prev.uid !== decoded.uid || !prev.active) return { ok: true };
    await ref.update({ active: false, signedOutAt: new Date().toISOString(), endedBy: "self" });
    return { ok: true };
  });

type SignOutInput = {
  callerIdToken: string;
  /** Sign out exactly this device (owner only). */
  sessionId?: string;
  /** Sign out every OTHER device of the caller's own login, keeping this one. */
  allMineExcept?: string;
  reason: "owner" | "password";
};

export const signOutSessionsServerFn = createServerFn({ method: "POST" })
  .validator((data: unknown): SignOutInput => {
    const d = (data ?? {}) as Partial<SignOutInput>;
    const sessionId = d.sessionId === undefined ? undefined : checkId(d.sessionId);
    const allMineExcept = d.allMineExcept === undefined ? undefined : checkId(d.allMineExcept);
    if (!sessionId === !allMineExcept) throw new Error("Say which device to sign out");
    return {
      callerIdToken: checkToken(d.callerIdToken),
      sessionId,
      allMineExcept,
      reason: d.reason === "password" ? "password" : "owner",
    };
  })
  .handler(async ({ data }) => {
    const db = await getAdminDb();
    const now = new Date().toISOString();
    const end = { active: false, signedOutAt: now, endedBy: data.reason };

    if (data.sessionId) {
      await requireOwner(data.callerIdToken);
      const ref = db.doc(`loginSessions/${data.sessionId}`);
      const snap = await ref.get();
      if (!snap.exists) throw new Error("That device is not in the list any more");
      if ((snap.data() as LoginSession).active) await ref.update(end);
      return { signedOut: 1 };
    }

    // Any signed-in person may sign out their OWN other devices — that is
    // what a password change does — but never anyone else's.
    const auth = await getAdminAuth();
    const { uid } = await auth.verifyIdToken(data.callerIdToken);
    const mine = await db.collection("loginSessions").where("uid", "==", uid).get();
    const batch = db.batch();
    let n = 0;
    for (const d of mine.docs) {
      if (d.id === data.allMineExcept || (d.data() as LoginSession).active !== true) continue;
      batch.update(d.ref, end);
      n++;
    }
    if (n) await batch.commit();
    return { signedOut: n };
  });
