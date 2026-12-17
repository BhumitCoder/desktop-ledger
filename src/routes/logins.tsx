import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  KeyRound,
  Loader2,
  LogOut,
  Monitor,
  MonitorSmartphone,
  ShieldAlert,
  Smartphone,
  Tablet,
} from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { auth, isBrowser } from "@/lib/firebase";
import { subscribeLoginSessions } from "@/lib/loginSessionsFeed";
import { currentSessionId } from "@/lib/session";
import { signOutSessionsServerFn } from "@/lib/loginSessionsServer";
import {
  deviceLabel,
  sessionStatus,
  sortSessions,
  timeAgo,
  type LoginSession,
} from "@/lib/loginActivity";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/logins")({ component: LoginActivityPage });

const fmtWhen = (iso?: string) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
};

const ENDED_BY: Record<NonNullable<LoginSession["endedBy"]>, string> = {
  self: "logged out",
  owner: "signed out by owner",
  password: "signed out — password changed",
};

function KindIcon({ kind, className }: { kind: LoginSession["kind"]; className?: string }) {
  const Icon = kind === "Phone" ? Smartphone : kind === "Tablet" ? Tablet : Monitor;
  return <Icon className={className} />;
}

function LoginActivityPage() {
  const [sessions, setSessions] = useState<LoginSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"active" | "all">("active");
  const [busy, setBusy] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const mine = isBrowser ? currentSessionId() : null;
  const myUid = isBrowser ? auth.currentUser?.uid : undefined;

  useEffect(() => {
    return subscribeLoginSessions(
      (list) => {
        setSessions(list);
        setLoading(false);
        setError("");
      },
      (err) => {
        console.error("Login activity", err);
        setError("Could not load login activity — check your internet connection.");
        setLoading(false);
      },
    );
  }, []);

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  const sorted = useMemo(() => sortSessions(sessions), [sessions]);
  const active = sorted.filter((s) => s.active);
  const shown = tab === "active" ? active : sorted;
  const activeNow = active.filter((s) => sessionStatus(s, now) === "active-now").length;
  const myOthers = active.filter((s) => s.uid === myUid && s.id !== mine);

  const signOutOne = async (s: LoginSession) => {
    if (!confirm(`Sign out ${deviceLabel(s)} (${s.name})?`)) return;
    setBusy(s.id);
    try {
      const callerIdToken = await auth.currentUser?.getIdToken();
      if (!callerIdToken) throw new Error("Not signed in");
      await signOutSessionsServerFn({
        data: { callerIdToken, sessionId: s.id, reason: "owner" },
      });
      toast.success(`${deviceLabel(s)} signed out`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not sign that device out");
    } finally {
      setBusy(null);
    }
  };

  const signOutMyOthers = async () => {
    if (!mine) return;
    if (
      !confirm(
        `Sign out your login on ${myOthers.length} other device${myOthers.length === 1 ? "" : "s"}? This device stays signed in.`,
      )
    )
      return;
    setBusy("mine");
    try {
      const callerIdToken = await auth.currentUser?.getIdToken();
      if (!callerIdToken) throw new Error("Not signed in");
      const r = await signOutSessionsServerFn({
        data: { callerIdToken, allMineExcept: mine, reason: "owner" },
      });
      toast.success(
        `${r.signedOut} other device${r.signedOut === 1 ? "" : "s"} signed out. Change your password too if you don't recognise one.`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not sign the other devices out");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-col h-full bg-[#f5f6fa]">
      <PageHeader
        title="Login Activity"
        subtitle="Every device signed in to this business"
        icon={<MonitorSmartphone className="h-5 w-5" />}
      />
      <div className="flex-1 min-h-0 overflow-auto">
        <div className="p-4 sm:p-6 space-y-4 max-w-4xl mx-auto">
          <div className="bg-white border border-gray-100 rounded-lg shadow-sm p-4 sm:p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <p className="text-[15px] font-semibold text-gray-800" data-testid="login-summary">
                  {active.length} device{active.length === 1 ? "" : "s"} signed in
                  {activeNow > 0 && (
                    <span className="text-emerald-600"> · {activeNow} active now</span>
                  )}
                </p>
                <p className="text-xs text-gray-500 mt-0.5">
                  Your login is open on {myOthers.length} other device
                  {myOthers.length === 1 ? "" : "s"} besides this one.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <Button
                  type="button"
                  variant="destructive"
                  disabled={!myOthers.length || busy !== null || !mine}
                  onClick={signOutMyOthers}
                >
                  {busy === "mine" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <LogOut className="h-3.5 w-3.5" />
                  )}
                  Sign out my other devices
                </Button>
                <Button asChild type="button" variant="outline">
                  <Link to="/settings" hash="account">
                    <KeyRound className="h-3.5 w-3.5" /> Change password
                  </Link>
                </Button>
              </div>
            </div>
            <div className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-100 rounded-md px-3 py-2.5">
              <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
              <p>
                Don't recognise a device? Sign it out, then change your password. Signing out alone
                does not stop someone who knows the password from signing in again.
              </p>
            </div>
          </div>

          <div className="flex gap-1.5" role="tablist">
            {(
              [
                ["active", `Signed in (${active.length})`],
                ["all", `All history (${sorted.length})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                onClick={() => setTab(key)}
                className={cn(
                  "px-3 py-1.5 rounded-md text-[13px] font-medium transition",
                  tab === key
                    ? "bg-primary text-primary-foreground"
                    : "bg-white border border-gray-200 text-gray-600 hover:bg-gray-50",
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {loading ? (
            <p className="text-sm text-gray-500 flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading…
            </p>
          ) : error ? (
            <p className="text-sm text-destructive">{error}</p>
          ) : shown.length === 0 ? (
            <p className="text-sm text-gray-500" data-testid="login-empty">
              {tab === "active"
                ? "No devices are recorded yet. Each device appears here the next time it opens the app."
                : "No login activity recorded yet."}
            </p>
          ) : (
            <ul className="space-y-2" data-testid="login-list">
              {shown.map((s) => {
                const status = sessionStatus(s, now);
                const isMine = s.id === mine;
                return (
                  <li
                    key={s.id}
                    data-testid="login-row"
                    className={cn(
                      "bg-white border rounded-lg shadow-sm px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3",
                      isMine ? "border-emerald-200" : "border-gray-100",
                      !s.active && "opacity-70",
                    )}
                  >
                    <div
                      className={cn(
                        "h-10 w-10 rounded-full flex items-center justify-center shrink-0",
                        s.active ? "bg-primary-soft text-primary" : "bg-gray-100 text-gray-400",
                      )}
                    >
                      <KindIcon kind={s.kind} className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="text-sm font-semibold text-gray-800 flex flex-wrap items-center gap-1.5">
                        {deviceLabel(s)}
                        {isMine && (
                          <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                            This device
                          </span>
                        )}
                        {status === "active-now" && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Active now
                          </span>
                        )}
                        {s.isOwner && (
                          <span className="text-[10px] font-semibold text-primary bg-primary-soft px-1.5 py-0.5 rounded">
                            Owner
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-gray-600 truncate">
                        {s.name} · {s.email}
                      </p>
                      <p className="text-xs text-gray-500">
                        {s.place || "Place unknown"}
                        {s.ip && <span className="tabular-nums"> · IP {s.ip}</span>}
                      </p>
                      <p className="text-xs text-gray-500">
                        Signed in {fmtWhen(s.signedInAt)}
                        {s.active ? (
                          <> · Last active {timeAgo(s.lastSeenAt, now)}</>
                        ) : (
                          <>
                            {" "}
                            · Ended {fmtWhen(s.signedOutAt)}
                            {s.endedBy && ` (${ENDED_BY[s.endedBy]})`}
                          </>
                        )}
                      </p>
                    </div>
                    {s.active && !isMine && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy !== null}
                        onClick={() => signOutOne(s)}
                        className="shrink-0 text-destructive"
                      >
                        {busy === s.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <LogOut className="h-3.5 w-3.5" />
                        )}
                        Sign out
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
