import { config, HttpError, prisma } from "wasp/server";
import type { StartCheckout } from "wasp/server/operations";
import * as z from "zod";
import { formatDateLong } from "../booking/emails";
import { toDateKey } from "../booking/time";
import { requireUser } from "../server/auth";
import { ensureArgsSchemaOrThrowHttpError } from "../server/validation";
import { stripe } from "./stripe";

// Stripe requires a Checkout Session to stay open at least 30 minutes.
const SESSION_MINUTES = 31;
// The booking keeps its place a little longer than the session, so a payment
// completed in the last second still finds its place in the queue.
const HOLD_MARGIN_MINUTES = 5;

const args = z.object({
  bookingId: z.string(),
  lang: z.enum(["da", "en"]).default("da"),
});

const PERIOD_TEXT = {
  da: { MORNING: "formiddag", AFTERNOON: "eftermiddag" },
  en: { MORNING: "morning", AFTERNOON: "afternoon" },
} as const;

/**
 * Start (or resume) MobilePay payment for a held booking. Returns the Stripe
 * Checkout URL; the client redirects there. The booking becomes CONFIRMED
 * when Stripe's webhook reports the payment (see webhook.ts), never here.
 */
export const startCheckout: StartCheckout<
  z.infer<typeof args>,
  { url: string }
> = async (rawArgs, context) => {
  const user = requireUser(context.user);
  const { bookingId, lang } = ensureArgsSchemaOrThrowHttpError(args, rawArgs);
  const now = new Date();

  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: { block: { include: { crane: true } }, boat: true },
  });
  if (!booking || booking.customerId !== user.id)
    throw new HttpError(404, "Booking not found");
  if (booking.status !== "HELD" || booking.paymentStatus !== "PENDING") {
    throw new HttpError(409, "PAYMENT_NOT_NEEDED", {
      code: "PAYMENT_NOT_NEEDED",
    });
  }
  if (!booking.holdExpiresAt || booking.holdExpiresAt <= now) {
    throw new HttpError(409, "HOLD_EXPIRED", { code: "HOLD_EXPIRED" });
  }

  // Reuse an open session (e.g. the user pressed back and pays again).
  if (booking.stripeCheckoutSessionId) {
    const existing = await stripe.checkout.sessions.retrieve(
      booking.stripeCheckoutSessionId,
    );
    if (existing.status === "open" && existing.url)
      return { url: existing.url };
  }

  const date = toDateKey(booking.block.date);
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    payment_method_types: ["mobilepay"],
    currency: "dkk",
    locale: lang,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "dkk",
          unit_amount: booking.priceOre,
          product_data: {
            name:
              lang === "da"
                ? `Krantid – ${booking.block.crane.name}`
                : `Crane time – ${booking.block.crane.name}`,
            description: `${formatDateLong(date, lang)}, ${
              PERIOD_TEXT[lang][booking.block.period]
            } · ${booking.boat.name}`,
          },
        },
      },
    ],
    customer_email: user.email ?? undefined,
    client_reference_id: booking.id,
    metadata: { bookingId: booking.id },
    payment_intent_data: { metadata: { bookingId: booking.id } },
    expires_at: Math.floor(now.getTime() / 1000) + SESSION_MINUTES * 60,
    // Settings from the marina's Checkout Studio configuration:
    billing_address_collection: "auto",
    phone_number_collection: { enabled: false },
    automatic_tax: { enabled: false },
    allow_promotion_codes: false,
    submit_type: "book",
    success_url: `${config.frontendUrl}/bookings?paid=${booking.id}`,
    cancel_url: `${config.frontendUrl}/bookings?unpaid=${booking.id}`,
  });
  if (!session.url)
    throw new HttpError(502, "Stripe did not return a checkout URL");

  await prisma.booking.update({
    where: { id: booking.id },
    data: {
      stripeCheckoutSessionId: session.id,
      holdExpiresAt: new Date(
        now.getTime() + (SESSION_MINUTES + HOLD_MARGIN_MINUTES) * 60_000,
      ),
    },
  });
  return { url: session.url };
};
