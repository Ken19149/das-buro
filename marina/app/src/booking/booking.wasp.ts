import { action, job, page, query, route, type Spec } from "@wasp.sh/spec";

import { BookPage } from "./BookPage" with { type: "ref" };
import { MyBookingsPage } from "./MyBookingsPage" with { type: "ref" };
import { PricesPage } from "./PricesPage" with { type: "ref" };

import { expireHoldsJob, lockBlocksJob } from "./jobs" with { type: "ref" };
import {
  cancelBooking,
  changeBooking,
  createBooking,
  getAvailability,
  getMyBookings,
} from "./operations" with { type: "ref" };

// Booking operations use `prisma` directly (transactions + row locks), so the
// entities lists are mainly for Wasp's client-side cache invalidation.
const BOOKING_ENTITIES = ["Booking", "Block", "Boat", "Crane"] as const;

export const bookingSpec: Spec = [
  route("BookRoute", "/book", page(BookPage, { authRequired: true })),
  route(
    "MyBookingsRoute",
    "/bookings",
    page(MyBookingsPage, { authRequired: true }),
  ),
  // Public: prices and rules, generated from the admin's settings.
  route("PricesRoute", "/prices", page(PricesPage)),

  query(getAvailability, {
    entities: [...BOOKING_ENTITIES, "Membership", "Settings"],
  }),
  query(getMyBookings, { entities: [...BOOKING_ENTITIES] }),
  action(createBooking, { entities: [...BOOKING_ENTITIES] }),
  action(cancelBooking, { entities: [...BOOKING_ENTITIES] }),
  action(changeBooking, { entities: [...BOOKING_ENTITIES] }),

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
