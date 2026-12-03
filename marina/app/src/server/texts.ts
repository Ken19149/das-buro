// Email texts on the server, with the office's changes, and which language to
// use. Kept in memory because Wasp builds its auth emails synchronously; there
// is one server process, and every save refreshes it.
import { prisma } from "wasp/server";
import { emailTexts } from "../shared/emailTexts";
import { fillText, flattenTexts } from "../shared/texts";

export type Lang = "da" | "en";

const defaults = {
  da: flattenTexts(emailTexts.da),
  en: flattenTexts(emailTexts.en),
};

let overrides: Record<Lang, Record<string, string>> = { da: {}, en: {} };
let englishOn = true;

/** Read the office's texts and language setting. At startup and after saves. */
export async function refreshTexts() {
  const [rows, settings] = await Promise.all([
    prisma.textOverride.findMany({ where: { key: { startsWith: "email." } } }),
    prisma.settings.findUnique({ where: { id: 1 } }),
  ]);
  const next: typeof overrides = { da: {}, en: {} };
  for (const r of rows)
    if (r.lang === "da" || r.lang === "en")
      next[r.lang][r.key.slice("email.".length)] = r.value;
  overrides = next;
  englishOn = settings?.englishEnabled ?? true;
}

/** Wasp server setup: a failure here must not stop the server. */
export const setupServer = async () => {
  await refreshTexts().catch((err) =>
    console.error("Could not load changed texts:", err),
  );
};

export const englishEnabled = () => englishOn;

/** The user's language, or Danish while English is switched off. */
export const langFor = (preferred: Lang): Lang =>
  englishOn ? preferred : "da";

/** An email text, e.g. mailText("da", "confirm.intro", { … }). */
export function mailText(
  lang: Lang,
  key: string,
  vars?: Record<string, string | number>,
): string {
  return fillText(overrides[lang][key] ?? defaults[lang][key] ?? "", vars);
}
