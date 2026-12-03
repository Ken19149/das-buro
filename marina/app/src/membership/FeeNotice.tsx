import { useState } from "react";
import { useTranslation } from "react-i18next";
import { submitFeeClaim } from "wasp/client/operations";
import { formatDay } from "../booking/format";
import { bigInputClass, Field } from "../client/components/Field";
import { Button } from "../client/components/ui/button";
import { cn } from "../client/utils";
import type { FeeState } from "./fee";

/**
 * This year's membership fee: paid, not yet, or overdue, with "I have paid" so
 * the customer doesn't have to call. The office checks before it counts.
 */
export function FeeNotice({ fee }: { fee: FeeState }) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFailed(false);
    try {
      await submitFeeClaim({ message: message.trim() || undefined });
      setOpen(false);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  if (fee.paid)
    return (
      <p className="rounded-md bg-green-50 p-4 text-lg text-green-950">
        ✓ {t("fee.paid", { year: fee.year })}
      </p>
    );

  return (
    <div
      className={cn(
        "rounded-md bg-blue-50 p-4 text-lg text-blue-950",
        fee.overdue && "border-2 border-blue-700",
      )}
    >
      <p>
        {fee.overdue
          ? t("fee.overdue", { year: fee.year })
          : t("fee.notYet", {
              year: fee.year,
              date: formatDay(fee.dueDate, i18n.language),
            })}
      </p>
      {fee.claim === "PENDING" ? (
        <p role="status" className="mt-3 font-semibold">
          {t("fee.pending")}
        </p>
      ) : (
        <>
          {fee.claim === "REJECTED" && (
            <p className="mt-3 font-semibold">{t("fee.rejected")}</p>
          )}
          {open ? (
            <form onSubmit={send} className="mt-4 flex flex-col gap-4">
              <Field
                id="fee-message"
                label={t("fee.message")}
                hint={t("fee.messageHint")}
                optional
              >
                <input
                  id="fee-message"
                  className={bigInputClass}
                  value={message}
                  maxLength={500}
                  onChange={(e) => setMessage(e.target.value)}
                />
              </Field>
              {failed && (
                <p role="alert" className="text-destructive font-medium">
                  {t("common.somethingWentWrong")}
                </p>
              )}
              <div className="flex flex-wrap gap-3">
                <Button
                  type="submit"
                  size="lg"
                  className="h-14 text-lg"
                  disabled={busy}
                >
                  {t("fee.send")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  className="h-14 text-lg"
                  onClick={() => setOpen(false)}
                >
                  {t("common.cancel")}
                </Button>
              </div>
            </form>
          ) : (
            <Button
              size="lg"
              className="mt-4 h-14 text-lg"
              onClick={() => setOpen(true)}
            >
              {t("fee.claim", { year: fee.year })}
            </Button>
          )}
        </>
      )}
    </div>
  );
}
