import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { createBoat, getMyProfile, useQuery } from "wasp/client/operations";
import { BoatForm } from "../boats/BoatForm";
import { Button } from "../client/components/ui/button";
import type { MyProfile } from "../onboarding/operations";

export function AccountPage() {
  const { t, i18n } = useTranslation();
  const locale = i18n.language === "da" ? "da-DK" : "en-GB";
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

      <section>
        <h2 className="mb-4 text-2xl font-semibold">{t("account.details")}</h2>
        <dl className="divide-border border-border divide-y rounded-md border text-lg">
          <Row label={t("account.name")} value={profile.fullName} />
          <Row label={t("account.email")} value={profile.email} />
          <Row label={t("account.phone")} value={profile.phone} />
          <Row
            label={t("account.membership")}
            value={membershipText(profile, t)}
          />
        </dl>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-semibold">{t("account.boats")}</h2>
        {profile.boats.length === 0 && (
          <p className="text-lg">{t("account.noBoats")}</p>
        )}
        <ul className="flex flex-col gap-3">
          {profile.boats.map((b) => (
            <li
              key={b.id}
              className="border-border rounded-md border p-4 text-lg"
            >
              <div className="font-semibold">{b.name}</div>
              <div className="text-muted-foreground">
                {t(`boatForm.types.${b.type}`)} ·{" "}
                {(b.lengthCm / 100).toLocaleString(locale)} m ·{" "}
                {b.weightIsEstimate ? "≤ " : ""}
                {(b.weightKg / 1000).toLocaleString(locale)} t
              </div>
              <div className="mt-1">
                {b.crane
                  ? t("account.crane", { crane: t(`cranes.${b.crane.size}`) })
                  : t("account.noCrane")}
              </div>
            </li>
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
    </main>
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
      ? t("account.memberNo", { memberNumber: p.membership.memberNumber })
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
