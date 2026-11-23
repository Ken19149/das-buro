import { type EmailSender } from "@wasp.sh/spec";

// Emails are sent through Resend (needs RESEND_API_KEY in .env.server).
// The from-address must be on a domain verified in Resend: currently
// beready.agency for staging. At launch, switch to the marina's own domain.
export const emailSender: EmailSender = {
  provider: "Resend",
  defaultFrom: {
    name: "Holbæk Marina",
    email: "noreply@beready.agency",
  },
};
