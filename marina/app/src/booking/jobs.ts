import { prisma } from "wasp/server";
import type { ExpireHoldsJob, LockBlocksJob } from "wasp/server/jobs";
import { changeDeadline } from "./engine";
import { sendBookingConfirmation, sendTimeAssignedEmail } from "./emails";
import { loadSettings, lockBlock, lockQueue, tidyBlock } from "./queue";
import { addDays, fromDateKey, toDateKey, todayKey } from "./time";

/** Every minute: release places held by unpaid bookings whose time ran out. */
export const expireHoldsJob: ExpireHoldsJob<
  never,
  { expired: number }
> = async () => {
  const now = new Date();
  const blocks = await prisma.block.findMany({
    where: {
      bookings: { some: { status: "HELD", holdExpiresAt: { lte: now } } },
    },
    select: { id: true, lockedAt: true },
  });
  let expired = 0;
  for (const block of blocks) {
    expired += await prisma.$transaction(async (tx) => {
      await lockBlock(tx, block.id);
      return tidyBlock(tx, block, now);
    });
  }
  return { expired };
};

/**
 * Every 5 minutes: when a block's change deadline has passed, freeze its
 * queue (last compaction), assign exact start times and email customers.
 * Bookings made after this get their final time immediately (createBooking).
 */
export const lockBlocksJob: LockBlocksJob<
  never,
  { locked: number; emailed: number }
> = async () => {
  const now = new Date();
  const settings = await loadSettings(prisma);
  const today = todayKey(now, settings.timeZone);
  const lookahead = Math.ceil(settings.changeDeadlineHours / 24) + 1;

  const candidates = await prisma.block.findMany({
    where: {
      lockedAt: null,
      date: {
        gte: fromDateKey(addDays(today, -1)),
        lte: fromDateKey(addDays(today, lookahead)),
      },
    },
  });

  let locked = 0;
  for (const block of candidates) {
    const deadline = changeDeadline(
      { date: toDateKey(block.date), startMinutes: block.startMinutes },
      settings.changeDeadlineHours,
      settings.timeZone,
    );
    if (now < deadline) continue;

    await prisma.$transaction(async (tx) => {
      await lockBlock(tx, block.id);
      const fresh = await tx.block.findUniqueOrThrow({
        where: { id: block.id },
      });
      if (fresh.lockedAt) return; // another run got here first
      await lockQueue(tx, fresh, now);
    });
    locked++;
  }

  await retryConfirmations(now);
  const emailed = await sendPendingTimeEmails();
  return { locked, emailed };
};

/** Confirmation emails that failed when the booking was made (last 2 days). */
async function retryConfirmations(now: Date) {
  const due = await prisma.booking.findMany({
    where: {
      status: "CONFIRMED",
      confirmationSentAt: null,
      // createdAt, not updatedAt: a failed attempt touches the row, and an
      // address that keeps failing must not be retried forever.
      createdAt: { gte: new Date(now.getTime() - 2 * 86400_000) },
      customer: { email: { not: null }, deletedAt: null },
    },
    select: { id: true },
    take: 20,
  });
  for (const b of due) await sendBookingConfirmation(b.id);
}

/**
 * Email every confirmed booking that has a final time but hasn't been told.
 * Runs after locking, so it also covers late bookings and paid holds.
 */
async function sendPendingTimeEmails(): Promise<number> {
  const due = await prisma.booking.findMany({
    where: {
      status: "CONFIRMED",
      assignedStartMinutes: { not: null },
      timeNotifiedAt: null,
      // Phone customers without email are told by the office instead.
      customer: { email: { not: null }, deletedAt: null },
    },
    include: {
      customer: true,
      boat: true,
      block: { include: { crane: true } },
    },
    take: 50, // stay well under the email provider's rate limits per run
  });
  let sent = 0;
  for (const b of due) {
    try {
      await sendTimeAssignedEmail({
        to: b.customer.email!, // filtered in the query above
        lang: b.customer.preferredLanguage,
        name: b.customer.fullName ?? "",
        boatName: b.boat.name,
        craneName: b.block.crane.name,
        date: toDateKey(b.block.date),
        startMinutes: b.assignedStartMinutes!,
      });
      await prisma.booking.update({
        where: { id: b.id },
        data: { timeNotifiedAt: new Date() },
      });
      sent++;
    } catch (err) {
      // Leave timeNotifiedAt empty so the next run retries.
      console.error(`Time email failed for booking ${b.id}:`, err);
    }
  }
  return sent;
}
