/**
 * Login activity — one record per signed-in device, so the owner can see
 * every place this business is open and sign any of them out.
 *
 * Written ONLY by the server (src/lib/loginSessionsServer.ts, Admin SDK):
 * the device, IP and place come from the request itself, never from what a
 * browser says about itself, so a record cannot be faked or edited from the
 * app. Everything in this file is pure so the audit suite can hold it to
 * account without a browser.
 */

export type DeviceKind = "Phone" | "Tablet" | "Computer";

export interface LoginSession {
  id: string;
  uid: string;
  email: string;
  name: string;
  isOwner: boolean;
  /** "Chrome", "Safari", … */
  browser: string;
  /** "Windows", "iPhone", "Android", … */
  os: string;
  kind: DeviceKind;
  /** Opened from the home-screen icon rather than a browser tab. */
  installedApp: boolean;
  userAgent: string;
  ip: string;
  /** "Surat, GJ, IN" — from the hosting provider's lookup of the IP. */
  place: string;
  signedInAt: string;
  lastSeenAt: string;
  /** true while the device still holds a login. */
  active: boolean;
  signedOutAt?: string;
  /** "self" = logged out on that device; "owner" = signed out from here;
   *  "password" = signed out because the password was changed. */
  endedBy?: "self" | "owner" | "password";
}

/** Session ids are made by the device; anything else is refused. */
export const SESSION_ID_RE = /^[A-Za-z0-9_-]{16,64}$/;

/** A device that has checked in within this long counts as "Active now". */
export const ACTIVE_NOW_MS = 6 * 60 * 1000;

export function describeDevice(
  userAgent: string,
  hint: { touch?: boolean } = {},
): { browser: string; os: string; kind: DeviceKind } {
  const ua = userAgent || "";
  let os = "Unknown system";
  if (/iPhone|iPod/.test(ua)) os = "iPhone";
  else if (/iPad/.test(ua)) os = "iPad";
  else if (/Android/.test(ua)) os = "Android";
  else if (/Windows NT|Windows/.test(ua)) os = "Windows";
  else if (/CrOS/.test(ua)) os = "ChromeOS";
  else if (/Macintosh|Mac OS X/.test(ua))
    // iPadOS Safari says "Macintosh"; a Mac has no touch screen.
    os = hint.touch ? "iPad" : "Mac";
  else if (/Linux/.test(ua)) os = "Linux";

  let browser = "Browser";
  if (/EdgA?\/|EdgiOS\/|Edg\//.test(ua)) browser = "Edge";
  else if (/OPR\/|Opera/.test(ua)) browser = "Opera";
  else if (/SamsungBrowser\//.test(ua)) browser = "Samsung Internet";
  else if (/CriOS\//.test(ua)) browser = "Chrome";
  else if (/FxiOS\/|Firefox\//.test(ua)) browser = "Firefox";
  else if (/Chrome\//.test(ua)) browser = "Chrome";
  else if (/Safari\//.test(ua) || /iPhone|iPad|Macintosh/.test(ua)) browser = "Safari";

  let kind: DeviceKind = "Computer";
  if (os === "iPhone" || (os === "Android" && /Mobile/.test(ua))) kind = "Phone";
  else if (os === "iPad" || os === "Android") kind = "Tablet";

  return { browser, os, kind };
}

/** "Chrome on Windows", "Installed app on iPhone". */
export function deviceLabel(s: Pick<LoginSession, "browser" | "os" | "installedApp">): string {
  return `${s.installedApp ? "Installed app" : s.browser} on ${s.os}`;
}

/** "Surat, GJ, IN" from the place headers; blanks dropped. */
export function placeFrom(city?: string, region?: string, country?: string): string {
  const safe = (v?: string) => {
    if (!v) return "";
    try {
      return decodeURIComponent(v).trim();
    } catch {
      return v.trim();
    }
  };
  return [safe(city), safe(region), safe(country)].filter(Boolean).join(", ");
}

export type SessionStatus = "active-now" | "signed-in" | "signed-out";

export function sessionStatus(s: LoginSession, now: number): SessionStatus {
  if (!s.active) return "signed-out";
  const seen = Date.parse(s.lastSeenAt);
  return Number.isFinite(seen) && now - seen <= ACTIVE_NOW_MS ? "active-now" : "signed-in";
}

/** "just now", "5 min ago", "3 hr ago", "2 days ago". */
export function timeAgo(iso: string | undefined, now: number): string {
  if (!iso) return "—";
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "—";
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? "" : "s"} ago`;
}

/** Newest activity first; devices still signed in above those that are not. */
export function sortSessions(list: LoginSession[]): LoginSession[] {
  return [...list].sort(
    (a, b) =>
      Number(b.active) - Number(a.active) ||
      (Date.parse(b.lastSeenAt) || 0) - (Date.parse(a.lastSeenAt) || 0),
  );
}
