import { prisma } from "wasp/server";
import { stripe } from "./stripe";

/**
 * Refund a booking's payment in full and record it. Idempotent per booking
 * (Stripe idempotency key), so a retried call can't refund twice.
 */
export async function refundPayment(
  bookingId: string,
  paymentIntentId: string,
  reason:
    | "cancelled_by_staff"
    | "cancelled_before_deadline"
    | "paid_after_release",
): Promise<void> {
  await stripe.refunds.create(
    { payment_intent: paymentIntentId, metadata: { bookingId, reason } },
    { idempotencyKey: `refund-${bookingId}` },
  );
  await prisma.booking.update({
    where: { id: bookingId },
    data: { paymentStatus: "REFUNDED" },
  });
  await prisma.auditLog.create({
    data: {
      actorId: null,
      action: "payment.refunded",
      entityType: "Booking",
      entityId: bookingId,
      data: { reason },
    },
  });
}

/** Close an unpaid checkout so it can't be paid after the booking is gone. */
export async function expireCheckoutSession(sessionId: string): Promise<void> {
  try {
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    if (session.status === "open")
      await stripe.checkout.sessions.expire(sessionId);
  } catch (err) {
    console.error(`Could not expire checkout session ${sessionId}:`, err);
  }
}
