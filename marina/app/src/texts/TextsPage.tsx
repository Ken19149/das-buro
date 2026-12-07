import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { type AuthUser } from "wasp/auth";
import {
  getChangedTexts,
  getEmailTexts,
  saveText,
  useQuery,
} from "wasp/client/operations";
import { Breadcrumb } from "../admin/layout/Breadcrumb";
import { DefaultLayout } from "../admin/layout/DefaultLayout";
import { bigInputClass } from "../client/components/Field";
import { Button } from "../client/components/ui/button";
import { da } from "../client/i18n/da";
import { en } from "../client/i18n/en";
import { cn } from "../client/utils";
import { emailTexts } from "../shared/emailTexts";
import { flattenTexts, placeholders, samePlaceholders } from "../shared/texts";

type Lang = "da" | "en";

const originals: Record<Lang, Record<string, string>> = {
  da: { ...flattenTexts(da), ...flattenTexts(emailTexts.da, "email") },
  en: { ...flattenTexts(en), ...flattenTexts(emailTexts.en, "email") },
};

/** "office.day.title" → "office.day"; "booking.title" → "booking". */
function sectionOf(key: string) {
  const parts = key.split(".");
  return parts[0] === "office" && parts.length > 2
    ? `${parts[0]}.${parts[1]}`
    : parts[0];
}

const SECTIONS = [...new Set(Object.keys(originals.da).map(sectionOf))];
const PAGE = 40;

/** /admin/texts — correct any text on the pages or in the emails. */
export function TextsPage({ user }: { user: AuthUser }) {
  const { t } = useTranslation();
  const { data: pages } = useQuery(getChangedTexts);
  const { data: emails } = useQuery(getEmailTexts);
  const [lang, setLang] = useState<Lang>("da");
  const [search, setSearch] = useState("");
  const [section, setSection] = useState("");
  const [onlyChanged, setOnlyChanged] = useState(false);
  const [shown, setShown] = useState(PAGE);

  const changed = useMemo(
    () => ({ ...pages?.texts[lang], ...emails?.[lang] }),
    [pages, emails, lang],
  );
  const sectionName = (s: string) =>
    t(`office.texts.sections.${s.replace(".", "_")}`, { defaultValue: s });

  const words = search.trim().toLowerCase();
  const keys = Object.keys(originals[lang]).filter((key) => {
    if (section && sectionOf(key) !== section) return false;
    if (onlyChanged && changed[key] === undefined) return false;
    return (
      !words ||
      originals[lang][key].toLowerCase().includes(words) ||
      changed[key]?.toLowerCase().includes(words)
    );
  });

  return (
    <DefaultLayout user={user} adminOnly>
      <Breadcrumb pageName={t("office.texts.title")} />
      <p className="text-muted-foreground mb-6 max-w-3xl text-lg">
        {t("office.texts.intro")}
      </p>
      <div className="mb-6 flex max-w-3xl flex-col gap-4">
        {pages?.englishEnabled && (
          <div role="group" className="flex flex-wrap gap-2">
            {(["da", "en"] as const).map((l) => (
              <Button
                key={l}
                size="lg"
                variant={lang === l ? "default" : "outline"}
                aria-pressed={lang === l}
                className="h-12 text-base"
                onClick={() => setLang(l)}
              >
                {t(`office.userPage.languages.${l}`)}
              </Button>
            ))}
          </div>
        )}
        <input
          type="search"
          className={bigInputClass}
          value={search}
          placeholder={t("office.texts.search")}
          aria-label={t("office.texts.search")}
          onChange={(e) => {
            setSearch(e.target.value);
            setShown(PAGE);
          }}
        />
        <div className="flex flex-wrap items-center gap-4">
          <select
            aria-label={t("office.texts.section")}
            className="border-input bg-background h-12 max-w-full rounded-md border px-3 text-base"
            value={section}
            onChange={(e) => {
              setSection(e.target.value);
              setShown(PAGE);
            }}
          >
            <option value="">{t("office.texts.allSections")}</option>
            {SECTIONS.map((s) => (
              <option key={s} value={s}>
                {sectionName(s)}
              </option>
            ))}
          </select>
          <label className="flex min-h-12 cursor-pointer items-center gap-3 text-lg">
            <input
              type="checkbox"
              className="size-6"
              checked={onlyChanged}
              onChange={(e) => setOnlyChanged(e.target.checked)}
            />
            {t("office.texts.onlyChanged", {
              count: Object.keys(changed).length,
            })}
          </label>
        </div>
      </div>
      {!pages || !emails ? (
        <p className="text-lg">{t("common.loading")}</p>
      ) : (
        <>
          {keys.length === 0 && (
            <p className="text-lg">{t("office.texts.none")}</p>
          )}
          <ul className="flex max-w-3xl flex-col gap-3">
            {keys.slice(0, shown).map((key) => (
              <TextRow
                key={`${lang}:${key}`}
                lang={lang}
                textKey={key}
                section={sectionName(sectionOf(key))}
                original={originals[lang][key]}
                changed={changed[key]}
              />
            ))}
          </ul>
          {keys.length > shown && (
            <Button
              variant="outline"
              size="lg"
              className="mt-4 h-12 text-base"
              onClick={() => setShown((n) => n + PAGE)}
            >
              {t("office.texts.more", { count: keys.length - shown })}
            </Button>
          )}
        </>
      )}
    </DefaultLayout>
  );
}

function TextRow({
  lang,
  textKey,
  section,
  original,
  changed,
}: {
  lang: Lang;
  textKey: string;
  section: string;
  original: string;
  changed: string | undefined;
}) {
  const { t } = useTranslation();
  const current = changed ?? original;
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<"saved" | "fields" | "error" | null>(
    null,
  );
  const fields = placeholders(original);

  const save = async (value: string | null) => {
    if (value !== null && !samePlaceholders(original, value)) {
      setMessage("fields");
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      await saveText({ lang, key: textKey, value });
      setDraft(null);
      setMessage("saved");
    } catch {
      setMessage("error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="border-border bg-card rounded-lg border p-4">
      <div className="text-muted-foreground mb-1 flex flex-wrap items-center gap-2 text-sm">
        {section}
        {changed !== undefined && (
          <span className="rounded bg-blue-100 px-2 py-0.5 font-semibold text-blue-900">
            {t("office.texts.changed")}
          </span>
        )}
      </div>
      {draft === null ? (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <p className="min-w-0 flex-1 basis-60 text-lg break-words whitespace-pre-line">
            {current}
          </p>
          <Button
            variant="outline"
            size="lg"
            className="h-12 text-base"
            onClick={() => {
              setDraft(current);
              setMessage(null);
            }}
          >
            {t("office.texts.edit")}
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <textarea
            aria-label={section}
            className={cn(bigInputClass, "h-auto py-3")}
            rows={Math.min(8, Math.max(2, Math.ceil(draft.length / 50)))}
            value={draft}
            maxLength={4000}
            autoFocus
            onChange={(e) => {
              setDraft(e.target.value);
              setMessage(null);
            }}
          />
          {fields.length > 0 && (
            <p className="rounded-md bg-blue-50 p-3 text-base text-blue-950">
              {t("office.texts.fields")}{" "}
              <strong>{fields.map((f) => `{{${f}}}`).join("  ")}</strong>
            </p>
          )}
          {changed !== undefined && (
            <p className="text-muted-foreground text-base whitespace-pre-line">
              {t("office.texts.original")} {original}
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <Button
              size="lg"
              className="h-12 text-base"
              disabled={busy || !draft.trim()}
              onClick={() => save(draft.trim())}
            >
              {t("common.save")}
            </Button>
            <Button
              variant="outline"
              size="lg"
              className="h-12 text-base"
              disabled={busy}
              onClick={() => setDraft(null)}
            >
              {t("common.cancel")}
            </Button>
            {changed !== undefined && (
              <Button
                variant="ghost"
                size="lg"
                className="h-12 text-base"
                disabled={busy}
                onClick={() => save(null)}
              >
                {t("office.texts.reset")}
              </Button>
            )}
          </div>
        </div>
      )}
      {message && (
        <p
          role={message === "saved" ? "status" : "alert"}
          className={cn(
            "mt-2 text-base font-medium",
            message === "saved" ? "text-green-800" : "text-destructive",
          )}
        >
          {message === "saved"
            ? `✓ ${t("office.texts.saved")}`
            : message === "fields"
              ? t("office.texts.fieldsMissing")
              : t("common.somethingWentWrong")}
        </p>
      )}
    </li>
  );
}
