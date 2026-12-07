import { Lock } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { type AuthUser } from "wasp/auth";
import {
  adminSendLoginInvite,
  adminUpdateUser,
  cancelBooking,
  createBoat,
  getPriceInfo,
  getUserDetail,
  resetTwoFactor,
  updateUserRole,
  useQuery,
} from "wasp/client/operations";
import {
  MembershipCell,
  RemoveUserButton,
} from "../admin/dashboards/users/UsersTable";
import { DefaultLayout } from "../admin/layout/DefaultLayout";
import { BoatForm } from "../boats/BoatForm";
import {
  bookingErrorKey,
  formatDay,
  formatKroner,
  formatMinutes,
} from "../booking/format";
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
import { fieldErrors, profileSchema } from "../onboarding/schemas";
import { BoatItem } from "../user/AccountPage";
import { canResetApp, canSetRole, ROLES } from "../shared/roles";
import { errorCode, IdentityPanel } from "../system/IdentityPanel";
import { Link as WaspLink, routes } from "wasp/client/router";
import type { UserBooking, UserDetail } from "./users";

/**
 * /admin/users/:userId — one customer: contact details (editable), membership,
 * boats, upcoming bookings (cancel) and booking history.
 */
export function UserPage({ user }: { user: AuthUser }) {
  const { t } = useTranslation();
  const { userId } = useParams();
  const { data, isLoading, error } = useQuery(
    getUserDetail,
    { userId: userId! },
    { enabled: !!userId },
  );

  return (
    <DefaultLayout user={user} adminOnly>
      <nav className="mb-4 text-base print:hidden">
        <Link to="/admin/users" className="text-primary underline">
          ← {t("office.userPage.back")}
        </Link>
      </nav>
      {isLoading && <p className="text-lg">{t("common.loading")}</p>}
      {error && <p className="text-lg">{t("office.userPage.notFound")}</p>}
      {data && <UserView u={data} me={user} />}
    </DefaultLayout>
  );
}

function UserView({ u, me }: { u: UserDetail; me: AuthUser }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [addingBoat, setAddingBoat] = useState(false);
  const active = u.bookings.filter(
    (b) =>
      (b.status === "CONFIRMED" || b.status === "HELD") && b.date >= u.today,
  );
  const history = u.bookings.filter((b) => !active.includes(b));
  const noShows = u.bookings.filter((b) => b.status === "NO_SHOW").length;

  return (
    <div className="flex max-w-4xl flex-col gap-10">
      <header>
        <h1 className="text-3xl font-bold">{u.fullName ?? u.email ?? "—"}</h1>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-lg">
          <dt className="text-muted-foreground">
            {t("office.userPage.customerNumber")}
          </dt>
          <dd className="font-semibold">{u.customerNumber}</dd>
          <dt className="text-muted-foreground">
            {t("office.userPage.userId")}
          </dt>
          <dd className="font-mono text-sm break-all select-all sm:text-base">
            {u.id}
          </dd>
          <dt className="text-muted-foreground">
            {t("office.userPage.created")}
          </dt>
          <dd>
            {new Date(u.createdAt).toLocaleDateString("da-DK", {
              timeZone: "Europe/Copenhagen",
            })}
          </dd>
          <dt className="text-muted-foreground">{t("office.users.role")}</dt>
          <dd>
            <RoleField u={u} me={me} />
          </dd>
          {noShows > 0 && (
            <>
              <dt className="text-muted-foreground">
                {t("office.users.noShows")}
              </dt>
              <dd className="font-semibold text-blue-800">{noShows}</dd>
            </>
          )}
        </dl>
        <p className="text-muted-foreground mt-2 text-base">
          {t("office.userPage.idHint")}
        </p>
        {u.deletedAt && (
          <p className="bg-muted mt-4 rounded-md p-4 text-lg font-medium">
            {t("office.userPage.removed", {
              date: new Date(u.deletedAt).toLocaleDateString("da-DK", {
                timeZone: "Europe/Copenhagen",
              }),
            })}
          </p>
        )}
      </header>

      {!u.deletedAt && <DetailsForm u={u} />}

      {!u.deletedAt && u.role !== "CUSTOMER" && <LoginSecurity u={u} me={me} />}

      {!u.deletedAt && u.role === "CUSTOMER" && (
        <section>
          <h2 className="mb-3 text-2xl font-semibold">
            {t("office.users.membership")}
          </h2>
          <MembershipCell
            userId={u.id}
            memberNumber={u.membership?.memberNumber ?? null}
            inactive={u.membership?.status === "INACTIVE"}
            paidYear={u.membership?.paidYear ?? null}
          />
        </section>
      )}

      {!u.deletedAt && (
        <section className="max-w-2xl">
          <h2 className="mb-3 text-2xl font-semibold">
            {t("office.userPage.boats")}
          </h2>
          {u.boats.length === 0 && (
            <p className="text-lg">{t("office.userPage.noBoats")}</p>
          )}
          <ul className="flex flex-col gap-3">
            {u.boats.map((b) => (
              <BoatItem key={b.id} boat={b} forUserId={u.id} />
            ))}
          </ul>
          {addingBoat ? (
            <div className="border-border mt-6 rounded-md border p-4 sm:p-6">
              <h3 className="mb-6 text-xl font-semibold">
                {t("account.addBoat")}
              </h3>
              <BoatForm
                submitLabel={t("common.save")}
                onSubmit={async (boat) => {
                  await createBoat({ ...boat, forUserId: u.id });
                  setAddingBoat(false);
                }}
              />
              <Button
                variant="outline"
                size="lg"
                className="mt-3 h-14 w-full text-lg"
                onClick={() => setAddingBoat(false)}
              >
                {t("common.cancel")}
              </Button>
            </div>
          ) : (
            <Button
              variant="outline"
              size="lg"
              className="mt-4 h-12 text-base"
              onClick={() => setAddingBoat(true)}
            >
              + {t("account.addBoat")}
            </Button>
          )}
        </section>
      )}

      <section>
        <h2 className="mb-3 text-2xl font-semibold">
          {t("office.userPage.upcoming")}
        </h2>
        {active.length === 0 ? (
          <p className="text-lg">{t("office.userPage.noUpcoming")}</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {active.map((b) => (
              <UpcomingBooking key={b.id} b={b} />
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-2xl font-semibold">
          {t("office.userPage.history")}
        </h2>
        {history.length === 0 ? (
          <p className="text-lg">{t("office.userPage.noHistory")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-base">
              <thead className="border-border border-b">
                <tr>
                  <th className="p-3 font-semibold">
                    {t("office.userPage.day")}
                  </th>
                  <th className="p-3 font-semibold">
                    {t("office.userPage.boats")}
                  </th>
                  <th className="p-3 font-semibold">
                    {t("office.userPage.status")}
                  </th>
                  <th className="p-3 font-semibold">
                    {t("office.userPage.price")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {history.map((b) => (
                  <tr
                    key={b.id}
                    className="border-border border-b align-top last:border-0"
                  >
                    <td className="p-3">
                      <span className="inline-block first-letter:uppercase">
                        {formatDay(b.date, lang)}
                      </span>
                      <div className="text-muted-foreground text-sm">
                        {t(`booking.periods.${b.period}`)}
                        {b.startMinutes !== null &&
                          b.status !== "CANCELLED" &&
                          ` · ${formatMinutes(b.startMinutes)}`}
                        {" · "}
                        {b.craneName}
                      </div>
                    </td>
                    <td className="p-3">{b.boatName}</td>
                    <td className="p-3">
                      <StatusText b={b} />
                    </td>
                    <td className="p-3">
                      <PriceText b={b} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="flex flex-wrap items-start gap-4 border-t pt-6">
        <Link
          to={`/admin/log?user=${u.id}`}
          className="text-primary text-lg underline"
        >
          {t("office.userPage.log")}
        </Link>
        {!u.deletedAt && me.id !== u.id && (
          <RemoveUserButton userId={u.id} name={u.fullName ?? u.email ?? ""} />
        )}
      </section>
    </div>
  );
}

function StatusText({ b }: { b: UserBooking }) {
  const { t } = useTranslation();
  if (b.status !== "CANCELLED")
    return (
      <span
        className={cn(b.status === "NO_SHOW" && "font-semibold text-blue-800")}
      >
        {t(`office.status.${b.status}`)}
      </span>
    );
  return (
    <span>
      <span className="text-destructive font-medium">
        {t("office.userPage.cancelled")}
      </span>
      <div className="text-muted-foreground text-sm">
        {b.cancelledBy === "CUSTOMER"
          ? t("office.userPage.byCustomer")
          : b.cancelledBy
            ? t("office.userPage.byStaff", { name: b.cancelledBy })
            : null}
        {b.cancelledAt &&
          ` · ${new Date(b.cancelledAt).toLocaleDateString("da-DK", {
            timeZone: "Europe/Copenhagen",
          })}`}
      </div>
    </span>
  );
}

function PriceText({ b }: { b: UserBooking }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const amount =
    b.priceOre === 0
      ? b.freeLift
        ? t("office.userPage.freeLift")
        : t("myBookings.free")
      : `${formatKroner(b.priceOre, lang)} kr.`;
  return (
    <span>
      {amount}
      {b.priceOre > 0 && (
        <div className="text-muted-foreground text-sm">
          {t(`office.payment.${b.paymentStatus}`)}
        </div>
      )}
      {b.noShowFeeOre !== null && b.status === "NO_SHOW" && (
        <div className="text-sm text-blue-800">
          {t("office.day.noShowFee", {
            amount: formatKroner(b.noShowFeeOre, lang),
          })}
        </div>
      )}
    </span>
  );
}

function UpcomingBooking({ b }: { b: UserBooking }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [done, setDone] = useState<"doneCancelled" | "doneRefunded" | null>(
    null,
  );

  return (
    <li className="border-border rounded-md border p-4 text-lg">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="font-semibold first-letter:uppercase">
            {formatDay(b.date, lang, true)}
          </div>
          <div>
            {t(`booking.periods.${b.period}`)}
            {b.startMinutes !== null &&
              ` · ${
                b.timeIsFinal
                  ? t("office.userPage.time", {
                      time: formatMinutes(b.startMinutes),
                    })
                  : t("office.userPage.expected", {
                      time: formatMinutes(b.startMinutes),
                    })
              }`}
          </div>
          <div className="text-muted-foreground">
            {b.boatName} · {b.craneName}
            {b.bookedByOffice && ` · ${t("office.day.bookedByStaff")}`}
          </div>
          <div className="text-muted-foreground">
            <PriceText b={b} />
          </div>
        </div>
        <span
          className={cn(
            "rounded-full px-3 py-1 text-base font-semibold",
            b.status === "CONFIRMED"
              ? "bg-green-100 text-green-900"
              : "bg-blue-100 text-blue-900",
          )}
        >
          {t(`office.status.${b.status}`)}
        </span>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button asChild variant="outline" size="lg" className="h-12 text-base">
          <Link to={`/admin?date=${b.date}`}>
            {t("office.userPage.openDay")}
          </Link>
        </Button>
        <Button
          variant="ghost"
          size="lg"
          className="text-destructive h-12 text-base"
          onClick={() => {
            setConfirming(true);
            setErrorKey(null);
          }}
        >
          {t("office.day.cancel")}
        </Button>
      </div>
      {done && (
        <p role="status" className="mt-3 font-medium text-green-800">
          ✓ {t(`office.userPage.${done}`)}
        </p>
      )}

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-2xl">
              {t("office.day.cancelTitle")}
            </DialogTitle>
            <DialogDescription className="text-lg">
              <span className="inline-block first-letter:uppercase">
                {formatDay(b.date, lang)}
              </span>
              , {t(`booking.periods.${b.period}`).toLowerCase()} · {b.boatName}
              <span className="mt-3 block">{t("office.day.cancelText")}</span>
            </DialogDescription>
          </DialogHeader>
          {errorKey && (
            <p role="alert" className="text-destructive text-lg font-medium">
              {t(errorKey)}
            </p>
          )}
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
                  setDone(res.refunded ? "doneRefunded" : "doneCancelled");
                } catch (err) {
                  setErrorKey(bookingErrorKey(err));
                } finally {
                  setBusy(false);
                }
              }}
            >
              {t("office.day.cancelYes")}
            </Button>
            <Button
              variant="outline"
              size="lg"
              className="h-14 text-lg"
              onClick={() => setConfirming(false)}
            >
              {t("office.day.cancelNo")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </li>
  );
}

function DetailsForm({ u }: { u: UserDetail }) {
  const { t } = useTranslation();
  const { data: priceInfo } = useQuery(getPriceInfo);
  const [editing, setEditing] = useState(false);
  const [f, setF] = useState({
    fullName: u.fullName ?? "",
    phone: u.phone ?? "",
    email: u.email ?? "",
    preferredLanguage: u.preferredLanguage,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<"saved" | "invited" | null>(null);
  const set = (key: keyof typeof f, value: string) => {
    setF((x) => ({ ...x, [key]: value }));
    setErrors((e) => {
      const { [key]: _gone, ...rest } = e;
      return rest;
    });
    setSaved(null);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = profileSchema.safeParse(f);
    const next = parsed.success ? {} : fieldErrors(parsed.error);
    const mail = f.email.trim();
    // Phone customers may have no email; anyone with a login needs one.
    if (mail ? !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail) : u.hasLogin)
      next.email = "validation.emailInvalid";
    if (Object.keys(next).length > 0) return setErrors(next);
    setBusy(true);
    try {
      const res = await adminUpdateUser({
        userId: u.id,
        fullName: f.fullName,
        phone: f.phone,
        email: mail,
        preferredLanguage: f.preferredLanguage,
      });
      setEditing(false);
      setSaved(res.invited ? "invited" : "saved");
    } catch (err) {
      const code =
        (err as { data?: { code?: string } })?.data?.code ??
        (err as Error)?.message;
      setErrors(
        code === "EMAIL_TAKEN"
          ? { email: "office.userPage.emailTaken" }
          : { _: "common.somethingWentWrong" },
      );
    } finally {
      setBusy(false);
    }
  };

  if (!editing)
    return (
      <section>
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <h2 className="text-2xl font-semibold">
            {t("office.userPage.details")}
          </h2>
          <Button
            variant="outline"
            size="lg"
            className="h-12 text-base"
            onClick={() => {
              setEditing(true);
              setSaved(null);
            }}
          >
            {t("office.userPage.edit")}
          </Button>
        </div>
        {saved && (
          <p role="status" className="mb-3 text-lg font-medium text-green-800">
            ✓{" "}
            {saved === "invited"
              ? t("office.userPage.savedInvited")
              : t("office.userPage.saved")}
          </p>
        )}
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-lg">
          <dt className="text-muted-foreground">{t("account.name")}</dt>
          <dd>{u.fullName ?? "—"}</dd>
          <dt className="text-muted-foreground">{t("account.phone")}</dt>
          <dd>
            {u.phone ? (
              <a
                href={`tel:${u.phone.replace(/\s/g, "")}`}
                className="text-primary underline"
              >
                {u.phone}
              </a>
            ) : (
              "—"
            )}
          </dd>
          <dt className="text-muted-foreground">
            {t("office.userPage.email")}
          </dt>
          <dd className="break-all">{u.email ?? "—"}</dd>
          <dt className="text-muted-foreground">
            {t("office.userPage.login")}
          </dt>
          <dd>
            {u.hasLogin ? (
              <span className="flex flex-col items-start gap-2">
                {t("office.userPage.hasLogin")}
                <InviteButton userId={u.id} />
              </span>
            ) : (
              <span className="text-muted-foreground">
                {t("office.userPage.noLogin")}
              </span>
            )}
          </dd>
          {priceInfo?.englishEnabled && (
            <>
              <dt className="text-muted-foreground">
                {t("office.userPage.language")}
              </dt>
              <dd>{t(`office.userPage.languages.${u.preferredLanguage}`)}</dd>
            </>
          )}
        </dl>
      </section>
    );

  const field = (
    key: "fullName" | "phone" | "email",
    label: string,
    type = "text",
  ) => (
    <label className="flex flex-col gap-1 text-lg">
      <span className="font-medium">{label}</span>
      <input
        type={type}
        className={cn(
          "border-input bg-background h-12 rounded-md border px-3 text-lg",
          errors[key] && "border-destructive",
        )}
        value={f[key]}
        onChange={(e) => set(key, e.target.value)}
        aria-invalid={!!errors[key]}
      />
      {errors[key] && (
        <span className="text-destructive text-base">{t(errors[key])}</span>
      )}
    </label>
  );

  return (
    <section className="max-w-xl">
      <h2 className="mb-4 text-2xl font-semibold">
        {t("office.userPage.details")}
      </h2>
      <form className="flex flex-col gap-4" onSubmit={save} noValidate>
        {field("fullName", t("account.name"))}
        {field("phone", t("account.phone"), "tel")}
        {field("email", t("office.userPage.email"), "email")}
        {f.email.trim().toLowerCase() !== (u.email ?? "") &&
          f.email.trim() !== "" && (
            <p className="rounded-md bg-blue-50 p-3 text-base text-blue-950">
              {u.hasLogin
                ? t("office.userPage.emailChangeNote")
                : t("office.userPage.emailInviteNote")}
            </p>
          )}
        {priceInfo?.englishEnabled && (
          <label className="flex flex-col gap-1 text-lg">
            <span className="font-medium">{t("office.userPage.language")}</span>
            <select
              className="border-input bg-background h-12 rounded-md border px-3 text-lg"
              value={f.preferredLanguage}
              onChange={(e) => set("preferredLanguage", e.target.value)}
            >
              <option value="da">{t("office.userPage.languages.da")}</option>
              <option value="en">{t("office.userPage.languages.en")}</option>
            </select>
          </label>
        )}
        {errors._ && (
          <p role="alert" className="text-destructive text-lg">
            {t(errors._)}
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          <Button
            type="submit"
            size="lg"
            className="h-14 text-lg"
            disabled={busy}
          >
            {t("common.save")}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="h-14 text-lg"
            onClick={() => {
              setEditing(false);
              setErrors({});
              setF({
                fullName: u.fullName ?? "",
                phone: u.phone ?? "",
                email: u.email ?? "",
                preferredLanguage: u.preferredLanguage,
              });
            }}
          >
            {t("common.cancel")}
          </Button>
        </div>
      </form>
    </section>
  );
}

/** Email the customer a link to choose their password (again). */
function InviteButton({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const [state, setState] = useState<"idle" | "busy" | "sent" | "error">(
    "idle",
  );
  if (state === "sent")
    return (
      <span role="status" className="text-base font-medium text-green-800">
        ✓ {t("office.userPage.inviteSent")}
      </span>
    );
  return (
    <span className="flex flex-col items-start gap-1">
      <Button
        variant="outline"
        size="sm"
        className="h-10 text-base"
        disabled={state === "busy"}
        onClick={async () => {
          setState("busy");
          try {
            await adminSendLoginInvite({ userId });
            setState("sent");
          } catch {
            setState("error");
          }
        }}
      >
        {t("office.userPage.sendInvite")}
      </Button>
      {state === "error" && (
        <span role="alert" className="text-destructive text-base">
          {t("common.somethingWentWrong")}
        </span>
      )}
    </span>
  );
}

/** Role: a choice limited to the roles this admin may give, and what it means. */
function RoleField({ u, me }: { u: UserDetail; me: AuthUser }) {
  const { t } = useTranslation();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const choices = ROLES.filter((r) => r === u.role || canSetRole(me, u, r));
  const fixed = !!u.deletedAt || me.id === u.id || choices.length < 2;
  return (
    <div className="flex flex-col gap-1">
      {fixed ? (
        <span className="font-semibold">
          {t(`office.users.roles.${u.role}`)}
        </span>
      ) : (
        <select
          aria-label={t("office.users.role")}
          className="border-input bg-background h-11 max-w-xs rounded-md border px-2 text-base"
          value={u.role}
          disabled={busy}
          onChange={async (e) => {
            setError("");
            setBusy(true);
            try {
              await updateUserRole({
                id: u.id,
                role: e.target.value as UserDetail["role"],
              });
            } catch (err) {
              const code = errorCode(err);
              setError(
                code === "IDENTITY_REQUIRED" || code === "APP_REQUIRED"
                  ? "office.userPage.roleNeedsCode"
                  : code === "LAST_OWNER"
                    ? "office.userPage.lastOwner"
                    : "common.somethingWentWrong",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          {choices.map((r) => (
            <option key={r} value={r}>
              {t(`office.users.roles.${r}`)}
              {r === "ADMIN" || r === "OWNER" ? " 🔒" : ""}
            </option>
          ))}
        </select>
      )}
      <span className="text-muted-foreground text-base">
        {t(`office.roles.descriptions.${u.role}`)}{" "}
        <WaspLink to={routes.AdminRolesRoute.to} className="underline">
          {t("office.userPage.allRoles")}
        </WaspLink>
      </span>
      {error && (
        <span role="alert" className="text-destructive text-base font-medium">
          {t(error)}
        </span>
      )}
      {error === "office.userPage.roleNeedsCode" && <IdentityPanel />}
    </div>
  );
}

/**
 * Staff: how they log in, and resetting the authenticator app when they have
 * lost their phone and recovery codes (back to email approval).
 */
function LoginSecurity({ u, me }: { u: UserDetail; me: AuthUser }) {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; key: string } | null>(null);
  const allowed = me.id !== u.id && canResetApp(me, u);
  const needsCode = u.role === "ADMIN" || u.role === "OWNER";
  return (
    <section className="max-w-2xl">
      <h2 className="mb-3 text-2xl font-semibold">
        {t("office.userPage.loginSecurity")}
      </h2>
      <p className="mb-3 text-lg">
        {u.totpEnabled
          ? t("office.userPage.totpOn")
          : t("office.userPage.totpOff")}
      </p>
      {u.totpEnabled && allowed && (
        <>
          <p className="text-muted-foreground mb-3 text-base">
            {t("office.userPage.totpResetHint")}
          </p>
          {confirming ? (
            <div className="flex flex-wrap gap-3">
              <Button
                variant="outline"
                className="border-destructive text-destructive h-12 border-2 text-base"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setMsg(null);
                  try {
                    await resetTwoFactor({ userId: u.id });
                    setMsg({ ok: true, key: "office.userPage.totpResetDone" });
                  } catch (err) {
                    const code = errorCode(err);
                    setMsg({
                      ok: false,
                      key:
                        code === "IDENTITY_REQUIRED" || code === "APP_REQUIRED"
                          ? "office.userPage.roleNeedsCode"
                          : "common.somethingWentWrong",
                    });
                  } finally {
                    setBusy(false);
                    setConfirming(false);
                  }
                }}
              >
                {t("office.userPage.totpResetConfirm")}
              </Button>
              <Button
                variant="ghost"
                className="h-12 text-base"
                onClick={() => setConfirming(false)}
              >
                {t("common.cancel")}
              </Button>
            </div>
          ) : (
            <Button
              variant="outline"
              className="h-12 text-base"
              onClick={() => setConfirming(true)}
            >
              {needsCode && <Lock className="mr-1 size-4" aria-hidden />}
              {t("office.userPage.totpReset")}
            </Button>
          )}
        </>
      )}
      {u.totpEnabled && !allowed && me.id !== u.id && (
        <p className="text-muted-foreground text-base">
          {t("office.userPage.totpResetOwnerOnly")}
        </p>
      )}
      {msg && (
        <p
          role={msg.ok ? "status" : "alert"}
          className={cn(
            "mt-3 text-lg font-medium",
            msg.ok ? "text-green-800" : "text-destructive",
          )}
        >
          {t(msg.key)}
        </p>
      )}
      {msg?.key === "office.userPage.roleNeedsCode" && (
        <div className="mt-3">
          <IdentityPanel />
        </div>
      )}
    </section>
  );
}
