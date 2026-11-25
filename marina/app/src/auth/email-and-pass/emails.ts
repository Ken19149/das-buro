import {
  type GetPasswordResetEmailContentFn,
  type GetVerificationEmailContentFn,
} from "wasp/server/auth";

// Sent before we know the user's language: Danish first, short English below.

function html(paragraphs: string[], link: string, button: string): string {
  return `
<div style="font-family: Arial, sans-serif; font-size: 18px; line-height: 1.5; color: #111; max-width: 560px">
  ${paragraphs.map((p) => `<p>${p}</p>`).join("\n  ")}
  <p><a href="${link}" style="display:inline-block; background:#002142; color:#fff; padding:14px 24px; border-radius:6px; text-decoration:none; font-weight:bold">${button}</a></p>
  <p style="font-size:14px; color:#555">Virker knappen ikke? Kopiér dette link ind i din browser:<br>${link}</p>
  <p>Venlig hilsen<br>Holbæk Marina</p>
</div>`;
}

export const getVerificationEmailContent: GetVerificationEmailContentFn = ({
  verificationLink,
}) => ({
  subject: "Bekræft din e-mail – Holbæk Marina",
  text: `Tak fordi du har oprettet en konto hos Holbæk Marina.\n\nKlik på linket for at bekræfte din e-mail. Derefter kan du logge ind:\n${verificationLink}\n\n(English: click the link above to confirm your email address.)\n\nVenlig hilsen\nHolbæk Marina`,
  html: html(
    [
      "Tak fordi du har oprettet en konto hos Holbæk Marina.",
      "Klik på knappen for at bekræfte din e-mail. Derefter kan du logge ind.",
      "<em>English: click the button to confirm your email address.</em>",
    ],
    verificationLink,
    "Bekræft e-mail",
  ),
});

export const getPasswordResetEmailContent: GetPasswordResetEmailContentFn = ({
  passwordResetLink,
}) => ({
  subject: "Vælg ny adgangskode – Holbæk Marina",
  text: `Du har bedt om at vælge en ny adgangskode.\n\nKlik på linket for at vælge en ny:\n${passwordResetLink}\n\nHar du ikke bedt om det, kan du se bort fra denne e-mail.\n\n(English: click the link above to choose a new password.)\n\nVenlig hilsen\nHolbæk Marina`,
  html: html(
    [
      "Du har bedt om at vælge en ny adgangskode.",
      "Klik på knappen for at vælge en ny. Har du ikke bedt om det, kan du se bort fra denne e-mail.",
      "<em>English: click the button to choose a new password.</em>",
    ],
    passwordResetLink,
    "Vælg ny adgangskode",
  ),
});
