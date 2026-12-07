// Booking emails (server side). The texts are in shared/emailTexts.ts and can
// be changed by the office; the language is User.preferredLanguage.

import { config, prisma } from "wasp/server";
import { emailSender } from "wasp/server/email";
import { textToHtml } from "../server/logins";
import { langFor, mailText, type Lang } from "../server/texts";
import { changeDeadline, startMinutesFor } from "./engine";
import { loadSettings } from "./queue";
import { formatMinutes, fromDateKey, toDateKey, type DateKey } from "./time";

export function formatDateLong(date: DateKey, lang: Lang): string {
  return new Intl.DateTimeFormat(lang === "da" ? "da-DK" : "en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC", // date keys are stored as UTC midnight
  }).format(fromDateKey(date));
}

const period = (p: "MORNING" | "AFTERNOON", lang: Lang) =>
  mailText(lang, p === "MORNING" ? "common.morning" : "common.afternoon");

const questions = (phone: string | null, lang: Lang) =>
  phone
    ? mailText(lang, "common.questionsPhone", { phone })
    : mailText(lang, "common.questions");

const greeting = (name: string | null, lang: Lang) =>
  mailText(lang, "common.greeting", { name: name ?? "" }).trim();

function formatKr(ore: number, lang: Lang) {
  return `${(ore / 100).toLocaleString(lang === "da" ? "da-DK" : "en-GB")} kr.`;
}

/**
 * Send the booking confirmation once. The row is claimed first
 * (confirmationSentAt) so the inline call and the retry job can't both send;
 * on failure the claim is released and the job retries.
 */
export async function sendBookingConfirmation(bookingId: string) {
  const claimed = await prisma.booking.updateMany({
    where: { id: bookingId, confirmationSentAt: null, status: "CONFIRMED" },
    data: { confirmationSentAt: new Date() },
  });
  if (claimed.count === 0) return;
  try {
    await sendBookingDetails(bookingId, false);
  } catch (err) {
    console.error(`Confirmation email failed for booking ${bookingId}:`, err);
    await prisma.booking.update({
      where: { id: bookingId },
      data: { confirmationSentAt: null },
    });
  }
}

/** Email after the customer (or office) moved a booking to another day. */
export function sendBookingChangedSoon(bookingId: string) {
  void sendBookingDetails(bookingId, true).catch((err) =>
    console.error(`Change email failed for booking ${bookingId}:`, err),
  );
}

/** The booking's day, time, crane, boat and price: new or moved booking. */
async function sendBookingDetails(bookingId: string, changed: boolean) {
  const b = await prisma.booking.findUniqueOrThrow({
    where: { id: bookingId },
    include: {
      customer: true,
      boat: true,
      block: { include: { crane: true } },
    },
  });
  if (!b.customer.email || b.customer.deletedAt) return; // office tells phone customers
  const settings = await loadSettings(prisma);
  const lang = langFor(b.customer.preferredLanguage);
  const m = (key: string, vars?: Record<string, string | number>) =>
    mailText(lang, key, vars);
  const dateKey = toDateKey(b.block.date);
  const date = formatDateLong(dateKey, lang);
  const deadline = changeDeadline(
    { date: dateKey, startMinutes: b.block.startMinutes },
    settings.changeDeadlineHours,
    settings.timeZone,
  );
  const start =
    b.assignedStartMinutes ??
    (b.slotOffset !== null
      ? startMinutesFor(b.block, b.slotOffset)
      : b.block.startMinutes);
  const time = formatMinutes(start);
  const final = b.assignedStartMinutes !== null;
  const price =
    b.priceOre === 0
      ? m(b.freeLift ? "confirm.freeLift" : "confirm.free")
      : b.paymentStatus === "OFFICE"
        ? m("confirm.payAtOffice", { price: formatKr(b.priceOre, lang) })
        : formatKr(b.priceOre, lang);
  const text = [
    greeting(b.customer.fullName, lang),
    m(changed ? "confirm.introChanged" : "confirm.intro"),
    [
      m("common.day", { date, period: period(b.block.period, lang) }),
      m(final ? "confirm.timeFinal" : "confirm.timeExpected", { time }),
      m("common.crane", { crane: b.block.crane.name }),
      m("common.boat", { boat: b.boat.name }),
      m("confirm.price", { price }),
    ].join("\n"),
    final
      ? m("confirm.noteFinal")
      : m("confirm.noteExpected", {
          hours: settings.changeDeadlineHours,
          deadline: new Intl.DateTimeFormat(lang === "da" ? "da-DK" : "en-GB", {
            weekday: "long",
            day: "numeric",
            month: "long",
            hour: "2-digit",
            minute: "2-digit",
            timeZone: settings.timeZone,
          }).format(deadline),
        }),
    m("confirm.link", { link: `${config.frontendUrl}/bookings` }),
    questions(settings.contactPhone, lang),
    m("common.signature"),
  ].join("\n\n");
  await emailSender.send({
    to: b.customer.email,
    subject: m(changed ? "confirm.subjectChanged" : "confirm.subject", {
      date,
    }),
    text,
    html: textToHtml(text),
  });
  // The email already carries a final time: no separate time email.
  if (b.assignedStartMinutes !== null)
    await prisma.booking.update({
      where: { id: b.id },
      data: { timeNotifiedAt: new Date() },
    });
}

/** Best effort from request handlers: never fail the booking over an email. */
export function sendBookingConfirmationSoon(bookingId: string) {
  void sendBookingConfirmation(bookingId).catch((err) =>
    console.error(`Confirmation email failed for booking ${bookingId}:`, err),
  );
}

/** Confirm a cancellation to the customer (by them or by the office). */
export async function sendBookingCancelled(
  bookingId: string,
  refunded: boolean,
) {
  const b = await prisma.booking.findUniqueOrThrow({
    where: { id: bookingId },
    include: {
      customer: true,
      boat: true,
      block: { include: { crane: true } },
    },
  });
  if (!b.customer.email || b.customer.deletedAt) return;
  const settings = await loadSettings(prisma);
  const lang = langFor(b.customer.preferredLanguage);
  const m = (key: string, vars?: Record<string, string | number>) =>
    mailText(lang, key, vars);
  const date = formatDateLong(toDateKey(b.block.date), lang);
  const byOffice = !!b.cancelledById && b.cancelledById !== b.customerId;
  const text = [
    greeting(b.customer.fullName, lang),
    m(byOffice ? "cancel.byOffice" : "cancel.byCustomer"),
    [
      m("common.day", { date, period: period(b.block.period, lang) }),
      m("common.crane", { crane: b.block.crane.name }),
      m("common.boat", { boat: b.boat.name }),
    ].join("\n"),
    refunded
      ? m("cancel.refunded")
      : b.paymentStatus === "PAID"
        ? m("cancel.notRefunded")
        : null,
    m("cancel.bookAgain", { link: `${config.frontendUrl}/book` }),
    questions(settings.contactPhone, lang),
    m("common.signature"),
  ]
    .filter((l): l is string => l !== null)
    .join("\n\n");
  await emailSender.send({
    to: b.customer.email,
    subject: m("cancel.subject", { date }),
    text,
    html: textToHtml(text),
  });
}

/** Best effort: the cancellation itself has already happened. */
export function sendBookingCancelledSoon(bookingId: string, refunded: boolean) {
  void sendBookingCancelled(bookingId, refunded).catch((err) =>
    console.error(`Cancellation email failed for booking ${bookingId}:`, err),
  );
}

export async function sendTimeAssignedEmail(args: {
  to: string;
  lang: Lang;
  name: string;
  boatName: string;
  craneName: string;
  date: DateKey;
  startMinutes: number;
}) {
  const lang = langFor(args.lang);
  const m = (key: string, vars?: Record<string, string | number>) =>
    mailText(lang, key, vars);
  const date = formatDateLong(args.date, lang);
  const time = formatMinutes(args.startMinutes);
  const text = [
    greeting(args.name, lang),
    m("time.intro", { crane: args.craneName }),
    m("time.when", { date, time, boat: args.boatName }),
    m("time.note"),
    m("common.signature"),
  ].join("\n\n");
  await emailSender.send({
    to: args.to,
    subject: m("time.subject", { date, time }),
    text,
    html: textToHtml(text),
  });
}
