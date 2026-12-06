import * as z from "zod";

export const stripeEnvSchema = z.object({
  // Secret key: sk_test_… in dev/staging, sk_live_… (marina's own account) in production.
  // Optional: normally set by the system administrator in the website.
  STRIPE_API_KEY: z.string().optional(),
  // Webhook signing secret (whsec_…): from `stripe listen --print-secret` in dev,
  // from the webhook endpoint in the Stripe dashboard in staging/production.
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
});
