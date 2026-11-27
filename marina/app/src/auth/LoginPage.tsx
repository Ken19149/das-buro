import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router";
import { login } from "wasp/client/auth";
import { checkLoginApproval } from "wasp/client/operations";
import { Link as WaspRouterLink, routes } from "wasp/client/router";
import { bigInputClass, Field } from "../client/components/Field";
import { Button } from "../client/components/ui/button";
import { AuthPageLayout, PasswordInput } from "./AuthPageLayout";
import { useRedirectIfLoggedIn } from "./hooks/useRedirectIfLoggedIn";

/** Random secret that ties an emailed staff approval to this browser tab. */
function newBrowserKey() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

const APPROVAL_ERRORS: Record<string, string> = {
  LOGIN_APPROVAL_LIMIT: "auth.login.approval.limit",
  LOGIN_APPROVAL_EMAIL_FAILED: "auth.login.approval.emailFailed",
  LOGIN_APPROVAL_NEEDS_RELOAD: "auth.login.approval.reload",
  LOGIN_APPROVAL_INVALID: "auth.login.approval.expired",
};

/** Our error code (e.g. LOGIN_APPROVAL_SENT) from a failed login, if any. */
function loginErrorCode(err: unknown): string | null {
  const e = err as { message?: string; data?: unknown };
  const text = `${e?.message ?? ""} ${JSON.stringify(e?.data ?? null)}`;
  return text.match(/LOGIN_APPROVAL_[A-Z_]+/)?.[0] ?? null;
}

export function LoginPage() {
  useRedirectIfLoggedIn();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  // Set by "Slet min konto" just before the account (and session) is deleted.
  // Cleared on the next login (not here: React may run this twice).
  const [deleted] = useState(() => {
    try {
      return (
        !!sessionStorage.getItem("accountDeleted") || !!params.get("deleted")
      );
    } catch {
      return !!params.get("deleted");
    }
  });
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Staff login waiting for the "yes, it's me" click in the email.
  const [waitingKey, setWaitingKey] = useState<string | null>(null);

  const doLogin = async (browserKey: string) => {
    // browserKey is extra data for our onBeforeLogin hook (staff approval).
    await login({ email: email.trim(), password, browserKey } as Parameters<
      typeof login
    >[0]);
    try {
      sessionStorage.removeItem("accountDeleted");
    } catch {
      // Nothing stored.
    }
    navigate(routes.LandingPageRoute.to, { replace: true });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFailed(false);
    setError(null);
    const key = newBrowserKey();
    try {
      await doLogin(key);
    } catch (err) {
      const code = loginErrorCode(err);
      if (code === "LOGIN_APPROVAL_SENT") setWaitingKey(key);
      else if (code && APPROVAL_ERRORS[code]) setError(APPROVAL_ERRORS[code]);
      else setFailed(true);
      setBusy(false);
    }
  };

  // Poll until the email link is pressed (possibly on another device).
  useEffect(() => {
    if (!waitingKey) return;
    let stopped = false;
    const timer = setInterval(async () => {
      try {
        const { status } = await checkLoginApproval({ browserKey: waitingKey });
        if (stopped || status === "PENDING") return;
        stopped = true;
        clearInterval(timer);
        if (status === "APPROVED") {
          try {
            await doLogin(waitingKey);
            return;
          } catch {
            // Fall through to "expired, log in again".
          }
        }
        setWaitingKey(null);
        setError(
          status === "REPORTED"
            ? "auth.login.approval.denied"
            : "auth.login.approval.expired",
        );
      } catch {
        // Network hiccup: try again on the next tick.
      }
    }, 3000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waitingKey]);

  if (waitingKey) {
    return (
      <AuthPageLayout variant="verify" title={t("auth.login.approval.title")}>
        <div role="status" className="flex flex-col gap-6 text-lg">
          <p>{t("auth.login.approval.sent", { email: email.trim() })}</p>
          <p className="text-muted-foreground animate-pulse">
            {t("auth.login.approval.waiting")}
          </p>
          <Button
            variant="outline"
            size="lg"
            className="h-14 text-lg"
            onClick={() => setWaitingKey(null)}
          >
            {t("auth.login.approval.cancel")}
          </Button>
        </div>
      </AuthPageLayout>
    );
  }

  return (
    <AuthPageLayout
      variant="login"
      title={t("auth.login.title")}
      intro={t("auth.login.intro")}
    >
      {deleted && (
        <p
          role="status"
          className="mb-6 rounded-md border-2 border-green-600 bg-green-50 p-4 text-lg font-medium text-green-900"
        >
          ✓ {t("account.delete.done")}
        </p>
      )}
      <form onSubmit={submit} className="flex flex-col gap-6" noValidate>
        <Field id="login-email" label={t("auth.email")}>
          <input
            id="login-email"
            type="email"
            inputMode="email"
            autoComplete="email"
            className={bigInputClass}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field id="login-password" label={t("auth.password")}>
          <PasswordInput
            id="login-password"
            value={password}
            onChange={setPassword}
            autoComplete="current-password"
          />
        </Field>
        {(failed || error) && (
          <p role="alert" className="text-destructive text-lg font-medium">
            {t(error ?? "auth.login.failed")}
          </p>
        )}
        <Button
          type="submit"
          size="lg"
          className="h-14 text-lg"
          disabled={busy || !email || !password}
        >
          {t("auth.login.submit")}
        </Button>
        <WaspRouterLink
          to={routes.RequestPasswordResetRoute.to}
          className="text-primary text-lg underline"
        >
          {t("auth.login.forgot")}
        </WaspRouterLink>
      </form>

      <div className="border-border mt-8 border-t pt-6">
        <p className="mb-3 text-lg font-medium">{t("auth.login.noAccount")}</p>
        <WaspRouterLink to={routes.SignupRoute.to}>
          <Button
            variant="outline"
            size="lg"
            className="h-14 w-full border-2 border-green-700 text-lg text-green-800"
          >
            {t("auth.login.toSignup")}
          </Button>
        </WaspRouterLink>
      </div>
    </AuthPageLayout>
  );
}
