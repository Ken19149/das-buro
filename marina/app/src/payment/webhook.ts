import { Prisma } from "@prisma/client";
import express from "express";
import type Stripe from "stripe";
import { prisma, type MiddlewareConfigFn } from "wasp/server";
import type { StripeWebhook } from "wasp/server/api";
import { sendBookingConfirmation } from "../booking/emails";
import { compactBlock, lockBlock } from "../booking/queue";
import { refundPayment } from "./refunds";
import { stripe } from "./stripe";
import { webhookSecret } from "../system/connections";

/** Stripe signs the raw body, so this route must not JSON-parse it. */
export const stripeWebhookMiddleware: MiddlewareConfigFn = (
  middlewareConfig,
) => {
  middlewareConfig.delete("express.json");
  middlewareConfig.set(
    "express.raw",
    express.raw({ type: "application/json" }),
  );
  return middlewareConfig;
};

type FollowUp = {
  bookingId: string;
  refundPaymentIntent?: string;
  /** Payment confirmed the booking: send the confirmation email. */
  confirmed?: boolean;
};

export const stripeWebhook: StripeWebhook = async (req, res) => {
  let event: Stripe.Event;
  try {
    const signature = req.headers["stripe-signature"];
    if (typeof signature !== "string")
      throw new Error("Missing stripe-signature header");
    event = stripe.webhooks.constructEvent(
      req.body,
      signature,
      webhookSecret(),
    );
  } catch (err) {
    console.error("Stripe webhook signature check failed:", err);
    return res.status(400).json({ error: "Invalid signature" });
  }

  try {
    const followUp = await handleEvent(event);
    // External calls (refunds, email) only after our own state is committed.
    if (followUp?.confirmed) await sendBookingConfirmation(followUp.bookingId);
    if (followUp?.refundPaymentIntent) {
      await refundPayment(
        followUp.bookingId,
        followUp.refundPaymentIntent,
        "paid_after_release",
      );
    }
    return res.status(204).send();
  } catch (err) {
    console.error(`Stripe webhook ${event.type} (${event.id}) failed:`, err);
    // Non-2xx → Stripe retries later.
    return res.status(500).json({ error: "Webhook handling failed" });
  }
};

/**
 * Apply one event exactly once: the ProcessedWebhookEvent row is written in
 * the same transaction as the booking changes, so retries are no-ops.
 */
async function handleEvent(event: Stripe.Event): Promise<FollowUp | null> {
  const session = event.data.object as Stripe.Checkout.Session;
  const bookingId = session.metadata?.bookingId;
  const relevant = [
    "checkout.session.completed",
    "checkout.session.async_payment_succeeded",
    "checkout.session.async_payment_failed",
    "checkout.session.expired",
  ].includes(event.type);
  if (!relevant || !bookingId) return null;

  try {
    return await prisma.$transaction(async (tx) => {
      await tx.processedWebhookEvent.create({
        data: { paymentProcessorEventId: event.id, eventType: event.type },
      });
      const booking = await tx.booking.findUnique({ where: { id: bookingId } });
      if (!booking) {
        console.error(
          `Stripe event ${event.id} for unknown booking ${bookingId}`,
        );
        return null;
      }
      await lockBlock(tx, booking.blockId);
      const fresh = await tx.booking.findUniqueOrThrow({
        where: { id: bookingId },
      });

      const paid =
        event.type === "checkout.session.async_payment_succeeded" ||
        (event.type === "checkout.session.completed" &&
          session.payment_status === "paid");
      const failed =
        event.type === "checkout.session.async_payment_failed" ||
        event.type === "checkout.session.expired";

      if (paid) {
        const paymentIntent =
          typeof session.payment_intent === "string"
            ? session.payment_intent
            : session.payment_intent?.id;
        if (fresh.status === "HELD") {
          await tx.booking.update({
            where: { id: fresh.id },
            data: {
              status: "CONFIRMED",
              paymentStatus: "PAID",
              paidAt: new Date(),
              holdExpiresAt: null,
              stripePaymentIntentId: paymentIntent ?? null,
            },
          });
          await audit(tx, fresh.id, "payment.paid", { event: event.id });
          return { bookingId: fresh.id, confirmed: true };
        }
        if (fresh.paymentStatus === "PAID") return null; // already applied
        // Paid, but the place was released meanwhile (cancelled/expired):
        // record the payment and refund it automatically.
        await tx.booking.update({
          where: { id: fresh.id },
          data: {
            paymentStatus: "PAID",
            paidAt: new Date(),
            stripePaymentIntentId: paymentIntent ?? null,
          },
        });
        await audit(tx, fresh.id, "payment.paid_after_release", {
          event: event.id,
          status: fresh.status,
        });
        return paymentIntent
          ? { bookingId: fresh.id, refundPaymentIntent: paymentIntent }
          : null;
      }

      if (
        failed &&
        fresh.status === "HELD" &&
        fresh.paymentStatus === "PENDING"
      ) {
        const block = await tx.block.findUniqueOrThrow({
          where: { id: fresh.blockId },
        });
        await tx.booking.update({
          where: { id: fresh.id },
          data: {
            status: "EXPIRED",
            slotOffset: null,
            paymentStatus: "FAILED",
            holdExpiresAt: null,
          },
        });
        if (!block.lockedAt) await compactBlock(tx, block.id, new Date());
        await audit(tx, fresh.id, "payment.failed", {
          event: event.id,
          type: event.type,
        });
      }
      return null;
    });
  } catch (err) {
    // Unique violation on the event id: already processed. Acknowledge.
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    )
      return null;
    throw err;
  }
}

function audit(
  tx: Prisma.TransactionClient,
  bookingId: string,
  action: string,
  data: object,
) {
  return tx.auditLog.create({
    data: {
      actorId: null,
      action,
      entityType: "Booking",
      entityId: bookingId,
      data,
    },
  });
}
