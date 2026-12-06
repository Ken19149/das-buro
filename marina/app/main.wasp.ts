import { app, page, route } from "@wasp.sh/spec";

import { App } from "./src/client/App" with { type: "ref" };
import { NotFoundPage } from "./src/client/components/NotFoundPage" with { type: "ref" };
import {
  clientEnvValidationSchema,
  serverEnvValidationSchema,
} from "./src/env" with { type: "ref" };
import { LandingPage } from "./src/landing-page/LandingPage" with { type: "ref" };
import { serverMiddleware } from "./src/auth/loginLog" with { type: "ref" };
import { setupServer } from "./src/server/setup" with { type: "ref" };
import { seedDevData } from "./src/server/scripts/dbSeeds" with { type: "ref" };

import { adminSpec } from "./src/admin/admin.wasp";
import { authConfig, authSpec } from "./src/auth/auth.wasp";
import { bookingSpec } from "./src/booking/booking.wasp";
import { head } from "./src/client/head.wasp";
import { membershipSpec } from "./src/membership/membership.wasp";
import { officeSpec } from "./src/office/office.wasp";
import { onboardingSpec } from "./src/onboarding/onboarding.wasp";
import { paymentSpec } from "./src/payment/payment.wasp";
import { emailSender } from "./src/server/emailSender.wasp";
import { systemSpec } from "./src/system/system.wasp";
import { textsSpec } from "./src/texts/texts.wasp";
import { userSpec } from "./src/user/user.wasp";

export default app({
  name: "HolbaekMarina",
  wasp: { version: "^0.26.1" },
  title: "Holbæk Marina – Kranbooking",
  head,
  auth: authConfig,
  db: {
    // `wasp db seed` fills the dev database with cranes, schedules, prices,
    // members and test users. Never run against production.
    seeds: [seedDevData],
  },
  client: {
    rootComponent: App,
    envValidationSchema: clientEnvValidationSchema,
  },
  server: {
    setupFn: setupServer,
    middlewareConfigFn: serverMiddleware,
    envValidationSchema: serverEnvValidationSchema,
  },
  emailSender,
  spec: [
    route("LandingPageRoute", "/", page(LandingPage)),
    route("NotFoundRoute", "*", page(NotFoundPage)),
    authSpec,
    userSpec,
    onboardingSpec,
    bookingSpec,
    paymentSpec,
    adminSpec,
    officeSpec,
    membershipSpec,
    textsSpec,
    systemSpec,
  ],
});
