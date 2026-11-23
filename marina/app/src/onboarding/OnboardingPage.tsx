import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import {
  completeOnboarding,
  createBoat,
  getMyProfile,
  linkMembershipByEmail,
  submitMembershipClaim,
  updateProfile,
  useQuery,
} from "wasp/client/operations";
import { routes } from "wasp/client/router";
import { BoatForm } from "../boats/BoatForm";
import { bigInputClass, ChoiceButton, Field } from "../client/components/Field";
import { Button } from "../client/components/ui/button";
import {
  claimSchema,
  fieldErrors,
  profileSchema,
  withoutError,
} from "./schemas";
import type { MyProfile } from "./operations";

const TOTAL_STEPS = 3;

/**
 * Step is derived from saved data, so a reload (or coming back next week)
 * resumes where the user left off:
 *   1 details missing → 2 no boat yet → 3 membership (not onboarded) → done
 */
function stepFor(p: MyProfile): 1 | 2 | 3 | "done" {
  if (!p.fullName || !p.phone) return 1;
  if (p.boats.length === 0) return 2;
  if (!p.onboardedAt) return 3;
  return "done";
}

export function OnboardingPage() {
  const { t } = useTranslation();
  const { data: profile, isLoading, error } = useQuery(getMyProfile);

  if (isLoading)
    return (
      <PageShell>
        <p className="text-lg">{t("common.loading")}</p>
      </PageShell>
    );
  if (error || !profile)
    return (
      <PageShell>
        <p className="text-destructive text-lg">
          {t("common.somethingWentWrong")}
        </p>
      </PageShell>
    );

  const step = stepFor(profile);
  return (
    <PageShell>
      {step !== "done" && (
        <p className="text-muted-foreground mb-2 text-base font-medium">
          {t("onboarding.stepOf", { step, total: TOTAL_STEPS })}
        </p>
      )}
      {step === 1 && <ProfileStep profile={profile} />}
      {step === 2 && <BoatStep />}
      {step === 3 && <MembershipStep profile={profile} />}
      {step === "done" && <DoneStep profile={profile} />}
    </PageShell>
  );
}

function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-xl px-4 py-10 sm:py-16">
      {children}
    </main>
  );
}

function StepHeading({ title, intro }: { title: string; intro?: string }) {
  return (
    <div className="mb-8">
      <h1 className="text-3xl font-bold">{title}</h1>
      {intro && <p className="text-muted-foreground mt-3 text-lg">{intro}</p>}
    </div>
  );
}

function ErrorText({ show }: { show: boolean }) {
  const { t } = useTranslation();
  return show ? (
    <p role="alert" className="text-destructive mt-4 text-lg">
      {t("common.somethingWentWrong")}
    </p>
  ) : null;
}

// --- Step 1 ------------------------------------------------------------------

function ProfileStep({ profile }: { profile: MyProfile }) {
  const { t } = useTranslation();
  const [fullName, setFullName] = useState(profile.fullName ?? "");
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = profileSchema.safeParse({ fullName, phone });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    setSaving(true);
    setFailed(false);
    try {
      await updateProfile(parsed.data);
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <StepHeading
        title={t("onboarding.profile.title")}
        intro={t("onboarding.profile.intro")}
      />
      <form onSubmit={handleSubmit} className="flex flex-col gap-8" noValidate>
        <Field
          id="full-name"
          label={t("onboarding.profile.fullName")}
          error={errors.fullName}
        >
          <input
            id="full-name"
            className={bigInputClass}
            value={fullName}
            onChange={(e) => {
              setFullName(e.target.value);
              setErrors((er) => withoutError(er, "fullName"));
            }}
            autoComplete="name"
          />
        </Field>
        <Field
          id="phone"
          label={t("onboarding.profile.phone")}
          hint={t("onboarding.profile.phoneHint")}
          error={errors.phone}
        >
          <input
            id="phone"
            type="tel"
            className={bigInputClass}
            value={phone}
            onChange={(e) => {
              setPhone(e.target.value);
              setErrors((er) => withoutError(er, "phone"));
            }}
            autoComplete="tel"
          />
        </Field>
        <Button
          type="submit"
          size="lg"
          className="h-14 text-lg"
          disabled={saving}
        >
          {t("common.continue")}
        </Button>
      </form>
      <ErrorText show={failed} />
    </>
  );
}

// --- Step 2 ------------------------------------------------------------------

function BoatStep() {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);

  return (
    <>
      <StepHeading
        title={t("onboarding.boat.title")}
        intro={t("onboarding.boat.intro")}
      />
      <BoatForm
        submitLabel={t("common.continue")}
        onSubmit={async (boat) => {
          setFailed(false);
          try {
            await createBoat(boat);
          } catch {
            setFailed(true);
          }
        }}
      />
      <ErrorText show={failed} />
    </>
  );
}

// --- Step 3 ------------------------------------------------------------------

type MembershipState =
  | { kind: "checking" }
  | { kind: "linked"; memberNumber: string }
  | { kind: "ask" }
  | { kind: "claimForm" }
  | { kind: "claimSent" };

function MembershipStep({ profile }: { profile: MyProfile }) {
  const { t } = useTranslation();
  const [state, setState] = useState<MembershipState>(
    profile.pendingClaim ? { kind: "claimSent" } : { kind: "checking" },
  );
  const [memberNumber, setMemberNumber] = useState("");
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const checked = useRef(false);

  // Try to match the user's (verified) email against the imported member list.
  useEffect(() => {
    if (state.kind !== "checking" || checked.current) return;
    checked.current = true;
    linkMembershipByEmail()
      .then((m) =>
        setState(
          m
            ? { kind: "linked", memberNumber: m.memberNumber }
            : { kind: "ask" },
        ),
      )
      .catch(() => setState({ kind: "ask" }));
  }, [state.kind]);

  async function finish() {
    setBusy(true);
    setFailed(false);
    try {
      await completeOnboarding();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  async function sendClaim(e: React.FormEvent) {
    e.preventDefault();
    const parsed = claimSchema.safeParse({
      memberNumber,
      message: message || undefined,
    });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    setBusy(true);
    setFailed(false);
    try {
      await submitMembershipClaim(parsed.data);
      setState({ kind: "claimSent" });
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <StepHeading title={t("onboarding.membership.title")} />

      {state.kind === "checking" && (
        <p className="text-lg">{t("onboarding.membership.checking")}</p>
      )}

      {state.kind === "linked" && (
        <div className="flex flex-col gap-8">
          <p className="rounded-md border-2 border-green-600 bg-green-50 p-4 text-lg text-green-900">
            ✓{" "}
            {t("onboarding.membership.linked", {
              memberNumber: state.memberNumber,
            })}
          </p>
          <Button
            size="lg"
            className="h-14 text-lg"
            onClick={finish}
            disabled={busy}
          >
            {t("common.continue")}
          </Button>
        </div>
      )}

      {state.kind === "ask" && (
        <div className="flex flex-col gap-4">
          <p className="mb-2 text-xl">{t("onboarding.membership.question")}</p>
          <div role="radiogroup" className="flex flex-col gap-3">
            <ChoiceButton
              selected={false}
              onClick={() => setState({ kind: "claimForm" })}
            >
              {t("onboarding.membership.yes")}
            </ChoiceButton>
            <ChoiceButton selected={false} onClick={finish}>
              {t("onboarding.membership.no")}
            </ChoiceButton>
          </div>
        </div>
      )}

      {state.kind === "claimForm" && (
        <form onSubmit={sendClaim} className="flex flex-col gap-8" noValidate>
          <Field
            id="member-number"
            label={t("onboarding.membership.memberNumber")}
            hint={t("onboarding.membership.memberNumberHint")}
            error={errors.memberNumber}
          >
            <input
              id="member-number"
              className={bigInputClass}
              inputMode="numeric"
              value={memberNumber}
              onChange={(e) => {
                setMemberNumber(e.target.value);
                setErrors((er) => withoutError(er, "memberNumber"));
              }}
            />
          </Field>
          <Field
            id="claim-message"
            label={t("onboarding.membership.message")}
            optional
          >
            <textarea
              id="claim-message"
              className={`${bigInputClass} h-28 py-3`}
              placeholder={t("onboarding.membership.messagePlaceholder")}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
          </Field>
          <div className="flex flex-col gap-3 sm:flex-row-reverse">
            <Button
              type="submit"
              size="lg"
              className="h-14 flex-1 text-lg"
              disabled={busy}
            >
              {t("onboarding.membership.submitClaim")}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="h-14 text-lg"
              onClick={() => setState({ kind: "ask" })}
            >
              {t("common.back")}
            </Button>
          </div>
        </form>
      )}

      {state.kind === "claimSent" && (
        <div className="flex flex-col gap-8">
          <p className="bg-muted rounded-md p-4 text-lg">
            {t("onboarding.membership.claimSent")}
          </p>
          <Button
            size="lg"
            className="h-14 text-lg"
            onClick={finish}
            disabled={busy}
          >
            {t("common.continue")}
          </Button>
        </div>
      )}

      <ErrorText show={failed} />
    </>
  );
}

// --- Done --------------------------------------------------------------------

function DoneStep({ profile }: { profile: MyProfile }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const anyTooHeavy = profile.boats.some((b) => !b.crane);

  return (
    <>
      <StepHeading title={t("onboarding.done.title")} />
      <ul className="mb-8 flex flex-col gap-3">
        {profile.boats.map((b) => (
          <li key={b.id} className="bg-muted rounded-md p-4 text-lg">
            {b.crane
              ? t("onboarding.done.craneFor", {
                  boat: b.name,
                  crane: t(`cranes.${b.crane.size}`),
                })
              : t("onboarding.done.noCrane", { boat: b.name })}
          </li>
        ))}
      </ul>
      {anyTooHeavy && profile.officePhone && (
        <p className="mb-8 text-lg font-semibold">
          {t("onboarding.done.callOffice", { phone: profile.officePhone })}
        </p>
      )}
      <Button
        size="lg"
        className="h-14 w-full text-lg"
        onClick={() => navigate(routes.LandingPageRoute.to)}
      >
        {t("onboarding.done.goToBooking")}
      </Button>
    </>
  );
}
