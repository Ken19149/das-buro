import Stripe from "stripe";
import { env } from "wasp/server";

// No apiVersion pinned: uses the account's default API version.
export const stripe = new Stripe(env.STRIPE_API_KEY);
