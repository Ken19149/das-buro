// Booking emails (server side). Kept tiny and dependency-free; texts are in
// Danish and English and picked by User.preferredLanguage.

import { emailSender } from "wasp/server/email";
import { formatMinutes, fromDateKey, type DateKey } from "./time";

type Lang = "da" | "en";

export function formatDateLong(date: DateKey, lang: Lang): string {
  return new Intl.DateTimeFormat(lang === "da" ? "da-DK" : "en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC", // date keys are stored as UTC midnight
  }).format(fromDateKey(date));
}

const texts = {
  da: {
    subject: (d: string, t: string) => `Din krantid: ${d} kl. ${t}`,
    body: (name: string, boat: string, d: string, t: string, crane: string) =>
      `Hej ${name}\n\nDin tid ved ${crane} er nu fastlagt:\n\n${d} kl. ${t}\nBåd: ${boat}\n\nMød venligst op til tiden. Kan du ikke komme, så ring til havnekontoret.\n\nVenlig hilsen\nHolbæk Marina`,
  },
  en: {
    subject: (d: string, t: string) => `Your crane time: ${d} at ${t}`,
    body: (name: string, boat: string, d: string, t: string, crane: string) =>
      `Hi ${name}\n\nYour time at the ${crane} is now fixed:\n\n${d} at ${t}\nBoat: ${boat}\n\nPlease be there on time. If you can't come, call the harbour office.\n\nKind regards\nHolbæk Marina`,
  },
} as const;

export async function sendTimeAssignedEmail(args: {
  to: string;
  lang: Lang;
  name: string;
  boatName: string;
  craneName: string;
  date: DateKey;
  startMinutes: number;
}) {
  const t = texts[args.lang];
  const d = formatDateLong(args.date, args.lang);
  const time = formatMinutes(args.startMinutes);
  const text = t.body(args.name, args.boatName, d, time, args.craneName);
  await emailSender.send({
    to: args.to,
    subject: t.subject(d, time),
    text,
    html: text
      .split("\n\n")
      .map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
      .join(""),
  });
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
