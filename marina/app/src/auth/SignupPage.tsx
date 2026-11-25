import { useState } from "react";
import { authErrorKey, passwordErrorKey } from "./authErrors";
import { useTranslation } from "react-i18next";
import { signup } from "wasp/client/auth";
import { Link as WaspRouterLink, routes } from "wasp/client/router";
import * as z from "zod";
import { bigInputClass, Field } from "../client/components/Field";
import { Button } from "../client/components/ui/button";
import { AuthPageLayout, PasswordInput } from "./AuthPageLayout";
import { useRedirectIfLoggedIn } from "./hooks/useRedirectIfLoggedIn";

export function SignupPage() {
  useRedirectIfLoggedIn();
  const { t } = useTranslation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{
    email?: string;
    password?: string;
    general?: string;
  }>({});
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (!z.email().safeParse(email.trim()).success)
      next.email = "auth.signup.invalidEmail";
    next.password = passwordErrorKey(password) ?? undefined;
    setErrors(next);
    if (next.email || next.password) return;
    setBusy(true);
    try {
      // Role etc. are computed on the server (userSignupFields.ts) from the
      // email, never taken from the request; the client only sends these two.
      await signup({ email: email.trim(), password } as Parameters<
        typeof signup
      >[0]);
      setSentTo(email.trim());
    } catch (err) {
      const { field, key } = authErrorKey(err);
      setErrors({ [field]: key });
    } finally {
      setBusy(false);
    }
  };

  if (sentTo) {
    return (
      <AuthPageLayout variant="verify" title={t("auth.signup.sentTitle")}>
        <p className="mb-3 text-lg">
          {t("auth.signup.sent", { email: sentTo })}
        </p>
        <p className="text-muted-foreground mb-6 text-lg">
          {t("auth.signup.spam")}
        </p>
        <WaspRouterLink to={routes.LoginRoute.to}>
          <Button size="lg" className="h-14 w-full text-lg">
            {t("auth.signup.toLogin")}
          </Button>
        </WaspRouterLink>
      </AuthPageLayout>
    );
  }

  return (
    <AuthPageLayout
      variant="signup"
      title={t("auth.signup.title")}
      intro={t("auth.signup.intro")}
    >
      <form onSubmit={submit} className="flex flex-col gap-6" noValidate>
        <Field id="signup-email" label={t("auth.email")} error={errors.email}>
          <input
            id="signup-email"
            type="email"
            inputMode="email"
            autoComplete="email"
            className={bigInputClass}
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setErrors((x) => ({ ...x, email: undefined }));
            }}
          />
        </Field>
        <Field
          id="signup-password"
          label={t("auth.password")}
          hint={t("auth.signup.passwordHint")}
          error={errors.password}
        >
          <PasswordInput
            id="signup-password"
            value={password}
            autoComplete="new-password"
            onChange={(v) => {
              setPassword(v);
              setErrors((x) => ({ ...x, password: undefined }));
            }}
          />
        </Field>
        {errors.general && (
          <p role="alert" className="text-destructive text-lg">
            {t(errors.general)}
          </p>
        )}
        <Button
          type="submit"
          size="lg"
          className="h-14 bg-green-700 text-lg hover:bg-green-800"
          disabled={busy}
        >
          {t("auth.signup.submit")}
        </Button>
      </form>

      <div className="border-border mt-8 border-t pt-6">
        <p className="mb-3 text-lg font-medium">
          {t("auth.signup.haveAccount")}
        </p>
        <WaspRouterLink to={routes.LoginRoute.to}>
          <Button
            variant="outline"
            size="lg"
            className="border-primary text-primary h-14 w-full border-2 text-lg"
          >
            {t("auth.signup.toLogin")}
          </Button>
        </WaspRouterLink>
      </div>
    </AuthPageLayout>
  );
}
