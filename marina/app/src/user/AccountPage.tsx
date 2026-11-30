import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  archiveBoat,
  createBoat,
  deleteMyAccount,
  getMyProfile,
  updateBoat,
  updateProfile,
  useQuery,
} from "wasp/client/operations";
import { Link as WaspRouterLink, routes } from "wasp/client/router";
import { BoatForm } from "../boats/BoatForm";
import { bigInputClass, Field } from "../client/components/Field";
import { Button } from "../client/components/ui/button";
import type { MyBoat, MyProfile } from "../onboarding/operations";
import {
  fieldErrors,
  profileSchema,
  withoutError,
} from "../onboarding/schemas";
import { boatTypeText, cradleText } from "../boats/boatText";
import { TwoFactorSection } from "./TwoFactorSection";

/** /account — the customer's own details, membership and boats (editable). */
export function AccountPage() {
  const { t } = useTranslation();
  const { data: profile, isLoading } = useQuery(getMyProfile);
  const [addingBoat, setAddingBoat] = useState(false);

  if (isLoading || !profile) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-10 text-lg">
        {t("common.loading")}
      </main>
    );
  }

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-10 px-4 py-10">
      <h1 className="text-3xl font-bold">{t("account.title")}</h1>

      <DetailsSection profile={profile} />

      <section>
        <h2 className="mb-4 text-2xl font-semibold">{t("account.boats")}</h2>
        {profile.boats.length === 0 && (
          <p className="text-lg">{t("account.noBoats")}</p>
        )}
        <ul className="flex flex-col gap-3">
          {profile.boats.map((b) => (
            <BoatItem key={b.id} boat={b} />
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
                await createBoat(boat);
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
            className="mt-6 h-14 w-full text-lg sm:w-auto"
            onClick={() => setAddingBoat(true)}
          >
            + {t("account.addBoat")}
          </Button>
        )}
      </section>

      {profile.selfDelete === "STAFF" && <TwoFactorSection />}

      {profile.selfDelete !== "STAFF" && (
        <DeleteAccountSection profile={profile} />
      )}
    </main>
  );
}

/** The customer removes their own account (login and email gone, history kept). */
function DeleteAccountSection({ profile }: { profile: MyProfile }) {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  return (
    <section className="border-border border-t pt-8">
      <h2 className="mb-2 text-2xl font-semibold">
        {t("account.delete.title")}
      </h2>
      <p className="text-muted-foreground mb-4 text-lg">
        {t("account.delete.intro")}
      </p>
      {errorKey && (
        <p role="alert" className="text-destructive mb-4 text-lg font-medium">
          {t(errorKey)}
        </p>
      )}
      {profile.selfDelete === "HAS_BOOKINGS" ? (
        // Explain up front instead of failing after the click.
        <div className="border-blue-500 bg-blue-50 text-blue-950 rounded-md border-2 p-4 text-lg">
          <p>
            {profile.officePhone
              ? t("account.delete.blockedByBookingsPhone", {
                  phone: profile.officePhone,
                })
              : t("account.delete.blockedByBookings")}
          </p>
          <WaspRouterLink
            to={routes.MyBookingsRoute.to}
            className="text-primary mt-2 inline-block font-semibold underline"
          >
            {t("nav.myBookings")}
          </WaspRouterLink>
        </div>
      ) : !confirming ? (
        <Button
          variant="outline"
          size="lg"
          className="text-destructive h-14 w-full text-lg sm:w-auto"
          onClick={() => {
            setConfirming(true);
            setErrorKey(null);
          }}
        >
          {t("account.delete.button")}
        </Button>
      ) : (
        <div className="border-destructive flex flex-col gap-3 rounded-md border-2 p-4">
          <p className="text-lg font-medium">{t("account.delete.confirm")}</p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button
              variant="destructive"
              size="lg"
              className="h-14 text-lg"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  // Remember for the login page: the session ends with the
                  // account, and the app may redirect there before we do.
                  try {
                    sessionStorage.setItem("accountDeleted", "1");
                  } catch {
                    // Private mode: the login page then just shows no message.
                  }
                  await deleteMyAccount();
                  // The login and session are gone: full reload to the login
                  // page, which confirms the deletion.
                  window.location.assign("/login?deleted=1");
                } catch (err) {
                  const code =
                    (err as { data?: { code?: string } })?.data?.code ??
                    (err as Error)?.message;
                  setErrorKey(
                    code === "HAS_UPCOMING_BOOKINGS"
                      ? "account.delete.hasBookings"
                      : "common.somethingWentWrong",
                  );
                  setConfirming(false);
                  setBusy(false);
                }
              }}
            >
              {t("account.delete.yes")}
            </Button>
            <Button
              variant="outline"
              size="lg"
              className="h-14 text-lg"
              onClick={() => setConfirming(false)}
            >
              {t("common.cancel")}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}

function DetailsSection({ profile }: { profile: MyProfile }) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [fullName, setFullName] = useState(profile.fullName ?? "");
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = profileSchema.safeParse({ fullName, phone });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setBusy(true);
    try {
      await updateProfile(parsed.data);
      setEditing(false);
      setSaved(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-2xl font-semibold">{t("account.details")}</h2>
        {!editing && (
          <Button
            variant="outline"
            size="lg"
            className="h-12 text-base"
            onClick={() => {
              setEditing(true);
              setSaved(false);
            }}
          >
            {t("account.edit")}
          </Button>
        )}
      </div>
      {saved && (
        <p role="status" className="mb-3 text-lg font-medium text-green-800">
          ✓ {t("account.saved")}
        </p>
      )}
      {editing ? (
        <form onSubmit={save} className="flex flex-col gap-6" noValidate>
          <Field
            id="acc-name"
            label={t("account.name")}
            error={errors.fullName}
          >
            <input
              id="acc-name"
              className={bigInputClass}
              value={fullName}
              autoComplete="name"
              onChange={(e) => {
                setFullName(e.target.value);
                setErrors((x) => withoutError(x, "fullName"));
              }}
            />
          </Field>
          <Field id="acc-phone" label={t("account.phone")} error={errors.phone}>
            <input
              id="acc-phone"
              type="tel"
              className={bigInputClass}
              value={phone}
              autoComplete="tel"
              onChange={(e) => {
                setPhone(e.target.value);
                setErrors((x) => withoutError(x, "phone"));
              }}
            />
          </Field>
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
              onClick={() => setEditing(false)}
            >
              {t("common.cancel")}
            </Button>
          </div>
        </form>
      ) : (
        <dl className="divide-border border-border divide-y rounded-md border text-lg">
          <Row label={t("account.name")} value={profile.fullName} />
          <Row label={t("account.email")} value={profile.email} />
          <Row label={t("account.phone")} value={profile.phone} />
          <Row
            label={t("account.membership")}
            value={membershipText(profile, t)}
          />
        </dl>
      )}
    </section>
  );
}

/** One boat with edit/remove. Admins pass `forUserId` to edit a customer's boat. */
export function BoatItem({
  boat: b,
  forUserId,
}: {
  boat: MyBoat;
  forUserId?: string;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language === "da" ? "da-DK" : "en-GB";
  const [mode, setMode] = useState<"view" | "edit" | "remove">("view");
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const errorFor = (err: unknown, key: string) => {
    const code =
      (err as { data?: { code?: string } })?.data?.code ??
      (err as Error)?.message;
    setErrorKey(
      code === "BOAT_HAS_BOOKINGS" ? key : "common.somethingWentWrong",
    );
  };

  if (mode === "edit") {
    return (
      <li className="border-primary rounded-md border-2 p-4 sm:p-6">
        {errorKey && (
          <p role="alert" className="text-destructive mb-4 text-lg">
            {t(errorKey)}
          </p>
        )}
        <BoatForm
          initial={b}
          submitLabel={t("common.save")}
          onSubmit={async (boat) => {
            setErrorKey(null);
            try {
              await updateBoat({ id: b.id, ...boat, forUserId });
              setMode("view");
            } catch (err) {
              errorFor(err, "account.hasBookingsChange");
            }
          }}
        />
        <Button
          variant="outline"
          size="lg"
          className="mt-3 h-14 w-full text-lg"
          onClick={() => {
            setMode("view");
            setErrorKey(null);
          }}
        >
          {t("common.cancel")}
        </Button>
      </li>
    );
  }

  return (
    <li className="border-border rounded-md border p-4 text-lg">
      <div className="font-semibold">{b.name}</div>
      <div className="text-muted-foreground">
        {boatTypeText(b, t)} · {(b.lengthCm / 100).toLocaleString(locale)} m ·{" "}
        {b.widthCm !== null &&
          `${t("account.widthShort")} ${(b.widthCm / 100).toLocaleString(
            locale,
          )} m · `}
        {b.weightIsEstimate ? "≤ " : ""}
        {(b.weightKg / 1000).toLocaleString(locale)} t
        {b.registrationNumber && ` · ${b.registrationNumber}`}
      </div>
      {cradleText(b, t) && (
        <div className="text-muted-foreground">{cradleText(b, t)}</div>
      )}
      {b.needsWidth ? (
        <p className="mt-2 rounded-md bg-blue-50 p-3 font-medium text-blue-950">
          {t("account.needsWidth")}
        </p>
      ) : (
        <div className="mt-1">
          {b.crane
            ? t("account.crane", { crane: b.crane.name })
            : t("account.noCrane")}
        </div>
      )}
      {errorKey && (
        <p role="alert" className="text-destructive mt-2 text-base">
          {t(errorKey)}
        </p>
      )}
      {mode === "remove" ? (
        <div className="mt-3 flex flex-col gap-2">
          <p className="font-medium">
            {t("account.removeConfirm", { name: b.name })}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="destructive"
              size="lg"
              className="h-12 text-base"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await archiveBoat({ id: b.id, forUserId });
                } catch (err) {
                  errorFor(err, "account.hasBookingsRemove");
                  setMode("view");
                } finally {
                  setBusy(false);
                }
              }}
            >
              {t("account.removeYes")}
            </Button>
            <Button
              variant="outline"
              size="lg"
              className="h-12 text-base"
              onClick={() => setMode("view")}
            >
              {t("common.cancel")}
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="lg"
            className="h-12 text-base"
            onClick={() => {
              setMode("edit");
              setErrorKey(null);
            }}
          >
            {t("account.editBoat")}
          </Button>
          <Button
            variant="ghost"
            size="lg"
            className="text-destructive h-12 text-base"
            onClick={() => {
              setMode("remove");
              setErrorKey(null);
            }}
          >
            {t("account.removeBoat")}
          </Button>
        </div>
      )}
    </li>
  );
}

function Row({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="grid gap-1 px-4 py-3 sm:grid-cols-3 sm:gap-4">
      <dt className="text-muted-foreground font-medium">{label}</dt>
      <dd className="sm:col-span-2">{value ?? "—"}</dd>
    </div>
  );
}

function membershipText(p: MyProfile, t: TFunction) {
  if (p.membership) {
    return p.membership.status === "ACTIVE"
      ? `${t("account.memberNo", {
          memberNumber: p.membership.memberNumber,
        })} · ${t(`account.portFee.${p.membership.portFee}`)}`
      : t("account.memberInactive", {
          memberNumber: p.membership.memberNumber,
        });
  }
  if (p.pendingClaim) {
    return t("account.claimPending", {
      memberNumber: p.pendingClaim.memberNumber,
    });
  }
  return t("account.notMember");
}
