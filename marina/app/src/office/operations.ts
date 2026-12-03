// Harbour office (staff) operations. Every function checks the role.
import { HttpError, prisma } from "wasp/server";
import type {
  CreateCustomerByStaff,
  GetDaySchedule,
  GetMembershipClaims,
  ReviewMembershipClaim,
  SearchCustomers,
  SetBookingOutcome,
  StaffCreateBooking,
  UpdateStaffNote,
} from "wasp/server/operations";
import * as z from "zod";
import {
  capacitySlots,
  isMemberOn,
  unpaidFeeYear,
  LIVE_STATUSES,
  PERIODS,
  scheduledBlock,
  startMinutesFor,
  type Period,
} from "../booking/engine";
import { placeBooking } from "../booking/operations";
import {
  feeRuleFrom,
  loadClosures,
  loadSettings,
  loadTemplates,
  toMembership,
} from "../booking/queue";
import {
  fromDateKey,
  toDateKey,
  todayKey,
  type DateKey,
} from "../booking/time";
import { boatData } from "../onboarding/operations";
import { boatInputSchema, phoneSchema } from "../onboarding/schemas";
import { requireAdmin, requireStaff } from "../server/auth";
import {
  createEmailLogin,
  ensureEmailFree,
  sendLoginInviteSoon,
} from "../server/logins";
import { ensureArgsSchemaOrThrowHttpError } from "../server/validation";

const dateKeySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

// ---------------------------------------------------------------------------
// Day schedule
// ---------------------------------------------------------------------------

export type ScheduleBooking = {
  id: string;
  slotOffset: number;
  slotCount: number;
  /** Final time if the queue is locked, otherwise the current estimate. */
  startMinutes: number;
  timeIsFinal: boolean;
  status: "HELD" | "CONFIRMED" | "COMPLETED" | "NO_SHOW";
  paymentStatus: string;
  priceOre: number;
  customer: {
    id: string;
    customerNumber: number;
    name: string;
    phone: string | null;
    email: string | null;
    isMember: boolean;
    /** Active member whose fee for this year isn't registered (past due). */
    unpaidFeeYear: number | null;
    /** Earlier bookings where the customer didn't show up. */
    noShows: number;
  };
  boat: {
    name: string;
    model: string | null;
    type: string;
    lengthCm: number;
    widthCm: number | null;
    weightKg: number;
    weightIsEstimate: boolean;
    registrationNumber: string | null;
    typeOther: string | null;
    cradle: "STANDARD" | "PRIVATE" | null;
    landPlotNumber: string | null;
  };
  noShowFeeOre: number | null;
  customerNote: string | null;
  staffNote: string | null;
  bookedByStaff: boolean;
};

export type ScheduleBlock = {
  period: Period;
  startMinutes: number;
  endMinutes: number;
  slotMinutes: number;
  capacity: number;
  locked: boolean;
  closed: boolean;
  /** Staff changed this day from the weekly schedule. */
  adjusted: boolean;
  note: string | null;
  bookings: ScheduleBooking[];
};

export type DaySchedule = {
  date: DateKey;
  today: DateKey;
  timeZone: string;
  cranes: Array<{
    id: string;
    name: string;
    blocks: ScheduleBlock[];
    /** Half-days with no opening hours (staff can open them). */
    offPeriods: Period[];
  }>;
};

export const getDaySchedule: GetDaySchedule<
  { date?: string },
  DaySchedule
> = async (rawArgs, context) => {
  requireStaff(context.user);
  const now = new Date();
  const settings = await loadSettings(prisma);
  const today = todayKey(now, settings.timeZone);
  const feeRule = feeRuleFrom(settings, now);
  const { date: maybeDate } = ensureArgsSchemaOrThrowHttpError(
    z.object({ date: dateKeySchema.optional() }),
    rawArgs ?? {},
  );
  const date = maybeDate ?? today;
  const day = fromDateKey(date);

  const [cranes, templates, closures, blocks] = await Promise.all([
    prisma.crane.findMany({
      // A removed or inactive crane still shows on days it has bookings.
      where: {
        OR: [
          { isActive: true },
          {
            blocks: {
              some: {
                date: day,
                bookings: { some: { status: { in: [...LIVE_STATUSES] } } },
              },
            },
          },
        ],
      },
      orderBy: { sortOrder: "asc" },
    }),
    loadTemplates(prisma),
    loadClosures(prisma, day, day),
    prisma.block.findMany({
      where: { date: day },
      include: {
        bookings: {
          where: {
            status: { in: [...LIVE_STATUSES] },
            slotOffset: { not: null },
            OR: [{ status: { not: "HELD" } }, { holdExpiresAt: { gt: now } }],
          },
          orderBy: { slotOffset: "asc" },
          include: { customer: { include: { membership: true } }, boat: true },
        },
      },
    }),
  ]);

  const customerIds = [
    ...new Set(blocks.flatMap((b) => b.bookings.map((k) => k.customerId))),
  ];
  const noShowRows = customerIds.length
    ? await prisma.booking.groupBy({
        by: ["customerId"],
        where: { customerId: { in: customerIds }, status: "NO_SHOW" },
        _count: { _all: true },
      })
    : [];
  const noShows = new Map(noShowRows.map((r) => [r.customerId, r._count._all]));

  return {
    date,
    today,
    timeZone: settings.timeZone,
    cranes: cranes.map((crane) => ({
      id: crane.id,
      name: crane.name,
      offPeriods: PERIODS.filter(
        (period) =>
          !blocks.some((b) => b.craneId === crane.id && b.period === period) &&
          !scheduledBlock(date, period, crane.id, templates, closures),
      ),
      blocks: PERIODS.flatMap((period): ScheduleBlock[] => {
        const block = blocks.find(
          (b) => b.craneId === crane.id && b.period === period,
        );
        const planned = scheduledBlock(
          date,
          period,
          crane.id,
          templates,
          closures,
        );
        const shape = block ?? planned;
        if (!shape) return [];
        return [
          {
            period,
            startMinutes: shape.startMinutes,
            endMinutes: shape.endMinutes,
            slotMinutes: shape.slotMinutes,
            capacity: capacitySlots(shape),
            locked: !!block?.lockedAt,
            closed: block?.status === "CLOSED",
            adjusted:
              !!block &&
              (block.status === "CLOSED" ||
                !!block.note ||
                block.startMinutes !== planned?.startMinutes ||
                block.endMinutes !== planned?.endMinutes),
            note: block?.note ?? null,
            bookings: (block?.bookings ?? []).map((b) => {
              const m = b.customer.membership;
              return {
                id: b.id,
                slotOffset: b.slotOffset!,
                slotCount: b.slotCount,
                startMinutes:
                  b.assignedStartMinutes ??
                  startMinutesFor(shape, b.slotOffset!),
                timeIsFinal: b.assignedStartMinutes !== null,
                status: b.status as ScheduleBooking["status"],
                paymentStatus: b.paymentStatus,
                priceOre: b.priceOre,
                customer: {
                  id: b.customer.id,
                  customerNumber: b.customer.customerNumber,
                  name: b.customer.fullName ?? b.customer.email ?? "—",
                  phone: b.customer.phone,
                  email: b.customer.email,
                  isMember: isMemberOn(
                    date,
                    m ? toMembership(m, feeRule) : null,
                  ),
                  // A member who'd count, if the yearly fee were paid.
                  unpaidFeeYear:
                    m && m.status === "ACTIVE"
                      ? unpaidFeeYear(date, toMembership(m, feeRule))
                      : null,
                  noShows: noShows.get(b.customer.id) ?? 0,
                },
                boat: {
                  name: b.boat.name,
                  model: b.boat.model,
                  type: b.boat.type,
                  lengthCm: b.boat.lengthCm,
                  widthCm: b.boat.widthCm,
                  weightKg: b.boat.weightKg,
                  weightIsEstimate: b.boat.weightIsEstimate,
                  registrationNumber: b.boat.registrationNumber,
                  typeOther: b.boat.typeOther,
                  cradle: b.boat.cradle,
                  landPlotNumber: b.boat.landPlotNumber,
                },
                noShowFeeOre: b.noShowFeeOre,
                customerNote: b.customerNote,
                staffNote: b.staffNote,
                bookedByStaff: b.createdById !== null,
              };
            }),
          },
        ];
      }),
    })),
  };
};

// ---------------------------------------------------------------------------
// Outcomes and notes
// ---------------------------------------------------------------------------

const outcomeArgs = z.object({
  bookingId: z.string(),
  outcome: z.enum(["COMPLETED", "NO_SHOW", "CONFIRMED"]), // CONFIRMED = undo
});

export const setBookingOutcome: SetBookingOutcome<
  z.infer<typeof outcomeArgs>,
  void
> = async (rawArgs, context) => {
  const staff = requireStaff(context.user);
  const { bookingId, outcome } = ensureArgsSchemaOrThrowHttpError(
    outcomeArgs,
    rawArgs,
  );
  const booking = await prisma.booking.findUnique({ where: { id: bookingId } });
  if (!booking) throw new HttpError(404, "Booking not found");
  if (!["CONFIRMED", "COMPLETED", "NO_SHOW"].includes(booking.status)) {
    throw new HttpError(409, "Only confirmed bookings can be marked");
  }
  const settings = await loadSettings(prisma);
  await prisma.$transaction([
    prisma.booking.update({
      where: { id: bookingId },
      data: {
        status: outcome,
        completedAt: outcome === "COMPLETED" ? new Date() : null,
        // Tariff: fee for not showing up without cancelling. Recorded here,
        // collected by the office.
        noShowFeeOre: outcome === "NO_SHOW" ? settings.noShowFeeOre : null,
      },
    }),
    prisma.auditLog.create({
      data: {
        actorId: staff.id,
        action: `booking.outcome.${outcome.toLowerCase()}`,
        entityType: "Booking",
        entityId: bookingId,
      },
    }),
  ]);
};

const noteArgs = z.object({
  bookingId: z.string(),
  note: z.string().trim().max(1000),
});

export const updateStaffNote: UpdateStaffNote<
  z.infer<typeof noteArgs>,
  void
> = async (rawArgs, context) => {
  const staff = requireStaff(context.user);
  const { bookingId, note } = ensureArgsSchemaOrThrowHttpError(
    noteArgs,
    rawArgs,
  );
  await prisma.$transaction([
    prisma.booking.update({
      where: { id: bookingId },
      data: { staffNote: note || null },
    }),
    prisma.auditLog.create({
      data: {
        actorId: staff.id,
        action: "booking.note",
        entityType: "Booking",
        entityId: bookingId,
        data: { note: note || null },
      },
    }),
  ]);
};

// ---------------------------------------------------------------------------
// Customers (phone bookings)
// ---------------------------------------------------------------------------

export type CustomerResult = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  customerNumber: number;
  memberNumber: string | null;
  hasLogin: boolean;
  boats: Array<{
    id: string;
    name: string;
    weightKg: number;
    lengthCm: number;
  }>;
};

export const searchCustomers: SearchCustomers<
  { q: string },
  CustomerResult[]
> = async (rawArgs, context) => {
  requireAdmin(context.user);
  const { q } = ensureArgsSchemaOrThrowHttpError(
    z.object({ q: z.string().trim().max(100) }),
    rawArgs,
  );
  if (q.length < 2) return [];
  const digits = q.replace(/\D/g, "");
  const users = await prisma.user.findMany({
    where: {
      role: "CUSTOMER",
      deletedAt: null,
      OR: [
        { fullName: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
        ...(digits.length >= 4
          ? [{ phone: { contains: digits.slice(-8) } }]
          : []),
        { membership: { memberNumber: q } },
        ...(/^\d{1,9}$/.test(q) ? [{ customerNumber: Number(q) }] : []),
        {
          boats: {
            some: {
              name: { contains: q, mode: "insensitive" },
              archivedAt: null,
            },
          },
        },
      ],
    },
    take: 20,
    orderBy: { fullName: "asc" },
    include: {
      membership: { select: { memberNumber: true } },
      auth: { select: { id: true } },
      boats: {
        where: { archivedAt: null },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      },
    },
  });
  return users.map((u) => ({
    id: u.id,
    customerNumber: u.customerNumber,
    name: u.fullName ?? u.email ?? "—",
    phone: u.phone,
    email: u.email,
    memberNumber: u.membership?.memberNumber ?? null,
    hasLogin: !!u.auth,
    boats: u.boats.map((b) => ({
      id: b.id,
      name: b.name,
      weightKg: b.weightKg,
      lengthCm: b.lengthCm,
    })),
  }));
};

const newCustomerArgs = z.object({
  fullName: z.string().trim().min(2, "validation.fullNameRequired").max(120),
  phone: phoneSchema,
  // Optional. Given: the customer also gets a login and an email to choose
  // their password, so they can book online later.
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.union([z.literal(""), z.email("validation.emailInvalid")]))
    .optional(),
  memberNumber: z.string().trim().max(20).optional(),
  boat: boatInputSchema,
});

/**
 * A customer who phones in and has no account. Created without a login and
 * without an email (so they can still sign up themselves later; staff can
 * then merge). If a member number is given and matches an unlinked member,
 * the membership is linked right away.
 */
export const createCustomerByStaff: CreateCustomerByStaff<
  z.infer<typeof newCustomerArgs>,
  CustomerResult
> = async (rawArgs, context) => {
  const staff = requireAdmin(context.user);
  const args = ensureArgsSchemaOrThrowHttpError(newCustomerArgs, rawArgs);

  const email = args.email || null;
  const result = await prisma.$transaction(async (tx) => {
    if (email) await ensureEmailFree(tx, email);
    const user = await tx.user.create({
      data: {
        role: "CUSTOMER",
        fullName: args.fullName,
        phone: args.phone,
        email,
        onboardedAt: new Date(),
      },
    });
    if (email) await createEmailLogin(tx, user.id, email);
    const boat = await tx.boat.create({
      data: { ...boatData(args.boat), ownerId: user.id },
    });
    let memberNumber: string | null = null;
    if (args.memberNumber) {
      const m = await tx.membership.findUnique({
        where: { memberNumber: args.memberNumber },
      });
      if (!m)
        throw new HttpError(409, "MEMBER_NOT_FOUND", {
          code: "MEMBER_NOT_FOUND",
        });
      if (m.userId)
        throw new HttpError(409, "MEMBER_ALREADY_LINKED", {
          code: "MEMBER_ALREADY_LINKED",
        });
      await tx.membership.update({
        where: { id: m.id },
        data: { userId: user.id, linkedAt: new Date() },
      });
      memberNumber = m.memberNumber;
    }
    await tx.auditLog.create({
      data: {
        actorId: staff.id,
        action: "customer.create",
        entityType: "User",
        entityId: user.id,
        data: { loginCreated: !!email },
      },
    });
    return {
      id: user.id,
      customerNumber: user.customerNumber,
      name: args.fullName,
      phone: args.phone,
      email,
      memberNumber,
      hasLogin: !!email,
      boats: [
        {
          id: boat.id,
          name: boat.name,
          weightKg: boat.weightKg,
          lengthCm: boat.lengthCm,
        },
      ],
    };
  });
  if (email) sendLoginInviteSoon(result.id);
  return result;
};

const staffBookingArgs = z.object({
  customerId: z.string(),
  boatId: z.string(),
  date: dateKeySchema,
  period: z.enum(["MORNING", "AFTERNOON"]),
  staffNote: z.string().trim().max(1000).optional(),
});

/** Book on a customer's behalf: confirmed at once; any price is settled at the office. */
/** What the office tells the customer on the phone right after booking. */
export type StaffBookingDone = {
  bookingId: string;
  date: DateKey;
  period: Period;
  /** Assigned time, or the expected time while the queue can still move. */
  startMinutes: number | null;
  timeIsFinal: boolean;
  craneName: string;
  boatName: string;
  customerName: string;
  customerPhone: string | null;
  /** Confirmation email sent to this address (null: no email on file). */
  emailedTo: string | null;
  priceOre: number;
};

export const staffCreateBooking: StaffCreateBooking<
  z.infer<typeof staffBookingArgs>,
  StaffBookingDone
> = async (rawArgs, context) => {
  const staff = requireAdmin(context.user);
  const args = ensureArgsSchemaOrThrowHttpError(staffBookingArgs, rawArgs);
  const boat = await prisma.boat.findFirst({
    where: { id: args.boatId, ownerId: args.customerId, archivedAt: null },
  });
  if (!boat) throw new HttpError(404, "Boat not found");
  const res = await placeBooking({
    customerId: args.customerId,
    boat,
    date: args.date,
    period: args.period,
    createdById: staff.id,
    byStaff: { staffNote: args.staffNote },
  });
  const b = await prisma.booking.findUniqueOrThrow({
    where: { id: res.bookingId },
    include: {
      block: { include: { crane: true } },
      boat: true,
      customer: true,
    },
  });
  return {
    bookingId: b.id,
    date: toDateKey(b.block.date),
    period: b.block.period as Period,
    startMinutes:
      b.assignedStartMinutes ??
      (b.slotOffset !== null ? startMinutesFor(b.block, b.slotOffset) : null),
    timeIsFinal: b.assignedStartMinutes !== null,
    craneName: b.block.crane.name,
    boatName: b.boat.name,
    customerName: b.customer.fullName ?? b.customer.email ?? "—",
    customerPhone: b.customer.phone,
    emailedTo: res.needsPayment ? null : b.customer.email,
    priceOre: res.priceOre,
  };
};

// ---------------------------------------------------------------------------
// Membership claims
// ---------------------------------------------------------------------------

export type ClaimRow = {
  id: string;
  createdAt: Date;
  memberNumber: string;
  message: string | null;
  user: {
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
  };
  /** The member-list record with that number, if any. */
  record: {
    fullName: string;
    email: string | null;
    phone: string | null;
    status: string;
    linkedToOther: boolean;
  } | null;
};

export const getMembershipClaims: GetMembershipClaims<
  void,
  ClaimRow[]
> = async (_args, context) => {
  requireAdmin(context.user);
  const claims = await prisma.membershipClaim.findMany({
    where: { status: "PENDING" },
    orderBy: { createdAt: "asc" },
    include: { user: true },
  });
  const records = await prisma.membership.findMany({
    where: { memberNumber: { in: claims.map((c) => c.memberNumber) } },
  });
  return claims.map((c) => {
    const r = records.find((m) => m.memberNumber === c.memberNumber);
    return {
      id: c.id,
      createdAt: c.createdAt,
      memberNumber: c.memberNumber,
      message: c.message,
      user: {
        id: c.user.id,
        name: c.user.fullName ?? "—",
        email: c.user.email,
        phone: c.user.phone,
      },
      record: r
        ? {
            fullName: r.fullName,
            email: r.email,
            phone: r.phone,
            status: r.status,
            linkedToOther: !!r.userId && r.userId !== c.userId,
          }
        : null,
    };
  });
};

const reviewArgs = z.object({
  claimId: z.string(),
  approve: z.boolean(),
  note: z.string().trim().max(500).optional(),
});

export const reviewMembershipClaim: ReviewMembershipClaim<
  z.infer<typeof reviewArgs>,
  void
> = async (rawArgs, context) => {
  const staff = requireAdmin(context.user);
  const { claimId, approve, note } = ensureArgsSchemaOrThrowHttpError(
    reviewArgs,
    rawArgs,
  );
  await prisma.$transaction(async (tx) => {
    const claim = await tx.membershipClaim.findUnique({
      where: { id: claimId },
    });
    if (!claim || claim.status !== "PENDING")
      throw new HttpError(404, "Claim not found");
    let createdRecord = false;
    if (approve) {
      const m = await tx.membership.findUnique({
        where: { memberNumber: claim.memberNumber },
      });
      if (m?.userId && m.userId !== claim.userId) {
        throw new HttpError(409, "MEMBER_ALREADY_LINKED", {
          code: "MEMBER_ALREADY_LINKED",
        });
      }
      // A user can only be linked to one record.
      await tx.membership.updateMany({
        where: {
          userId: claim.userId,
          memberNumber: { not: claim.memberNumber },
        },
        data: { userId: null, linkedAt: null },
      });
      if (m) {
        await tx.membership.update({
          where: { id: m.id },
          data: { userId: claim.userId, linkedAt: new Date() },
        });
      } else {
        // Not on the imported member list (yet): the admin vouches for it,
        // so create a manual record from the user's details.
        const u = await tx.user.findUniqueOrThrow({
          where: { id: claim.userId },
        });
        await tx.membership.create({
          data: {
            memberNumber: claim.memberNumber,
            fullName: u.fullName ?? u.email ?? "—",
            email: u.email,
            phone: u.phone,
            status: "ACTIVE",
            source: "MANUAL",
            paidYear: new Date().getFullYear(),
            userId: claim.userId,
            linkedAt: new Date(),
          },
        });
        createdRecord = true;
      }
    }
    await tx.membershipClaim.update({
      where: { id: claimId },
      data: {
        status: approve ? "APPROVED" : "REJECTED",
        reviewedById: staff.id,
        reviewedAt: new Date(),
        reviewNote: note || null,
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: staff.id,
        action: approve ? "membership.approve" : "membership.reject",
        entityType: "MembershipClaim",
        entityId: claimId,
        data: {
          memberNumber: claim.memberNumber,
          userId: claim.userId,
          createdRecord,
        },
      },
    });
  });
};
