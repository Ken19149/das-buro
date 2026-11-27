import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router";
import {
  answerLoginCheck,
  getLoginCheck,
  useQuery,
} from "wasp/client/operations";
import { Link as WaspRouterLink, routes } from "wasp/client/router";
import { Button } from "../client/components/ui/button";
import { AuthPageLayout } from "./AuthPageLayout";

/**
 * Opened from a login email. Staff approve their own login here; anyone can
 * say "this wasn't me", which logs them out everywhere and leads to choosing a
 * new password. Nothing happens on just opening the link (email scanners open
 * links too): it takes a button press.
 */
export function LoginCheckPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const info = useQuery(getLoginCheck, { token, lang: i18n.language });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<"APPROVED" | "REPORTED" | null>(null);
  const [resetPath, setResetPath] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const answer = async (a: "APPROVE" | "NOT_ME") => {
    setBusy(true);
    setFailed(false);
    try {
      const res = await answerLoginCheck({ token, answer: a });
      setResetPath(res.resetPath);
      setDone(a === "APPROVE" ? "APPROVED" : "REPORTED");
    } catch {
      setFailed(true);
      info.refetch();
    } finally {
      setBusy(false);
    }
  };

  const forgotLink = (
    <WaspRouterLink
      to={routes.RequestPasswordResetRoute.to}
      className="text-primary text-lg underline"
    >
      {t("auth.loginCheck.toForgot")}
    </WaspRouterLink>
  );

  const status = done ?? info.data?.status;
  const lang = i18n.language === "en" ? "en-GB" : "da-DK";

  return (
    <AuthPageLayout variant="password" title={t("auth.loginCheck.title")}>
      {info.isLoading && <p className="text-lg">{t("common.loading")}</p>}
      {info.error && !done && (
        <div className="flex flex-col gap-4">
          <p role="alert" className="text-lg">
            {t("auth.loginCheck.notFound")}
          </p>
          {forgotLink}
        </div>
      )}
      {info.data && (
        <div className="flex flex-col gap-6 text-lg">
          <div>
            <p className="mb-3">
              {t(
                info.data.kind === "APPROVAL"
                  ? "auth.loginCheck.approvalIntro"
                  : "auth.loginCheck.noticeIntro",
              )}
            </p>
            <dl className="bg-muted grid gap-1 rounded-md p-4">
              <div>
                <dt className="inline font-semibold">
                  {t("auth.loginCheck.when")}:
                </dt>{" "}
                <dd className="inline">
                  {new Date(info.data.createdAt).toLocaleString(lang, {
                    timeZone: "Europe/Copenhagen",
                    dateStyle: "full",
                    timeStyle: "short",
                  })}
                </dd>
              </div>
              <div>
                <dt className="inline font-semibold">
                  {t("auth.loginCheck.device")}:
                </dt>{" "}
                <dd className="inline">{info.data.device}</dd>
              </div>
              {info.data.ip && (
                <div>
                  <dt className="inline font-semibold">
                    {t("auth.loginCheck.ip")}:
                  </dt>{" "}
                  <dd className="inline break-all">{info.data.ip}</dd>
                </div>
              )}
            </dl>
          </div>

          {status === "APPROVED" && (
            <p
              role="status"
              className="rounded-md border-2 border-green-600 bg-green-50 p-4 font-medium text-green-900"
            >
              {t("auth.loginCheck.approved")}
            </p>
          )}

          {status === "REPORTED" && (
            <div className="flex flex-col gap-4">
              <p role="status" className="font-medium">
                {t("auth.loginCheck.reported")}
              </p>
              {resetPath ? (
                <Button
                  size="lg"
                  className="h-14 text-lg"
                  onClick={() => navigate(resetPath)}
                >
                  {t("auth.loginCheck.choosePassword")}
                </Button>
              ) : (
                forgotLink
              )}
            </div>
          )}

          {status === "EXPIRED" && (
            <div className="flex flex-col gap-4">
              <p>{t("auth.loginCheck.expired")}</p>
              {forgotLink}
            </div>
          )}

          {status === "PENDING" && (
            <div className="flex flex-col gap-4">
              {info.data.kind === "APPROVAL" ? (
                <Button
                  size="lg"
                  className="h-14 text-lg"
                  disabled={busy}
                  onClick={() => answer("APPROVE")}
                >
                  {t("auth.loginCheck.approve")}
                </Button>
              ) : (
                <p>{t("auth.loginCheck.noticeOk")}</p>
              )}
              <div className="border-border flex flex-col gap-2 border-t pt-4">
                <Button
                  variant="outline"
                  size="lg"
                  className="border-destructive text-destructive h-14 border-2 text-lg"
                  disabled={busy}
                  onClick={() => answer("NOT_ME")}
                >
                  {t("auth.loginCheck.notMe")}
                </Button>
                <p className="text-muted-foreground text-base">
                  {t("auth.loginCheck.notMeHint")}
                </p>
              </div>
            </div>
          )}

          {failed && (
            <p role="alert" className="text-destructive font-medium">
              {t("common.somethingWentWrong")}
            </p>
          )}
        </div>
      )}
    </AuthPageLayout>
  );
}
