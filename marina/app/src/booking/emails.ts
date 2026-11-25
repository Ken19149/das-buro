// Booking emails (server side). Kept tiny and dependency-free; texts are in
// Danish and English and picked by User.preferredLanguage.

import { config, prisma } from "wasp/server";
import { emailSender } from "wasp/server/email";
import { changeDeadline, startMinutesFor } from "./engine";
import { loadSettings } from "./queue";
import { formatMinutes, fromDateKey, toDateKey, type DateKey } from "./time";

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

const confirmTexts = {
  da: {
    subject: (d: string, changed: boolean) =>
      changed ? `Ændret: kranbooking ${d}` : `Bekræftelse: kranbooking ${d}`,
    period: { MORNING: "formiddag", AFTERNOON: "eftermiddag" },
    lines: (a: ConfirmArgs) => [
      `Hej ${a.name}`,
      a.changed
        ? `Din booking er flyttet. Her er den nye tid:`
        : `Tak for din booking. Her er de vigtigste oplysninger:`,
      [
        `Dag: ${a.date} (${a.period})`,
        a.finalTime
          ? `Tid: kl. ${a.time}`
          : `Forventet tid: ca. kl. ${a.time} eller lidt før`,
        `Kran: ${a.crane}`,
        `Båd: ${a.boat}`,
        `Pris: ${a.price}`,
      ].join("\n"),
      a.finalTime
        ? `Tiden er endelig. Mød venligst op til tiden.`
        : `Den endelige tid sender vi på e-mail ${a.deadlineHours} timer før (${a.deadline}). Indtil da kan du ændre eller aflyse under "Mine bookinger".`,
      `Se dine bookinger: ${a.link}`,
      a.phone
        ? `Spørgsmål? Ring til havnekontoret på ${a.phone}.`
        : `Spørgsmål? Kontakt havnekontoret.`,
      `Venlig hilsen\nHolbæk Marina`,
    ],
    free: "Gratis",
    freeLift: "Gratis (et af dine inkluderede kranløft)",
    office: (p: string) => `${p} – betales på havnekontoret`,
  },
  en: {
    subject: (d: string, changed: boolean) =>
      changed
        ? `Changed: crane booking ${d}`
        : `Confirmation: crane booking ${d}`,
    period: { MORNING: "morning", AFTERNOON: "afternoon" },
    lines: (a: ConfirmArgs) => [
      `Hi ${a.name}`,
      a.changed
        ? `Your booking has been moved. Here is the new time:`
        : `Thank you for your booking. Here are the details:`,
      [
        `Day: ${a.date} (${a.period})`,
        a.finalTime
          ? `Time: ${a.time}`
          : `Expected time: about ${a.time} or a little earlier`,
        `Crane: ${a.crane}`,
        `Boat: ${a.boat}`,
        `Price: ${a.price}`,
      ].join("\n"),
      a.finalTime
        ? `This time is final. Please be there on time.`
        : `We will email the final time ${a.deadlineHours} hours before (${a.deadline}). Until then you can change or cancel under "My bookings".`,
      `See your bookings: ${a.link}`,
      a.phone
        ? `Questions? Call the harbour office on ${a.phone}.`
        : `Questions? Contact the harbour office.`,
      `Kind regards\nHolbæk Marina`,
    ],
    free: "Free",
    freeLift: "Free (one of your included lifts)",
    office: (p: string) => `${p} – paid at the harbour office`,
  },
} as const;

type ConfirmArgs = {
  changed: boolean;
  name: string;
  date: string;
  period: string;
  time: string;
  finalTime: boolean;
  crane: string;
  boat: string;
  price: string;
  deadline: string;
  deadlineHours: number;
  link: string;
  phone: string | null;
};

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
  const lang = b.customer.preferredLanguage;
  const t = confirmTexts[lang];
  const dateKey = toDateKey(b.block.date);
  const d = formatDateLong(dateKey, lang);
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
  const price =
    b.priceOre === 0
      ? b.freeLift
        ? t.freeLift
        : t.free
      : b.paymentStatus === "OFFICE"
        ? t.office(formatKr(b.priceOre, lang))
        : formatKr(b.priceOre, lang);
  const lines = t.lines({
    changed,
    name: b.customer.fullName ?? "",
    date: d,
    period: t.period[b.block.period],
    time: formatMinutes(start),
    finalTime: b.assignedStartMinutes !== null,
    crane: b.block.crane.name,
    boat: b.boat.name,
    price,
    deadline: new Intl.DateTimeFormat(lang === "da" ? "da-DK" : "en-GB", {
      weekday: "long",
      day: "numeric",
      month: "long",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: settings.timeZone,
    }).format(deadline),
    deadlineHours: settings.changeDeadlineHours,
    link: `${config.frontendUrl}/bookings`,
    phone: settings.contactPhone,
  });
  const text = lines.join("\n\n");
  await emailSender.send({
    to: b.customer.email,
    subject: t.subject(d, changed),
    text,
    html: toHtml(text),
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

const cancelTexts = {
  da: {
    subject: (d: string) => `Aflyst: kranbooking ${d}`,
    period: { MORNING: "formiddag", AFTERNOON: "eftermiddag" },
    lines: (a: CancelArgs) => [
      `Hej ${a.name}`,
      a.byOffice
        ? `Havnekontoret har aflyst din kranbooking:`
        : `Du har aflyst din kranbooking:`,
      `Dag: ${a.date} (${a.period})\nKran: ${a.crane}\nBåd: ${a.boat}`,
      a.refunded
        ? `Du får pengene tilbage på MobilePay. Det kan tage nogle dage, før de er på din konto.`
        : a.paidNoRefund
          ? `Betalingen refunderes ikke ved aflysning.`
          : null,
      `Du kan booke en ny tid her: ${a.link}`,
      a.phone
        ? `Spørgsmål? Ring til havnekontoret på ${a.phone}.`
        : `Spørgsmål? Kontakt havnekontoret.`,
      `Venlig hilsen\nHolbæk Marina`,
    ],
  },
  en: {
    subject: (d: string) => `Cancelled: crane booking ${d}`,
    period: { MORNING: "morning", AFTERNOON: "afternoon" },
    lines: (a: CancelArgs) => [
      `Hi ${a.name}`,
      a.byOffice
        ? `The harbour office has cancelled your crane booking:`
        : `You have cancelled your crane booking:`,
      `Day: ${a.date} (${a.period})\nCrane: ${a.crane}\nBoat: ${a.boat}`,
      a.refunded
        ? `Your MobilePay payment will be refunded. It can take a few days to reach your account.`
        : a.paidNoRefund
          ? `Paid bookings are not refunded when cancelled.`
          : null,
      `You can book a new time here: ${a.link}`,
      a.phone
        ? `Questions? Call the harbour office on ${a.phone}.`
        : `Questions? Contact the harbour office.`,
      `Kind regards\nHolbæk Marina`,
    ],
  },
} as const;

type CancelArgs = {
  byOffice: boolean;
  paidNoRefund: boolean;
  name: string;
  date: string;
  period: string;
  crane: string;
  boat: string;
  refunded: boolean;
  link: string;
  phone: string | null;
};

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
  const lang = b.customer.preferredLanguage;
  const t = cancelTexts[lang];
  const d = formatDateLong(toDateKey(b.block.date), lang);
  const text = t
    .lines({
      byOffice: !!b.cancelledById && b.cancelledById !== b.customerId,
      paidNoRefund: b.paymentStatus === "PAID" && !refunded,
      name: b.customer.fullName ?? "",
      date: d,
      period: t.period[b.block.period],
      crane: b.block.crane.name,
      boat: b.boat.name,
      refunded,
      link: `${config.frontendUrl}/book`,
      phone: settings.contactPhone,
    })
    .filter((l): l is string => l !== null)
    .join("\n\n");
  await emailSender.send({
    to: b.customer.email,
    subject: t.subject(d),
    text,
    html: toHtml(text),
  });
}

/** Best effort: the cancellation itself has already happened. */
export function sendBookingCancelledSoon(bookingId: string, refunded: boolean) {
  void sendBookingCancelled(bookingId, refunded).catch((err) =>
    console.error(`Cancellation email failed for booking ${bookingId}:`, err),
  );
}

function toHtml(text: string) {
  return text
    .split("\n\n")
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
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
  const t = texts[args.lang];
  const d = formatDateLong(args.date, args.lang);
  const time = formatMinutes(args.startMinutes);
  const text = t.body(args.name, args.boatName, d, time, args.craneName);
  await emailSender.send({
    to: args.to,
    subject: t.subject(d, time),
    text,
    html: toHtml(text),
  });
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
