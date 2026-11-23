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
      className="border-border inline-flex overflow-hidden rounded-md border"
    >
      {LANGUAGES.map((lng) => (
        <button
          key={lng}
          type="button"
          onClick={() => setLanguage(lng)}
          aria-pressed={i18n.language === lng}
          className={cn(
            "min-h-10 px-3 text-sm font-semibold transition-colors",
            i18n.language === lng
              ? "bg-primary text-primary-foreground"
              : "hover:bg-accent",
          )}
        >
          {LABELS[lng]}
        </button>
      ))}
    </div>
  );
}
