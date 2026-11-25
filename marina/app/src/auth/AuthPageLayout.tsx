import { KeyRound, LogIn, MailCheck, UserPlus } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as WaspRouterLink, routes } from "wasp/client/router";
import { bigInputClass } from "../client/components/Field";
import { LanguageSwitcher } from "../client/components/LanguageSwitcher";
import { cn } from "../client/utils";

// Each auth page has its own colour band + icon + title, so "log in" and
// "create account" can't be mistaken for each other.
const VARIANTS = {
  login: { Icon: LogIn, band: "bg-primary text-primary-foreground" },
  signup: { Icon: UserPlus, band: "bg-green-700 text-white" },
  password: { Icon: KeyRound, band: "bg-slate-700 text-white" },
  verify: { Icon: MailCheck, band: "bg-slate-700 text-white" },
} as const;

export function AuthPageLayout({
  variant,
  title,
  intro,
  children,
}: {
  variant: keyof typeof VARIANTS;
  title: string;
  intro?: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const { Icon, band } = VARIANTS[variant];
  return (
    <main className="mx-auto w-full max-w-lg px-4 py-6 sm:py-10">
      <div className="mb-6 flex items-center justify-between gap-3">
        <WaspRouterLink
          to={routes.LandingPageRoute.to}
          className="text-primary text-lg font-medium underline"
        >
          {t("auth.backHome")}
        </WaspRouterLink>
        <LanguageSwitcher />
      </div>
      <div className="border-border overflow-hidden rounded-xl border shadow-sm">
        <div className={cn("flex items-center gap-4 px-6 py-6", band)}>
          <Icon className="size-10 shrink-0" aria-hidden />
          <h1 className="text-3xl font-bold">{title}</h1>
        </div>
        <div className="bg-card px-6 py-6">
          {intro && <p className="mb-6 text-lg">{intro}</p>}
          {children}
        </div>
      </div>
    </main>
  );
}

/** Password input with a "show password" checkbox (helps older users). */
export function PasswordInput({
  id,
  value,
  onChange,
  autoComplete,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: "current-password" | "new-password";
}) {
  const { t } = useTranslation();
  const [show, setShow] = useState(false);
  return (
    <>
      <input
        id={id}
        type={show ? "text" : "password"}
        className={bigInputClass}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
      />
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-base">
        <input
          type="checkbox"
          className="size-5"
          checked={show}
          onChange={(e) => setShow(e.target.checked)}
        />
        {t("auth.showPassword")}
      </label>
    </>
  );
}
