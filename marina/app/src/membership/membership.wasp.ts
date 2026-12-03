import { action, query, type Spec } from "@wasp.sh/spec";

import {
  getFeeClaims,
  reviewFeeClaim,
  submitFeeClaim,
} from "./operations" with { type: "ref" };

// Yearly membership fee: the customer says "I have paid", the office checks.
export const membershipSpec: Spec = [
  action(submitFeeClaim, { entities: ["FeeClaim", "Membership"] }),
  query(getFeeClaims, { entities: ["FeeClaim", "Membership", "User"] }),
  action(reviewFeeClaim, {
    entities: ["FeeClaim", "Membership", "User", "AuditLog"],
  }),
];
