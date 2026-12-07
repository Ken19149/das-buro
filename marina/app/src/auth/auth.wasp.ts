import {
  action,
  job,
  page,
  query,
  route,
  type Auth,
  type EmailAuthConfig,
  type Spec,
} from "@wasp.sh/spec";

import { LoginPage } from "./LoginPage" with { type: "ref" };
import { SignupPage } from "./SignupPage" with { type: "ref" };
import { EmailVerificationPage } from "./email-and-pass/EmailVerificationPage" with { type: "ref" };
import { PasswordResetPage } from "./email-and-pass/PasswordResetPage" with { type: "ref" };
import { RequestPasswordResetPage } from "./email-and-pass/RequestPasswordResetPage" with { type: "ref" };
import {
  getPasswordResetEmailContent,
  getVerificationEmailContent,
} from "./email-and-pass/emails" with { type: "ref" };
import { getEmailUserFields } from "./userSignupFields" with { type: "ref" };
import { LoginCheckPage } from "./LoginCheckPage" with { type: "ref" };
import { deleteOldLoginsJob } from "./loginLog" with { type: "ref" };
import { mailFrom } from "../server/emailSender.wasp";
import {
  answerLoginCheck,
  checkLoginApproval,
  getLoginCheck,
  onAfterLogin,
  onBeforeLogin,
} from "./loginSecurity" with { type: "ref" };
import {
  confirmTwoFactorSetup,
  disableTwoFactor,
  getTwoFactorStatus,
  resetTwoFactor,
  startTwoFactorSetup,
} from "./twoFactor" with { type: "ref" };

const emailAuthMethod: EmailAuthConfig = {
  fromField: mailFrom,
  emailVerification: {
    clientRoute: "EmailVerificationRoute",
    getEmailContentFn: getVerificationEmailContent,
  },
  passwordReset: {
    clientRoute: "PasswordResetRoute",
    getEmailContentFn: getPasswordResetEmailContent,
  },
  userSignupFields: getEmailUserFields,
};

// 🔐 Auth out of the box! https://wasp.sh/docs/auth/overview
export const authConfig: Auth = {
  userEntity: "User",
  methods: {
    // Email + password is the only login method (by design: simplest for members).
    email: emailAuthMethod,
  },
  onAuthFailedRedirectTo: "/login",
  onAuthSucceededRedirectTo: "/",
  // Staff confirm each login by email; everyone gets a "new login" email.
  onBeforeLogin,
  onAfterLogin,
};

export const authSpec: Spec = [
  route("LoginRoute", "/login", page(LoginPage)),
  route("SignupRoute", "/signup", page(SignupPage)),
  route(
    "RequestPasswordResetRoute",
    "/request-password-reset",
    page(RequestPasswordResetPage),
  ),
  route("PasswordResetRoute", "/password-reset", page(PasswordResetPage)),
  route(
    "EmailVerificationRoute",
    "/email-verification",
    page(EmailVerificationPage),
  ),
  // Opened from the login emails: approve a staff login / "this wasn't me".
  route("LoginCheckRoute", "/login-check", page(LoginCheckPage)),
  query(getLoginCheck, { entities: ["LoginEvent"], auth: false }),
  action(answerLoginCheck, { entities: ["LoginEvent"], auth: false }),
  action(checkLoginApproval, { entities: ["LoginEvent"], auth: false }),
  // Login details are personal data: deleted after Settings.loginHistoryDays.
  job(deleteOldLoginsJob, {
    executor: "PgBoss",
    schedule: { cron: "20 3 * * *" }, // daily
    entities: ["LoginEvent", "AuditLog", "Settings"],
  }),
  // Authenticator app for staff (account page; admin reset on the user page).
  query(getTwoFactorStatus, { entities: ["TwoFactor"] }),
  action(startTwoFactorSetup, { entities: ["TwoFactor"] }),
  action(confirmTwoFactorSetup, { entities: ["TwoFactor", "AuditLog"] }),
  action(disableTwoFactor, { entities: ["TwoFactor", "AuditLog"] }),
  action(resetTwoFactor, { entities: ["User", "TwoFactor", "AuditLog"] }),
];
