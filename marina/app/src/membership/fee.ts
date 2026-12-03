// This year's membership fee as the customer sees it.
import type { Prisma, PrismaClient } from "@prisma/client";
import { feeDueDate } from "../booking/engine";
import { todayKey, type DateKey } from "../booking/time";

export type FeeState = {
  year: number;
  paid: boolean;
  /** Last day to pay in time. */
  dueDate: DateKey;
  /** Not paid and the due date has passed: non-member prices apply. */
  overdue: boolean;
  /** The customer's latest "I have paid" for this year. */
  claim: "PENDING" | "REJECTED" | null;
};

type FeeSettings = {
  membershipFeeCheck: boolean;
  membershipFeeDueMonth: number;
  membershipFeeDueDay: number;
  timeZone: string;
};

export async function loadFeeState(
  db: Prisma.TransactionClient | PrismaClient,
  userId: string,
  membership: { status: string; paidYear: number | null } | null,
  settings: FeeSettings,
): Promise<FeeState | null> {
  if (!settings.membershipFeeCheck || membership?.status !== "ACTIVE")
    return null;
  const today = todayKey(new Date(), settings.timeZone);
  const year = Number(today.slice(0, 4));
  const paid = (membership.paidYear ?? 0) >= year;
  const dueDate = feeDueDate(year, {
    dueMonth: settings.membershipFeeDueMonth,
    dueDay: settings.membershipFeeDueDay,
  });
  const claim = paid
    ? null
    : await db.feeClaim.findFirst({
        where: { userId, year },
        orderBy: { createdAt: "desc" },
        select: { status: true },
      });
  return {
    year,
    paid,
    dueDate,
    overdue: !paid && today > dueDate,
    // APPROVED but not paid = the office undid the payment: ask again.
    claim: !claim || claim.status === "APPROVED" ? null : claim.status,
  };
}
