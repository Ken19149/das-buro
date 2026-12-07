// Admin: remove accounts, and the activity log ("who did what").
import type { Prisma } from "@prisma/client";
import { HttpError, prisma } from "wasp/server";
import type {
  DeleteMyAccount,
  GetAuditLog,
  RemoveUser,
} from "wasp/server/operations";
import * as z from "zod";
import { loadSettings } from "../booking/queue";
import { fromDateKey, toDateKey, todayKey } from "../booking/time";
import { audit } from "../server/audit";
import { LOG_CATEGORIES } from "../shared/log";
import { can, isAdmin } from "../shared/roles";
import { notifyOwners, requireConfirmed } from "../system/guard";
import { requireAdmin, requireUser } from "../server/auth";
import { sendAccountDeletedSoon, type DeletedAccount } from "../server/logins";
import { ensureArgsSchemaOrThrowHttpError } from "../server/validation";

// ---------------------------------------------------------------------------
// Remove an account
// ---------------------------------------------------------------------------

/**
 * "Remove" = deactivate, not delete: the login is deleted (so the person can't
 * sign in, and can sign up again with the same email), the email is cleared,
 * boats are archived and the membership unlinked. The user row stays so old
 * bookings and the activity log still show who it was. Refused while the user
 * has upcoming bookings: cancel those first.
 */
export const removeUser: RemoveUser<{ userId: string }, void> = async (
  rawArgs,
  context,
) => {
  const admin = requireAdmin(context.user);
  const { userId } = ensureArgsSchemaOrThrowHttpError(
    z.object({ userId: z.string() }),
    rawArgs,
  );
  if (userId === admin.id)
    throw new HttpError(400, "You cannot remove yourself");
  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) throw new HttpError(404, "User not found");
  // Office staff and system administrators: only a system administrator,
  // after confirming with the app, and never the last one.
  const staff = isAdmin(target);
  if (staff) {
    if (!can(admin, "users.staffRoles"))
      throw new HttpError(403, "NOT_ALLOWED", { code: "NOT_ALLOWED" });
    await requireConfirmed(admin.id);
    if (
      target.role === "OWNER" &&
      (await prisma.user.count({
        where: { role: "OWNER", deletedAt: null },
      })) <= 1
    )
      throw new HttpError(409, "LAST_OWNER", { code: "LAST_OWNER" });
  }
  const removed = await deactivateUser(userId, admin.id);
  if (staff)
    await notifyOwners(admin, "whatRemoved", {
      user: target.fullName || target.email || `#${target.customerNumber}`,
    });
  if (removed) sendAccountDeletedSoon(removed);
};

/**
 * "Slet min konto" on the account page: the customer removes their own
 * account, the same way an admin would.
 */
export const deleteMyAccount: DeleteMyAccount<void, void> = async (
  _args,
  context,
) => {
  const user = requireUser(context.user);
  if (user.role !== "CUSTOMER")
    throw new HttpError(400, "Staff accounts are removed by an admin");
  const removed = await deactivateUser(user.id, user.id);
  if (removed) sendAccountDeletedSoon(removed);
};

/** Returns where to send the "account deleted" email (null: no email). */
async function deactivateUser(
  userId: string,
  actorId: string,
): Promise<DeletedAccount | null> {
  const settings = await loadSettings(prisma);
  const today = todayKey(new Date(), settings.timeZone);

  return prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { id: userId } });
    if (!user || user.deletedAt) throw new HttpError(404, "User not found");
    const upcoming = await tx.booking.count({
      where: {
        customerId: userId,
        status: { in: ["HELD", "CONFIRMED"] },
        block: { date: { gte: fromDateKey(today) } },
      },
    });
    if (upcoming > 0)
      throw new HttpError(409, "HAS_UPCOMING_BOOKINGS", {
        code: "HAS_UPCOMING_BOOKINGS",
        count: upcoming,
      });

    // Deleting the Auth row also deletes the login identity and all sessions.
    await tx.auth.deleteMany({ where: { userId } });
    await tx.boat.updateMany({
      where: { ownerId: userId, archivedAt: null },
      data: { archivedAt: new Date() },
    });
    await tx.membership.updateMany({
      where: { userId },
      data: { userId: null, linkedAt: null },
    });
    await tx.membershipClaim.updateMany({
      where: { userId, status: "PENDING" },
      data: {
        status: "REJECTED",
        reviewedById: actorId,
        reviewedAt: new Date(),
      },
    });
    await tx.feeClaim.updateMany({
      where: { userId, status: "PENDING" },
      data: {
        status: "REJECTED",
        reviewedById: actorId,
        reviewedAt: new Date(),
      },
    });
    await tx.user.update({
      where: { id: userId },
      data: { deletedAt: new Date(), email: null, role: "CUSTOMER" },
    });
    await audit(tx, {
      actorId,
      action: "user.remove",
      entityType: "User",
      entityId: userId,
      data: {
        name: user.fullName,
        email: user.email,
        role: user.role,
        byCustomer: actorId === userId,
      },
    });
    return user.email
      ? {
          email: user.email,
          name: user.fullName,
          language: user.preferredLanguage,
          byCustomer: actorId === userId,
        }
      : null;
  });
}

// ---------------------------------------------------------------------------
// Activity log
// ---------------------------------------------------------------------------

export type LogRow = {
  id: string;
  createdAt: Date;
  actor: { name: string; role: string } | null; // null = the system
  action: string;
  entityType: string;
  entityId: string;
  /** Human description of what was affected, e.g. "Gerda Hansen · 12. apr. formiddag". */
  subject: string | null;
  data: Prisma.JsonValue;
};

const logArgs = z.object({
  page: z.number().int().min(0).default(0),
  category: z.enum(LOG_CATEGORIES).optional(),
  /** Only entries about this user (as actor, or the booking's customer). */
  userId: z.string().optional(),
});

const PAGE_SIZE = 50;

export const getAuditLog: GetAuditLog<
  z.input<typeof logArgs>,
  { rows: LogRow[]; totalPages: number }
> = async (rawArgs, context) => {
  requireAdmin(context.user);
  const args = ensureArgsSchemaOrThrowHttpError(logArgs, rawArgs ?? {});

  const where: Prisma.AuditLogWhereInput = {};
  if (args.category) {
    const prefixes =
      args.category === "user"
        ? ["user.", "customer.", "profile.", "boat."]
        : args.category === "system"
          ? ["system.", "auth.totp."]
          : [`${args.category}.`];
    where.OR = prefixes.map((p) => ({ action: { startsWith: p } }));
  }
  if (args.userId) {
    const bookingIds = (
      await prisma.booking.findMany({
        where: { customerId: args.userId },
        select: { id: true },
      })
    ).map((b) => b.id);
    where.AND = [
      {
        OR: [
          { actorId: args.userId },
          { entityType: "User", entityId: args.userId },
          { entityType: "Booking", entityId: { in: bookingIds } },
        ],
      },
    ];
  }

  const [rows, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: args.page * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { actor: true },
    }),
    prisma.auditLog.count({ where }),
  ]);

  // Resolve what each entry is about, in a few batched lookups.
  const ids = (type: string) => [
    ...new Set(
      rows.filter((r) => r.entityType === type).map((r) => r.entityId),
    ),
  ];
  const [users, bookings, cranes, blocks, claims, boats] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: ids("User") } } }),
    prisma.booking.findMany({
      where: { id: { in: ids("Booking") } },
      include: { customer: true, block: { include: { crane: true } } },
    }),
    prisma.crane.findMany({ where: { id: { in: ids("Crane") } } }),
    prisma.block.findMany({
      where: { id: { in: ids("Block") } },
      include: { crane: true },
    }),
    prisma.membershipClaim.findMany({
      where: { id: { in: ids("MembershipClaim") } },
      include: { user: true },
    }),
    prisma.boat.findMany({
      where: { id: { in: ids("Boat") } },
      include: { owner: true },
    }),
  ]);
  const userName = (u: { fullName: string | null; email: string | null }) =>
    u.fullName ?? u.email ?? "—";
  const dayText = (date: Date, period: string, crane: string) =>
    `${toDateKey(date)} ${period} · ${crane}`;

  return {
    totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    rows: rows.map((r) => {
      let subject: string | null = null;
      if (r.entityType === "User") {
        const u = users.find((x) => x.id === r.entityId);
        subject = u ? userName(u) : null;
      } else if (r.entityType === "Booking") {
        const b = bookings.find((x) => x.id === r.entityId);
        subject = b
          ? `${userName(b.customer)} · ${dayText(
              b.block.date,
              b.block.period,
              b.block.crane.name,
            )}`
          : null;
      } else if (r.entityType === "Crane") {
        subject = cranes.find((x) => x.id === r.entityId)?.name ?? null;
      } else if (r.entityType === "Block") {
        const b = blocks.find((x) => x.id === r.entityId);
        subject = b ? dayText(b.date, b.period, b.crane.name) : null;
      } else if (r.entityType === "MembershipClaim") {
        const c = claims.find((x) => x.id === r.entityId);
        subject = c ? `${userName(c.user)} · ${c.memberNumber}` : null;
      } else if (r.entityType === "Boat") {
        const b = boats.find((x) => x.id === r.entityId);
        subject = b ? `${b.name} · ${userName(b.owner)}` : null;
      }
      return {
        id: r.id,
        createdAt: r.createdAt,
        actor: r.actor ? { name: userName(r.actor), role: r.actor.role } : null,
        action: r.action,
        entityType: r.entityType,
        entityId: r.entityId,
        subject,
        data: r.data,
      };
    }),
  };
};
