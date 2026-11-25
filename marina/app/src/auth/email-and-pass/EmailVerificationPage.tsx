import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { verifyEmail } from "wasp/client/auth";
import { Link as WaspRouterLink, routes } from "wasp/client/router";
import { Button } from "../../client/components/ui/button";
import { AuthPageLayout } from "../AuthPageLayout";

/** Opened from the verification email: /email-verification?token=… (verifies automatically). */
export function EmailVerificationPage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [state, setState] = useState<"working" | "done" | "failed">("working");
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (!token) return setState("failed");
    verifyEmail({ token })
      .then(() => setState("done"))
      .catch(() => setState("failed"));
  }, [token]);

  return (
    <AuthPageLayout variant="verify" title={t("auth.verify.title")}>
      {state === "working" && (
        <p className="text-lg">{t("auth.verify.working")}</p>
      )}
      {state === "done" && (
        <p className="mb-6 text-lg font-medium text-green-800">
          ✓ {t("auth.verify.done")}
        </p>
      )}
      {state === "failed" && (
        <p role="alert" className="text-destructive mb-6 text-lg">
          {t("auth.verify.badLink")}
        </p>
      )}
      {state !== "working" && (
        <WaspRouterLink to={routes.LoginRoute.to}>
          <Button size="lg" className="h-14 w-full text-lg">
            {t("auth.login.submit")}
          </Button>
        </WaspRouterLink>
      )}
    </AuthPageLayout>
  );
}
