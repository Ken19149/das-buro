import type Stripe from "stripe";
import { currentStripe } from "../system/connections";

/**
 * The Stripe client for the key set under System → Forbindelser (or in the
 * server's environment). A proxy, so a new key takes effect without a restart.
 */
export const stripe = new Proxy({} as Stripe, {
  get: (_target, prop) => Reflect.get(currentStripe(), prop),
});
