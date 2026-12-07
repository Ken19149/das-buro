// "Who did what" for the admin log (AuditLog). Write it in the same
// transaction as the change it describes.
import type { Prisma, PrismaClient } from "@prisma/client";

export function audit(
  db: Prisma.TransactionClient | PrismaClient,
  entry: {
    actorId: string | null; // null = system (jobs, webhooks)
    action: string; // e.g. "booking.cancel" — translated in the admin log
    entityType:
      | "Booking"
      | "User"
      | "Boat"
      | "Crane"
      | "Block"
      | "MembershipClaim"
      | "Settings"
      | "Schedule"
      | "System";
    entityId: string;
    data?: Prisma.InputJsonValue;
  },
) {
  return db.auditLog.create({ data: entry });
}
