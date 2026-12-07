import {
  type GetPasswordResetEmailContentFn,
  type GetVerificationEmailContentFn,
} from "wasp/server/auth";
import { escapeHtml } from "../../server/logins";
import { englishEnabled, mailText } from "../../server/texts";

// Sent before we know the user's language: Danish, plus one English line while
// English is switched on. Texts: shared/emailTexts.ts.

const m = (key: string) => mailText("da", key);

function content(kind: "verify" | "reset", link: string) {
  const english = englishEnabled() ? m(`${kind}.english`) : null;
  const paragraphs = [m(`${kind}.intro`), m(`${kind}.action`)];
  const br = (s: string) => escapeHtml(s).replace(/\n/g, "<br>");
  return {
    subject: m(`${kind}.subject`),
    text: [...paragraphs, english, link, m("common.signature")]
      .filter(Boolean)
      .join("\n\n"),
    html: `
<div style="font-family: Arial, sans-serif; font-size: 18px; line-height: 1.5; color: #111; max-width: 560px">
  ${paragraphs.map((p) => `<p>${br(p)}</p>`).join("\n  ")}
  ${english ? `<p><em>${br(english)}</em></p>` : ""}
  <p><a href="${link}" style="display:inline-block; background:#002142; color:#fff; padding:14px 24px; border-radius:6px; text-decoration:none; font-weight:bold">${br(
    m(`${kind}.button`),
  )}</a></p>
  <p style="font-size:14px; color:#555">${br(
    m("button.copyLink"),
  )}<br>${link}</p>
  <p>${br(m("common.signature"))}</p>
</div>`,
  };
}

export const getVerificationEmailContent: GetVerificationEmailContentFn = ({
  verificationLink,
}) => content("verify", verificationLink);

export const getPasswordResetEmailContent: GetPasswordResetEmailContentFn = ({
  passwordResetLink,
}) => content("reset", passwordResetLink);
