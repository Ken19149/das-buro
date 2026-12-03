import { action, page, query, route, type Spec } from "@wasp.sh/spec";

import { OnboardingPage } from "./OnboardingPage" with { type: "ref" };
import {
  archiveBoat,
  completeOnboarding,
  createBoat,
  getMyProfile,
  linkMembershipByEmail,
  submitMembershipClaim,
  updateBoat,
  updateProfile,
} from "./operations" with { type: "ref" };

// First-login flow for customers: details → boat → membership → done.
// App.tsx sends customers here until `User.onboardedAt` is set.
export const onboardingSpec: Spec = [
  route(
    "OnboardingRoute",
    "/onboarding",
    page(OnboardingPage, { authRequired: true }),
  ),
  query(getMyProfile, {
    entities: [
      "User",
      "Boat",
      "Membership",
      "MembershipClaim",
      "FeeClaim",
      "Crane",
      "Settings",
    ],
  }),
  action(updateProfile, { entities: ["User"] }),
  action(createBoat, { entities: ["Boat"] }),
  action(updateBoat, { entities: ["Boat"] }),
  action(archiveBoat, { entities: ["Boat", "Booking"] }),
  action(linkMembershipByEmail, { entities: ["Membership", "AuditLog"] }),
  action(submitMembershipClaim, { entities: ["MembershipClaim"] }),
  action(completeOnboarding, { entities: ["User", "Boat"] }),
];
