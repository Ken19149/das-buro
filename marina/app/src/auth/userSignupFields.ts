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
  // Emails listed in ADMIN_EMAILS become system administrators on signup (the
  // first person to set the system up). Everyone else starts as a customer;
  // staff roles are given in the website.
  role: (data) => {
    const email = normalizeEmail(data);
    const admins = env.ADMIN_EMAILS.map((e) => e.toLowerCase());
    return admins.includes(email) ? "OWNER" : "CUSTOMER";
  },
});
