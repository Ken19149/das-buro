import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router";
import { login } from "wasp/client/auth";
import { Link as WaspRouterLink, routes } from "wasp/client/router";
import { bigInputClass, Field } from "../client/components/Field";
import { Button } from "../client/components/ui/button";
import { AuthPageLayout, PasswordInput } from "./AuthPageLayout";
import { useRedirectIfLoggedIn } from "./hooks/useRedirectIfLoggedIn";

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
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFailed(false);
    try {
      await login({ email: email.trim(), password });
      try {
        sessionStorage.removeItem("accountDeleted");
      } catch {
        // Nothing stored.
      }
      navigate(routes.LandingPageRoute.to, { replace: true });
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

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
        {failed && (
          <p role="alert" className="text-destructive text-lg font-medium">
            {t("auth.login.failed")}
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
