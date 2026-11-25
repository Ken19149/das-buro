import { useState } from "react";
import { useTranslation } from "react-i18next";
import { requestPasswordReset } from "wasp/client/auth";
import { Link as WaspRouterLink, routes } from "wasp/client/router";
import { bigInputClass, Field } from "../../client/components/Field";
import { Button } from "../../client/components/ui/button";
import { AuthPageLayout } from "../AuthPageLayout";

export function RequestPasswordResetPage() {
  const { t } = useTranslation();
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFailed(false);
    try {
      await requestPasswordReset({ email: email.trim() });
      setSentTo(email.trim());
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthPageLayout
      variant="password"
      title={t("auth.forgot.title")}
      intro={sentTo ? undefined : t("auth.forgot.intro")}
    >
      {sentTo ? (
        <p className="mb-6 text-lg">
          {t("auth.forgot.sent", { email: sentTo })}
        </p>
      ) : (
        <form onSubmit={submit} className="mb-6 flex flex-col gap-6" noValidate>
          <Field id="reset-email" label={t("auth.email")}>
            <input
              id="reset-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              className={bigInputClass}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          {failed && (
            <p role="alert" className="text-destructive text-lg">
              {t("common.somethingWentWrong")}
            </p>
          )}
          <Button
            type="submit"
            size="lg"
            className="h-14 text-lg"
            disabled={busy || !email}
          >
            {t("auth.forgot.submit")}
          </Button>
        </form>
      )}
      <WaspRouterLink to={routes.LoginRoute.to}>
        <Button variant="outline" size="lg" className="h-14 w-full text-lg">
          {t("auth.signup.toLogin")}
        </Button>
      </WaspRouterLink>
    </AuthPageLayout>
  );
}
