import { useState } from "react";
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
  verifyBeforeUpdateEmail,
} from "firebase/auth";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { KeyRound, Loader2, Mail, MonitorSmartphone, Eye, EyeOff } from "lucide-react";
import { auth, isBrowser } from "@/lib/firebase";
import { currentSessionId } from "@/lib/session";
import { signOutSessionsServerFn } from "@/lib/loginSessionsServer";
import { Field } from "@/components/Field";
import { Button } from "@/components/ui/button";
import { MIN_PASSWORD, accountErrorMessage, passwordProblem } from "@/lib/accountSecurity";

const codeOf = (err: unknown) => (err as { code?: string })?.code ?? "";

async function proveItsYou(password: string) {
  const user = auth.currentUser;
  if (!user?.email) throw Object.assign(new Error("Not signed in"), { code: "auth/no-user" });
  await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password));
  return user;
}

function PasswordInput(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: string;
  show: boolean;
  hint?: string;
}) {
  return (
    <Field
      label={props.label}
      type={props.show ? "text" : "password"}
      value={props.value}
      onChange={(e) => props.onChange(e.target.value)}
      autoComplete={props.autoComplete}
      hint={props.hint}
    />
  );
}

export function AccountSecuritySection() {
  const email = isBrowser ? (auth.currentUser?.email ?? "") : "";
  const [show, setShow] = useState(false);

  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState("");

  const [newEmail, setNewEmail] = useState("");
  const [emailPw, setEmailPw] = useState("");
  const [emBusy, setEmBusy] = useState(false);
  const [emError, setEmError] = useState("");
  const [sentTo, setSentTo] = useState("");

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = passwordProblem(cur, next, again);
    setPwError(problem);
    if (problem) return;
    setPwBusy(true);
    try {
      const user = await proveItsYou(cur);
      await updatePassword(user, next);
      setCur("");
      setNext("");
      setAgain("");
      /* Firebase already stops every other device from renewing its login;
         this makes them leave right now instead of within the hour. */
      let others = 0;
      const mine = currentSessionId();
      if (mine) {
        try {
          const r = await signOutSessionsServerFn({
            data: {
              callerIdToken: await user.getIdToken(true),
              allMineExcept: mine,
              reason: "password",
            },
          });
          others = r.signedOut;
        } catch {
          /* the password change itself has already succeeded */
        }
      }
      toast.success(
        others
          ? `Password changed. ${others} other device${others === 1 ? " was" : "s were"} signed out.`
          : "Password changed. Other devices will need the new password.",
        { duration: 6000 },
      );
    } catch (err) {
      setPwError(accountErrorMessage(codeOf(err)));
    } finally {
      setPwBusy(false);
    }
  };

  const changeEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setSentTo("");
    const target = newEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target)) {
      setEmError("Enter a valid new email address.");
      return;
    }
    if (target === email.toLowerCase()) {
      setEmError("That is already your login email.");
      return;
    }
    if (!emailPw) {
      setEmError("Enter your current password.");
      return;
    }
    setEmError("");
    setEmBusy(true);
    try {
      const user = await proveItsYou(emailPw);
      await verifyBeforeUpdateEmail(user, target);
      setSentTo(target);
      setNewEmail("");
      setEmailPw("");
    } catch (err) {
      setEmError(accountErrorMessage(codeOf(err)));
    } finally {
      setEmBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-sm">
        <p className="text-gray-600">
          Signed in as <span className="font-semibold text-gray-800">{email || "—"}</span>
        </p>
        <div className="flex gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={() => setShow((v) => !v)}>
            {show ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            {show ? "Hide passwords" : "Show passwords"}
          </Button>
          <Button asChild type="button" variant="outline" size="sm">
            <Link to="/logins">
              <MonitorSmartphone className="h-3.5 w-3.5" /> Login Activity
            </Link>
          </Button>
        </div>
      </div>

      <form onSubmit={changePassword} className="space-y-3" data-testid="change-password">
        <p className="text-[13px] font-semibold text-gray-800 flex items-center gap-1.5">
          <KeyRound className="h-4 w-4 text-primary" /> Change password
        </p>
        <div className="grid sm:grid-cols-3 gap-3">
          <PasswordInput
            label="Current password"
            value={cur}
            onChange={setCur}
            autoComplete="current-password"
            show={show}
          />
          <PasswordInput
            label="New password"
            value={next}
            onChange={setNext}
            autoComplete="new-password"
            show={show}
            hint={`At least ${MIN_PASSWORD} characters`}
          />
          <PasswordInput
            label="New password again"
            value={again}
            onChange={setAgain}
            autoComplete="new-password"
            show={show}
          />
        </div>
        {pwError && <p className="text-xs text-destructive">{pwError}</p>}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <Button type="submit" disabled={pwBusy} className="w-full sm:w-auto">
            {pwBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Change password
          </Button>
          <p className="text-xs text-gray-500">
            Every other device signed in with your login is signed out.
          </p>
        </div>
      </form>

      <form
        onSubmit={changeEmail}
        className="space-y-3 border-t border-gray-100 pt-5"
        data-testid="change-email"
      >
        <p className="text-[13px] font-semibold text-gray-800 flex items-center gap-1.5">
          <Mail className="h-4 w-4 text-primary" /> Change login email
        </p>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field
            label="New email"
            type="email"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            autoComplete="email"
          />
          <PasswordInput
            label="Current password"
            value={emailPw}
            onChange={setEmailPw}
            autoComplete="current-password"
            show={show}
          />
        </div>
        {emError && <p className="text-xs text-destructive">{emError}</p>}
        {sentTo && (
          <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-100 rounded-md px-3 py-2.5">
            A confirmation link has been sent to <b>{sentTo}</b> (check Spam too). Your email
            changes only when you open that link. After that, sign in with {sentTo}. Until then,
            keep using {email}.
          </p>
        )}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <Button type="submit" disabled={emBusy} className="w-full sm:w-auto">
            {emBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Send confirmation link
          </Button>
          <p className="text-xs text-gray-500">
            The old email also gets a notice, with a link to undo the change.
          </p>
        </div>
      </form>
    </div>
  );
}
