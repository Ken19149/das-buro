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
  resources: { da: { translation: da }, en: { translation: en } },
  lng: initialLanguage(),
  fallbackLng: "en",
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

export default i18n;
