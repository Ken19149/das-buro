import { useTranslation } from "react-i18next";
import { LANGUAGES, setLanguage } from "../i18n";
import { cn } from "../utils";

const LABELS = { da: "DA", en: "EN" } as const;

export function LanguageSwitcher() {
  const { i18n, t } = useTranslation();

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
