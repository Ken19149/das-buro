import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { da } from "./da";
import { en } from "./en";

export const LANGUAGES = ["da", "en"] as const;
export type Language = (typeof LANGUAGES)[number];

const STORAGE_KEY = "lang";

// Pages are also rendered on the server (SSR), where there is no window,
// document or localStorage. Every browser API below is guarded.
const isBrowser = typeof window !== "undefined";

function initialLanguage(): Language {
  if (!isBrowser) return "da";
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === "da" || stored === "en") return stored;
  } catch {
    // localStorage unavailable (private mode): fall through
  }
  return "da"; // Danish first
}

void i18n.use(initReactI18next).init({
  // Copies: the office's changed texts are put into these (applyTexts).
  resources: {
    da: { translation: structuredClone(da) },
    en: { translation: structuredClone(en) },
  },
  lng: initialLanguage(),
  fallbackLng: "da",
  interpolation: { escapeValue: false }, // React already escapes
});

export function setLanguage(lng: Language) {
  try {
    window.localStorage.setItem(STORAGE_KEY, lng);
  } catch {
    // ignore
  }
  void i18n.changeLanguage(lng);
}

export type ChangedTexts = {
  texts: Record<Language, Record<string, string>>;
  englishEnabled: boolean;
};

const TEXTS_KEY = "changedTexts";
const originals = { da, en };
let applied = "";

/** Put the office's changed texts in place of the original ones. */
export function applyTexts(changed: ChangedTexts) {
  const signature = JSON.stringify(changed);
  if (signature === applied) return;
  applied = signature;
  for (const lng of LANGUAGES) {
    const bundle = structuredClone(originals[lng]) as Record<string, unknown>;
    for (const [key, value] of Object.entries(changed.texts[lng])) {
      const path = key.split(".");
      const last = path.pop()!;
      let node: Record<string, unknown> | undefined = bundle;
      for (const p of path)
        node = node?.[p] as Record<string, unknown> | undefined;
      if (node && typeof node[last] === "string") node[last] = value;
    }
    i18n.addResourceBundle(lng, "translation", bundle, false, true);
  }
  // Also makes every page show the new texts.
  void i18n.changeLanguage(changed.englishEnabled ? i18n.language : "da");
  try {
    window.localStorage.setItem(TEXTS_KEY, signature);
  } catch {
    // ignore
  }
}

/** The texts from the last visit, so they don't change while the page opens. */
export function applyStoredTexts() {
  try {
    const stored = window.localStorage.getItem(TEXTS_KEY);
    if (stored) applyTexts(JSON.parse(stored) as ChangedTexts);
  } catch {
    // ignore: the server's answer follows
  }
}

export default i18n;
