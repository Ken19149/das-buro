import { defineUserSignupFields } from "wasp/auth/providers/types";
import { env } from "wasp/server";
import { z } from "zod";

const emailDataSchema = z.object({
  email: z.string(),
});

function normalizeEmail(data: unknown): string {
  return emailDataSchema.parse(data).email.trim().toLowerCase();
}

export const getEmailUserFields = defineUserSignupFields({
  email: (data) => normalizeEmail(data),
  // Emails listed in ADMIN_EMAILS become admins on signup (bootstrap for staff).
  // Everyone else starts as a customer; admins can promote operators in the UI.
  role: (data) => {
    const email = normalizeEmail(data);
    const admins = env.ADMIN_EMAILS.map((e) => e.toLowerCase());
    return admins.includes(email) ? "ADMIN" : "CUSTOMER";
  },
});
