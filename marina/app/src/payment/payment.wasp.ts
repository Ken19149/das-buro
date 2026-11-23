import { action, api, type Spec } from "@wasp.sh/spec";

import { startCheckout } from "./checkout" with { type: "ref" };
import {
  stripeWebhook,
  stripeWebhookMiddleware,
} from "./webhook" with { type: "ref" };

// MobilePay via Stripe Checkout.
//   Dev:     stripe listen --forward-to localhost:3101/payments/stripe-webhook
//   Staging: https://marina.beready.agency/api/payments/stripe-webhook
export const paymentSpec: Spec = [
  action(startCheckout, { entities: ["Booking"] }),
  api("POST", "/payments/stripe-webhook", stripeWebhook, {
    middlewareConfigFn: stripeWebhookMiddleware,
    entities: ["Booking", "ProcessedWebhookEvent"],
  }),
];
