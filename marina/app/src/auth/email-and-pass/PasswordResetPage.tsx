import { useState } from "react";
import { authErrorKey, passwordErrorKey } from "../authErrors";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { resetPassword } from "wasp/client/auth";
import { Link as WaspRouterLink, routes } from "wasp/client/router";
import { Field } from "../../client/components/Field";
import { Button } from "../../client/components/ui/button";
import { AuthPageLayout, PasswordInput } from "../AuthPageLayout";

/** Opened from the password reset email: /password-reset?token=… */
export function PasswordResetPage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const pwError = passwordErrorKey(password);
    if (pwError) return setErrorKey(pwError);
    if (password !== repeat) return setErrorKey("auth.reset.mismatch");
    setBusy(true);
    setErrorKey(null);
    try {
      await resetPassword({ token, password });
      setDone(true);
    } catch (err) {
      // A password problem is reported as such; anything else is the link.
      const { field, key } = authErrorKey(err);
      setErrorKey(field === "password" ? key : "auth.reset.badLink");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthPageLayout variant="password" title={t("auth.reset.title")}>
      {done ? (
        <>
          <p className="mb-6 text-lg font-medium text-green-800">
            ✓ {t("auth.reset.done")}
          </p>
          <WaspRouterLink to={routes.LoginRoute.to}>
            <Button size="lg" className="h-14 w-full text-lg">
              {t("auth.login.submit")}
            </Button>
          </WaspRouterLink>
        </>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-6" noValidate>
          <Field
            id="new-password"
            label={t("auth.reset.newPassword")}
            hint={t("auth.signup.passwordHint")}
          >
            <PasswordInput
              id="new-password"
              value={password}
              onChange={setPassword}
              autoComplete="new-password"
            />
          </Field>
          <Field id="repeat-password" label={t("auth.reset.repeat")}>
            <PasswordInput
              id="repeat-password"
              value={repeat}
              onChange={setRepeat}
              autoComplete="new-password"
            />
          </Field>
          {errorKey && (
            <p role="alert" className="text-destructive text-lg">
              {t(errorKey)}
            </p>
          )}
          <Button
            type="submit"
            size="lg"
            className="h-14 text-lg"
            disabled={busy || !token}
          >
            {t("auth.reset.submit")}
          </Button>
        </form>
      )}
    </AuthPageLayout>
  );
}
