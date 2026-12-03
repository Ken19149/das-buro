import { type EmailSender } from "@wasp.sh/spec";

// The sender of every email. The address must be on a domain verified in
// Resend. Set when the app is BUILT (MAIL_FROM_ADDRESS / MAIL_FROM_NAME in the
// environment of `wasp build`); the default is the development sender.
export const mailFrom = {
  name: process.env.MAIL_FROM_NAME || "Holbæk Marina",
  email: process.env.MAIL_FROM_ADDRESS || "noreply@beready.agency",
};

// Emails are sent through Resend (needs RESEND_API_KEY in .env.server).
export const emailSender: EmailSender = {
  provider: "Resend",
  defaultFrom: mailFrom,
};
