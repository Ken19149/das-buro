import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { type AuthUser } from "wasp/auth";
import {
  getFeeClaims,
  getMembershipClaims,
  reviewFeeClaim,
  reviewMembershipClaim,
  useQuery,
} from "wasp/client/operations";
import { Breadcrumb } from "../admin/layout/Breadcrumb";
import { DefaultLayout } from "../admin/layout/DefaultLayout";
import { Button } from "../client/components/ui/button";
import type { FeeClaimRow } from "../membership/operations";
import type { ClaimRow } from "./operations";

/**
 * /admin/members — approve or reject what customers have told us: "I am
 * member no. X" (onboarding) and "I have paid this year's fee".
 */
export function MembersPage({ user }: { user: AuthUser }) {
  const { t } = useTranslation();
  const { data: claims, isLoading } = useQuery(getMembershipClaims);
  const { data: feeClaims } = useQuery(getFeeClaims);

  return (
    <DefaultLayout user={user} adminOnly>
      <Breadcrumb pageName={t("office.members.title")} />
      {isLoading && <p className="text-lg">{t("common.loading")}</p>}
      {claims?.length === 0 && (
        <p className="text-lg">{t("office.members.none")}</p>
      )}
      <ul className="flex max-w-3xl flex-col gap-4">
        {claims?.map((c) => <ClaimCard key={c.id} claim={c} />)}
      </ul>

      <h2 className="mt-12 mb-2 text-2xl font-semibold">
        {t("office.feeClaims.title")}
      </h2>
      <p className="text-muted-foreground mb-4 max-w-3xl text-lg">
        {t("office.feeClaims.intro")}
      </p>
      {feeClaims?.length === 0 && (
        <p className="text-lg">{t("office.members.none")}</p>
      )}
      <ul className="flex max-w-3xl flex-col gap-4">
        {feeClaims?.map((c) => <FeeClaimCard key={c.id} claim={c} />)}
      </ul>
    </DefaultLayout>
  );
}

function FeeClaimCard({ claim: c }: { claim: FeeClaimRow }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const review = async (approve: boolean) => {
    setBusy(true);
    setFailed(false);
    try {
      await reviewFeeClaim({ claimId: c.id, approve });
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

  return (
    <li className="border-border bg-card rounded-lg border p-4 sm:p-5">
      <Link
        to={`/admin/users/${c.user.id}`}
        className="text-primary text-lg font-semibold underline"
      >
        {c.user.name}
      </Link>
      <div className="text-muted-foreground text-base">
        {[c.user.email, c.user.phone].filter(Boolean).join(" · ")}
      </div>
      <div className="mt-2 text-lg">
        {t("office.feeClaims.claimed", {
          year: c.year,
          n: c.memberNumber ?? "—",
          date: new Date(c.createdAt).toLocaleDateString("da-DK", {
            timeZone: "Europe/Copenhagen",
          }),
        })}
      </div>
      {c.message && (
        <p className="mt-2 rounded-md bg-blue-50 p-2 text-base text-blue-950">
          <span className="font-semibold">{t("office.members.message")}:</span>{" "}
          {c.message}
        </p>
      )}
      {failed && (
        <p role="alert" className="text-destructive mt-3 text-lg">
          {t("common.somethingWentWrong")}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-3">
        <Button
          size="lg"
          className="h-12 bg-green-700 text-base hover:bg-green-800"
          disabled={busy || !c.memberNumber}
          onClick={() => review(true)}
        >
          ✓ {t("office.feeClaims.approve", { year: c.year })}
        </Button>
        <Button
          size="lg"
          variant="outline"
          className="h-12 text-base"
          disabled={busy}
          onClick={() => review(false)}
        >
          {t("office.feeClaims.reject")}
        </Button>
      </div>
    </li>
  );
}

function ClaimCard({ claim: c }: { claim: ClaimRow }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  // Not on the member list: approving creates a manual member record.
  const canApprove = !c.record?.linkedToOther;

  const review = async (approve: boolean) => {
    setBusy(true);
    setErrorKey(null);
    try {
      await reviewMembershipClaim({ claimId: c.id, approve });
    } catch (err) {
      const code =
        (err as { data?: { code?: string } })?.data?.code ??
        (err as Error)?.message;
      setErrorKey(
        code === "MEMBER_NOT_FOUND" || code === "MEMBER_ALREADY_LINKED"
          ? `office.errors.${code}`
          : "common.somethingWentWrong",
      );
      setBusy(false);
    }
  };

  return (
    <li className="border-border bg-card rounded-lg border p-4 sm:p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <div className="text-lg font-semibold">{c.user.name}</div>
          <div className="text-muted-foreground text-base">
            {[c.user.email, c.user.phone].filter(Boolean).join(" · ")}
          </div>
          <div className="mt-2 text-lg">
            {t("office.members.claimed", { n: c.memberNumber })}
          </div>
          {c.message && (
            <p className="mt-2 rounded-md bg-blue-50 p-2 text-base text-blue-950">
              <span className="font-semibold">
                {t("office.members.message")}:
              </span>{" "}
              {c.message}
            </p>
          )}
        </div>
        <div className="bg-muted/50 rounded-md p-3">
          <div className="text-muted-foreground mb-1 text-sm font-medium">
            {t("office.members.record")}
          </div>
          {c.record ? (
            <>
              <div className="text-lg font-semibold">
                {c.record.fullName}
                {c.record.status === "INACTIVE" && (
                  <span className="text-blue-800">
                    {" "}
                    ({t("office.members.inactive")})
                  </span>
                )}
              </div>
              <div className="text-muted-foreground text-base">
                {[c.record.email, c.record.phone].filter(Boolean).join(" · ")}
              </div>
              {c.record.linkedToOther && (
                <div className="text-destructive mt-1 text-base">
                  {t("office.members.linkedToOther")}
                </div>
              )}
            </>
          ) : (
            <div className="text-base text-blue-900">
              {t("office.members.noRecordCreate")}
            </div>
          )}
        </div>
      </div>
      {errorKey && (
        <p role="alert" className="text-destructive mt-3 text-lg">
          {t(errorKey)}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-3">
        <Button
          size="lg"
          className="h-12 bg-green-700 text-base hover:bg-green-800"
          disabled={busy || !canApprove}
          onClick={() => review(true)}
        >
          ✓{" "}
          {c.record
            ? t("office.members.approve")
            : t("office.members.approveCreate")}
        </Button>
        <Button
          size="lg"
          variant="outline"
          className="h-12 text-base"
          disabled={busy}
          onClick={() => review(false)}
        >
          {t("office.members.reject")}
        </Button>
      </div>
    </li>
  );
}
