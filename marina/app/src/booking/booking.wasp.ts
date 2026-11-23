import { action, job, query, type Spec } from "@wasp.sh/spec";

import { expireHoldsJob, lockBlocksJob } from "./jobs" with { type: "ref" };
import {
  cancelBooking,
  createBooking,
  getAvailability,
  getMyBookings,
} from "./operations" with { type: "ref" };

// Booking operations use `prisma` directly (transactions + row locks), so the
// entities lists are mainly for Wasp's client-side cache invalidation.
const BOOKING_ENTITIES = ["Booking", "Block", "Boat", "Crane"] as const;

export const bookingSpec: Spec = [
  query(getAvailability, { entities: [...BOOKING_ENTITIES] }),
  query(getMyBookings, { entities: [...BOOKING_ENTITIES] }),
  action(createBooking, { entities: [...BOOKING_ENTITIES] }),
  action(cancelBooking, { entities: [...BOOKING_ENTITIES] }),

  job(expireHoldsJob, {
    executor: "PgBoss",
    schedule: { cron: "* * * * *" }, // every minute
    entities: ["Booking", "Block"],
  }),
  job(lockBlocksJob, {
    executor: "PgBoss",
    schedule: { cron: "*/5 * * * *" }, // every 5 minutes
    entities: ["Booking", "Block", "Settings"],
  }),
];
