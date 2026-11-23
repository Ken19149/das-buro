import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router";
import {
  cancelBooking,
  getMyBookings,
  startCheckout,
  useQuery,
} from "wasp/client/operations";
import { Link as WaspRouterLink, routes } from "wasp/client/router";
import { Button } from "../client/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../client/components/ui/dialog";
import { cn } from "../client/utils";
import {
  bookingErrorKey,
  formatClock,
  formatDay,
  formatInstant,
  formatKroner,
  formatMinutes,
} from "./format";
import type { MyBooking, MyBookingsResult } from "./operations";

const POLL_MS = 2000;
const POLL_FOR_MS = 60_000;

/**
 * /bookings — upcoming bookings. Query params show a banner after an action:
 *   ?paid=ID (back from MobilePay), ?unpaid=ID (payment abandoned),
 *   ?booked=ID, ?changed=ID
 */
export function MyBookingsPage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [params, setParams] = useSearchParams();
  const paidId = params.get("paid");
  // Back from MobilePay the webhook may arrive a moment after the redirect:
  // poll until the booking shows as confirmed (max one minute).
  const [polling, setPolling] = useState(!!paidId);
  const { data, isLoading } = useQuery(getMyBookings, undefined, {
    refetchInterval: polling ? POLL_MS : false,
  });
  useEffect(() => {
    if (!polling) return;
    const held = data?.bookings.find((x) => x.id === paidId)?.status === "HELD";
    if (data && !held) setPolling(false);
    const timer = setTimeout(() => setPolling(false), POLL_FOR_MS);
    return () => clearTimeout(timer);
  }, [polling, data, paidId]);
  const [notice, setNotice] = useState<string | null>(null);

  if (isLoading || !data) {
    return (
      <Shell>
        <p className="text-lg">{t("common.loading")}</p>
      </Shell>
    );
  }

  const upcoming = data.bookings.filter((b) => b.date >= data.today);
  const earlier = data.bookings.filter((b) => b.date < data.today).reverse();

  return (
    <Shell>
      <h1 className="mb-6 text-3xl font-bold">{t("myBookings.title")}</h1>
      <Banners data={data} params={params} notice={notice} />

      {upcoming.length === 0 && (
        <p className="mb-6 text-lg">{t("myBookings.none")}</p>
      )}
      <ul className="mb-8 flex flex-col gap-4">
        {upcoming.map((b) => (
          <BookingCard
            key={b.id}
            booking={b}
            data={data}
            onCancelled={(refunded) => {
              setParams({});
              setNotice(
                refunded
                  ? "myBookings.refundedBanner"
                  : "myBookings.cancelledBanner",
              );
            }}
          />
        ))}
      </ul>

      <WaspRouterLink to={routes.BookRoute.to}>
        <Button size="lg" className="h-14 w-full text-lg sm:w-auto">
          + {t("myBookings.bookNew")}
        </Button>
      </WaspRouterLink>

      {earlier.length > 0 && (
        <section className="mt-12">
          <h2 className="mb-4 text-xl font-semibold">
            {t("myBookings.earlier")}
          </h2>
          <ul className="flex flex-col gap-2">
            {earlier.map((b) => (
              <li key={b.id} className="text-muted-foreground text-lg">
                <span className="inline-block first-letter:uppercase">
                  {formatDay(b.date, lang)}
                </span>
                {" · "}
                {t(`booking.periods.${b.period}`)} · {b.boatName}
                {b.startMinutes !== null &&
                  ` · ${formatMinutes(b.startMinutes)}`}
              </li>
            ))}
          </ul>
        </section>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8 sm:py-12">
      {children}
    </main>
  );
}

function Banners({
  data,
  params,
  notice,
}: {
  data: MyBookingsResult;
  params: URLSearchParams;
  notice: string | null;
}) {
  const { t } = useTranslation();
  const find = (id: string | null) =>
    id ? data.bookings.find((b) => b.id === id) : undefined;

  let key: string | null = notice;
  let tone: "ok" | "wait" | "warn" = "ok";
  if (!key) {
    const paid = find(params.get("paid"));
    if (paid) {
      key =
        paid.status === "HELD"
          ? "myBookings.waitingBanner"
          : "myBookings.paidBanner";
      tone = paid.status === "HELD" ? "wait" : "ok";
    } else if (find(params.get("unpaid"))) {
      key = "myBookings.unpaidBanner";
      tone = "warn";
    } else if (params.get("booked")) {
      key = "myBookings.bookedBanner";
    } else if (params.get("changed")) {
      key = "myBookings.changedBanner";
    }
  }
  if (!key) return null;
  return (
    <p
      role="status"
      className={cn(
        "mb-6 rounded-md border-2 p-4 text-lg font-medium",
        tone === "ok" && "border-green-600 bg-green-50 text-green-900",
        tone === "wait" && "border-input bg-muted",
        tone === "warn" && "border-amber-500 bg-amber-50 text-amber-900",
      )}
    >
      {tone === "ok" && "✓ "}
      {t(key)}
    </p>
  );
}

function BookingCard({
  booking: b,
  data,
  onCancelled,
}: {
  booking: MyBooking;
  data: MyBookingsResult;
  onCancelled: (refunded: boolean) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const paidAndNoRefund =
    b.paymentStatus === "PAID" && data.refundPolicy === "NONE";

  const statusKey = `myBookings.status.${b.status}`;
  const priceText =
    b.paymentStatus === "REFUNDED"
      ? t("myBookings.refunded")
      : b.priceOre === 0
        ? t("myBookings.free")
        : b.paymentStatus === "PAID"
          ? t("myBookings.paid", { amount: formatKroner(b.priceOre, lang) })
          : t("booking.price", { amount: formatKroner(b.priceOre, lang) });

  return (
    <li className="border-border rounded-lg border p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 className="text-xl font-semibold first-letter:uppercase">
          {formatDay(b.date, lang, true)}
        </h2>
        <span
          className={cn(
            "rounded-full px-3 py-1 text-base font-semibold",
            b.status === "CONFIRMED"
              ? "bg-green-100 text-green-900"
              : "bg-amber-100 text-amber-900",
          )}
        >
          {t(statusKey)}
        </span>
      </div>
      <p className="mt-1 text-lg">
        {t(`booking.periods.${b.period}`)} {formatMinutes(b.blockStartMinutes)}–
        {formatMinutes(b.blockEndMinutes)}
        {" · "}
        {b.boatName} · {t(`cranes.${b.craneSize}`)}
      </p>
      <p className="mt-2 text-lg font-semibold">
        {b.startMinutes !== null
          ? t("myBookings.yourTime", { time: formatMinutes(b.startMinutes) })
          : t("myBookings.timePending", {
              date: formatInstant(new Date(b.changeDeadline), lang),
            })}
      </p>
      <p className="text-muted-foreground mt-1 text-lg">{priceText}</p>

      {errorKey && (
        <p role="alert" className="text-destructive mt-3 text-lg font-medium">
          {t(errorKey)}
        </p>
      )}

      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        {b.canPay && (
          <>
            <Button
              size="lg"
              className="h-14 text-lg"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setErrorKey(null);
                try {
                  const { url } = await startCheckout({
                    bookingId: b.id,
                    lang: lang === "en" ? "en" : "da",
                  });
                  window.location.assign(url);
                } catch (err) {
                  setErrorKey(bookingErrorKey(err));
                  setBusy(false);
                }
              }}
            >
              {t("myBookings.payNow")}
            </Button>
            {b.holdExpiresAt && (
              <p className="text-muted-foreground self-center text-base">
                {t("myBookings.payBefore", {
                  time: formatClock(new Date(b.holdExpiresAt), lang),
                })}
              </p>
            )}
          </>
        )}
        {b.canChange && b.status === "CONFIRMED" && (
          <Button
            variant="outline"
            size="lg"
            className="h-14 text-lg"
            onClick={() => navigate(`${routes.BookRoute.to}?change=${b.id}`)}
          >
            {t("myBookings.change")}
          </Button>
        )}
        {b.canChange && (
          <Button
            variant="outline"
            size="lg"
            className="h-14 text-lg"
            onClick={() => setConfirming(true)}
          >
            {t("myBookings.cancel")}
          </Button>
        )}
      </div>
      {!b.canChange &&
        (b.status === "CONFIRMED" || b.status === "HELD") &&
        data.officePhone && (
          <p className="text-muted-foreground mt-3 text-base">
            {t("myBookings.cannotChange", { phone: data.officePhone })}
          </p>
        )}

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-2xl">
              {t("myBookings.cancelTitle")}
            </DialogTitle>
            <DialogDescription className="text-lg">
              <span className="inline-block first-letter:uppercase">
                {formatDay(b.date, lang)}
              </span>
              , {t(`booking.periods.${b.period}`).toLowerCase()} · {b.boatName}
              {b.paymentStatus === "PAID" && (
                <span className="mt-3 block font-semibold">
                  {paidAndNoRefund
                    ? t("myBookings.cancelNoRefund")
                    : t("myBookings.cancelRefund")}
                </span>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex flex-col gap-3 sm:flex-col">
            <Button
              variant="destructive"
              size="lg"
              className="h-14 text-lg"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setErrorKey(null);
                try {
                  const res = await cancelBooking({ bookingId: b.id });
                  setConfirming(false);
                  onCancelled(res.refunded);
                } catch (err) {
                  setErrorKey(bookingErrorKey(err));
                  setConfirming(false);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {t("myBookings.cancelYes")}
            </Button>
            <Button
              variant="outline"
              size="lg"
              className="h-14 text-lg"
              onClick={() => setConfirming(false)}
            >
              {t("myBookings.cancelNo")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </li>
  );
}
