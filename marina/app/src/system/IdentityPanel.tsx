import { Lock, LockOpen } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  confirmIdentity,
  getIdentityStatus,
  useQuery,
} from "wasp/client/operations";
import { Link, routes } from "wasp/client/router";
import { bigInputClass } from "../client/components/Field";
import { Button } from "../client/components/ui/button";

/** The code in a failed operation's error (HttpError data.code). */
export const errorCode = (err: unknown) =>
  (err as { data?: { code?: string } })?.data?.code ?? "";

/** Whether system changes are unlocked right now. */
export function useUnlocked() {
  const { data, refetch } = useQuery(getIdentityStatus);
  const unlocked = !!data?.unlockedUntil && data.unlockedUntil > Date.now();
  return { unlocked, status: data, refetch };
}

/**
 * "Confirm it's you": a code from the authenticator app unlocks system changes
 * for 10 minutes (src/system/guard.ts).
 */
export function IdentityPanel() {
  const { t } = useTranslation();
  const { unlocked, status, refetch } = useUnlocked();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (!status) return null;

  if (unlocked)
    return (
      <p
        role="status"
        className="rounded-md bg-green-50 p-4 text-lg font-medium text-green-900"
      >
        <LockOpen className="mr-2 inline size-5" aria-hidden />
        {t("office.identity.ok", {
          time: new Date(status.unlockedUntil!).toLocaleTimeString("da-DK", {
            timeZone: "Europe/Copenhagen",
            hour: "2-digit",
            minute: "2-digit",
          }),
        })}
      </p>
    );

  return (
    <section className="rounded-md border-2 border-amber-500 bg-amber-50 p-5 text-amber-950">
      <h2 className="mb-2 flex items-center gap-2 text-xl font-semibold">
        <Lock className="size-5" aria-hidden />
        {t("office.identity.title")}
      </h2>
      {!status.appEnabled ? (
        <>
          <p className="mb-3 text-lg">{t("office.identity.needApp")}</p>
          <Link
            to={routes.AccountRoute.to}
            className="text-lg font-semibold underline"
          >
            {t("office.identity.toAccount")}
          </Link>
        </>
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            try {
              await confirmIdentity({ code });
              setCode("");
              await refetch();
            } catch (err) {
              setError(
                errorCode(err) === "TOTP_LIMIT"
                  ? "office.identity.limit"
                  : "office.identity.wrong",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <p className="text-lg">{t("office.identity.intro")}</p>
          <label htmlFor="identity-code" className="text-lg font-semibold">
            {t("office.identity.code")}
          </label>
          <div className="flex flex-wrap gap-3">
            <input
              id="identity-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              className={bigInputClass + " max-w-48 bg-white tracking-widest"}
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
            <Button
              type="submit"
              className="h-14 px-6 text-lg"
              disabled={busy || !code.trim()}
            >
              {t("office.identity.confirm")}
            </Button>
          </div>
          {error && (
            <p role="alert" className="text-destructive text-lg font-medium">
              {t(error)}
            </p>
          )}
        </form>
      )}
    </section>
  );
}
