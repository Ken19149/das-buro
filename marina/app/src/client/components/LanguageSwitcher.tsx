import { useTranslation } from "react-i18next";
import { getChangedTexts, useQuery } from "wasp/client/operations";
import { LANGUAGES, setLanguage } from "../i18n";
import { cn } from "../utils";

const LABELS = { da: "DA", en: "EN" } as const;

export function LanguageSwitcher() {
  const { i18n, t } = useTranslation();
  const { data } = useQuery(getChangedTexts);
  // Switched off by the office (Prices and rules): Danish only.
  if (!data?.englishEnabled) return null;

  return (
    <div
      role="group"
      aria-label={t("common.language")}
      className="inline-flex gap-1.5"
    >
      {LANGUAGES.map((lng) => (
        <button
          key={lng}
          type="button"
          onClick={() => setLanguage(lng)}
          aria-pressed={i18n.language === lng}
          className={cn(
            "min-h-10 rounded-md border px-3 text-sm font-semibold transition-colors",
            i18n.language === lng
              ? "border-primary bg-primary text-primary-foreground"
              : "border-foreground/40 hover:bg-accent hover:text-accent-foreground",
          )}
        >
          {LABELS[lng]}
        </button>
      ))}
    </div>
  );
}
