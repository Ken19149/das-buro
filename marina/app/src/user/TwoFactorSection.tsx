import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  confirmTwoFactorSetup,
  disableTwoFactor,
  getTwoFactorStatus,
  startTwoFactorSetup,
  useQuery,
} from "wasp/client/operations";
import { bigInputClass, Field } from "../client/components/Field";
import { Button } from "../client/components/ui/button";

type Step =
  | { kind: "idle" }
  | { kind: "scan"; secret: string; qrSvg: string }
  | { kind: "codes"; codes: string[] }
  | { kind: "disabling" };

/**
 * Staff only: log in with a code from an authenticator app instead of
 * approving each login by email.
 */
export function TwoFactorSection() {
  const { t } = useTranslation();
  const { data: status, refetch } = useQuery(getTwoFactorStatus);
  const [step, setStep] = useState<Step>({ kind: "idle" });
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErrorKey(null);
    try {
      await fn();
    } catch (err) {
      const msg = `${(err as Error)?.message ?? ""} ${JSON.stringify(
        (err as { data?: unknown })?.data ?? null,
      )}`;
      setErrorKey(
        msg.includes("TOTP_WRONG_CODE")
          ? "account.twoFactor.wrongCode"
          : "common.somethingWentWrong",
      );
    } finally {
      setBusy(false);
    }
  };

  if (!status) return null;

  const codeField = (
    <Field id="totp-code" label={t("account.twoFactor.codeLabel")}>
      <input
        id="totp-code"
        className={`${bigInputClass} text-2xl tracking-widest`}
        inputMode="numeric"
        autoComplete="one-time-code"
        value={code}
        onChange={(e) => {
          setCode(e.target.value);
          setErrorKey(null);
        }}
      />
    </Field>
  );
  const error = errorKey && (
    <p role="alert" className="text-destructive text-lg font-medium">
      {t(errorKey)}
    </p>
  );

  return (
    <section className="border-border border-t pt-8">
      <h2 className="mb-2 text-2xl font-semibold">
        {t("account.twoFactor.title")}
      </h2>

      {step.kind === "codes" ? (
        <div className="flex flex-col gap-4 text-lg">
          <p className="rounded-md border-2 border-green-600 bg-green-50 p-4 font-medium text-green-900">
            ✓ {t("account.twoFactor.enabled")}
          </p>
          <p>{t("account.twoFactor.codesIntro")}</p>
          <ul className="bg-muted grid grid-cols-2 gap-2 rounded-md p-4 font-mono text-xl">
            {step.codes.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          <Button
            size="lg"
            className="h-14 text-lg"
            onClick={() => setStep({ kind: "idle" })}
          >
            {t("account.twoFactor.codesSaved")}
          </Button>
        </div>
      ) : status.enabled ? (
        <div className="flex flex-col gap-4 text-lg">
          <p>
            {t("account.twoFactor.on", { count: status.recoveryCodesLeft })}
          </p>
          {step.kind === "disabling" ? (
            <form
              className="flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  await disableTwoFactor({ code });
                  setCode("");
                  setStep({ kind: "idle" });
                  await refetch();
                });
              }}
            >
              {codeField}
              {error}
              <div className="flex flex-wrap gap-3">
                <Button
                  type="submit"
                  size="lg"
                  variant="outline"
                  className="border-destructive text-destructive h-14 border-2 text-lg"
                  disabled={busy || code.trim().length < 6}
                >
                  {t("account.twoFactor.disable")}
                </Button>
                <Button
                  type="button"
                  size="lg"
                  variant="ghost"
                  className="h-14 text-lg"
                  onClick={() => setStep({ kind: "idle" })}
                >
                  {t("common.cancel")}
                </Button>
              </div>
            </form>
          ) : (
            <Button
              variant="outline"
              size="lg"
              className="h-14 self-start text-lg"
              onClick={() => setStep({ kind: "disabling" })}
            >
              {t("account.twoFactor.disable")}
            </Button>
          )}
        </div>
      ) : step.kind === "scan" ? (
        <form
          className="flex flex-col gap-4 text-lg"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              const res = await confirmTwoFactorSetup({ code });
              setCode("");
              setStep({ kind: "codes", codes: res.recoveryCodes });
              await refetch();
            });
          }}
        >
          <ol className="list-decimal space-y-2 pl-6">
            <li>{t("account.twoFactor.step1")}</li>
            <li>{t("account.twoFactor.step2")}</li>
          </ol>
          <img
            alt={t("account.twoFactor.qrAlt")}
            className="size-56 self-center rounded-md border bg-white"
            src={`data:image/svg+xml;utf8,${encodeURIComponent(step.qrSvg)}`}
          />
          <p className="text-base">
            {t("account.twoFactor.manual")}{" "}
            <span className="bg-muted rounded px-1 font-mono break-all">
              {step.secret}
            </span>
          </p>
          <p>{t("account.twoFactor.step3")}</p>
          {codeField}
          {error}
          <div className="flex flex-wrap gap-3">
            <Button
              type="submit"
              size="lg"
              className="h-14 text-lg"
              disabled={busy || code.trim().length < 6}
            >
              {t("account.twoFactor.confirm")}
            </Button>
            <Button
              type="button"
              size="lg"
              variant="ghost"
              className="h-14 text-lg"
              onClick={() => setStep({ kind: "idle" })}
            >
              {t("common.cancel")}
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-col gap-4 text-lg">
          <p className="text-muted-foreground">
            {t("account.twoFactor.intro")}
          </p>
          {error}
          <Button
            size="lg"
            className="h-14 self-start text-lg"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const res = await startTwoFactorSetup();
                setCode("");
                setStep({ kind: "scan", ...res });
              })
            }
          >
            {t("account.twoFactor.start")}
          </Button>
        </div>
      )}
    </section>
  );
}
