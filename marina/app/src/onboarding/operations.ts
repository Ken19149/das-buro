import type { Crane, User } from "wasp/entities";
type Role = User["role"];
import { HttpError, prisma } from "wasp/server";
import * as z from "zod";
import type {
  ArchiveBoat,
  CompleteOnboarding,
  UpdateBoat,
  CreateBoat,
  GetMyProfile,
  LinkMembershipByEmail,
  SubmitMembershipClaim,
  UpdateProfile,
} from "wasp/server/operations";
import { loadSettings } from "../booking/queue";
import { fromDateKey, todayKey } from "../booking/time";
import { loadFeeState, type FeeState } from "../membership/fee";
import { audit } from "../server/audit";
import { requireUser } from "../server/auth";
import { isAdmin } from "../shared/roles";
import { ensureArgsSchemaOrThrowHttpError } from "../server/validation";
import { needsWidth, pickCrane } from "../shared/cranes";
import {
  boatInputSchema,
  claimSchema,
  profileSchema,
  type BoatInput,
  type ClaimInput,
  type ProfileInput,
} from "./schemas";

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export type MyBoat = {
  id: string;
  name: string;
  model: string | null;
  type: "SAILBOAT" | "MOTORBOAT" | "OTHER";
  lengthCm: number;
  widthCm: number | null;
  weightKg: number;
  weightIsEstimate: boolean;
  registrationNumber: string | null;
  typeOther: string | null;
  cradle: "STANDARD" | "PRIVATE" | null;
  landPlotNumber: string | null;
  crane: { name: string } | null;
  /** Older registration without width: ask for it before booking. */
  needsWidth: boolean;
};

export type MyProfile = {
  fullName: string | null;
  email: string | null;
  phone: string | null;
  onboardedAt: Date | null;
  boats: MyBoat[];
  membership: {
    memberNumber: string;
    status: "ACTIVE" | "INACTIVE";
  } | null;
  /** This year's membership fee; null = not an active member, or no check. */
  fee: FeeState | null;
  pendingClaim: { memberNumber: string } | null;
  officePhone: string | null;
  /** Can the customer delete the account themselves right now? */
  selfDelete: "ALLOWED" | "HAS_BOOKINGS" | "STAFF";
};

/** A boat as shown on the account page (and the admin user page). */
export function toMyBoat(
  b: Omit<MyBoat, "crane" | "needsWidth">,
  cranes: Crane[],
): MyBoat {
  const crane = pickCrane(b, cranes);
  return {
    id: b.id,
    name: b.name,
    model: b.model,
    type: b.type,
    lengthCm: b.lengthCm,
    widthCm: b.widthCm,
    weightKg: b.weightKg,
    weightIsEstimate: b.weightIsEstimate,
    registrationNumber: b.registrationNumber,
    typeOther: b.typeOther,
    cradle: b.cradle,
    landPlotNumber: b.landPlotNumber,
    crane: crane ? { name: crane.name } : null,
    needsWidth: needsWidth(b, cranes),
  };
}

export const getMyProfile: GetMyProfile<void, MyProfile> = async (
  _args,
  context,
) => {
  const user = requireUser(context.user);

  const [me, cranes, settings] = await Promise.all([
    context.entities.User.findUniqueOrThrow({
      where: { id: user.id },
      include: {
        boats: {
          where: { archivedAt: null },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        },
        membership: {
          select: { memberNumber: true, status: true, paidYear: true },
        },
        membershipClaims: {
          where: { status: "PENDING" },
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { memberNumber: true },
        },
      },
    }),
    context.entities.Crane.findMany(),
    context.entities.Settings.findUnique({ where: { id: 1 } }),
  ]);

  // Same rule as deleting the account: not while bookings are coming up.
  // Staff accounts are removed by an admin, not by themselves.
  let selfDelete: MyProfile["selfDelete"] = "STAFF";
  if (me.role === "CUSTOMER") {
    const today = todayKey(new Date(), (await loadSettings(prisma)).timeZone);
    const upcoming = await prisma.booking.count({
      where: {
        customerId: me.id,
        status: { in: ["HELD", "CONFIRMED"] },
        block: { date: { gte: fromDateKey(today) } },
      },
    });
    selfDelete = upcoming > 0 ? "HAS_BOOKINGS" : "ALLOWED";
  }

  return {
    fullName: me.fullName,
    email: me.email,
    phone: me.phone,
    onboardedAt: me.onboardedAt,
    boats: me.boats.map((b) => toMyBoat(b, cranes)),
    membership: me.membership && {
      memberNumber: me.membership.memberNumber,
      status: me.membership.status,
    },
    fee: settings
      ? await loadFeeState(prisma, me.id, me.membership, settings)
      : null,
    pendingClaim: me.membershipClaims[0] ?? null,
    officePhone: settings?.contactPhone ?? null,
    selfDelete,
  };
};

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

export const updateProfile: UpdateProfile<ProfileInput, void> = async (
  rawArgs,
  context,
) => {
  const user = requireUser(context.user);
  const { fullName, phone } = ensureArgsSchemaOrThrowHttpError(
    profileSchema,
    rawArgs,
  );
  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { fullName, phone } }),
    prisma.auditLog.create({
      data: {
        actorId: user.id,
        action: "profile.update",
        entityType: "User",
        entityId: user.id,
        data: { fullName, phone },
      },
    }),
  ]);
};

/** Admins may pass `forUserId` to manage a customer's boats. */
const forUser = { forUserId: z.string().optional() };

async function boatOwnerId(
  user: { id: string; role: Role },
  forUserId: string | undefined,
): Promise<string> {
  if (!forUserId || forUserId === user.id) return user.id;
  if (!isAdmin(user)) throw new HttpError(403, "Admins only");
  const owner = await prisma.user.findFirst({
    where: { id: forUserId, deletedAt: null },
  });
  if (!owner) throw new HttpError(404, "User not found");
  return owner.id;
}

/** Form input → Boat columns: empty optional text is stored as null, and
 * the extra fields only where they apply. */
export function boatData(data: BoatInput) {
  return {
    ...data,
    registrationNumber: data.registrationNumber || null,
    typeOther: (data.type === "OTHER" && data.typeOther) || null,
    landPlotNumber: (data.cradle === "PRIVATE" && data.landPlotNumber) || null,
  };
}

export const createBoat: CreateBoat<
  BoatInput & { forUserId?: string },
  { id: string }
> = async (rawArgs, context) => {
  const user = requireUser(context.user);
  const { forUserId, ...data } = ensureArgsSchemaOrThrowHttpError(
    boatInputSchema.extend(forUser),
    rawArgs,
  );
  const ownerId = await boatOwnerId(user, forUserId);
  const boat = await context.entities.Boat.create({
    data: { ...boatData(data), ownerId },
  });
  await audit(prisma, {
    actorId: user.id,
    action: "boat.create",
    entityType: "Boat",
    entityId: boat.id,
    data: { ...data },
  });
  return { id: boat.id };
};

/**
 * Links the user to an imported membership record with the same email, if
 * there is exactly one ACTIVE, unclaimed match. Safe because Wasp only lets
 * users log in after verifying their email.
 */
export const linkMembershipByEmail: LinkMembershipByEmail<
  void,
  { memberNumber: string } | null
> = async (_args, context) => {
  const user = requireUser(context.user);

  const existing = await context.entities.Membership.findUnique({
    where: { userId: user.id },
  });
  if (existing) return { memberNumber: existing.memberNumber };
  if (!user.email) return null;

  const matches = await context.entities.Membership.findMany({
    where: {
      email: { equals: user.email, mode: "insensitive" },
      status: "ACTIVE",
      userId: null,
    },
    take: 2,
  });
  // Zero matches: not on the list. Two or more (e.g. a shared family email):
  // ambiguous, so let the user give their member number instead.
  if (matches.length !== 1) return null;

  const membership = await context.entities.Membership.update({
    where: { id: matches[0].id },
    data: { userId: user.id, linkedAt: new Date() },
  });
  await context.entities.AuditLog.create({
    data: {
      actorId: null,
      action: "membership.autolink",
      entityType: "Membership",
      entityId: membership.id,
      data: { userId: user.id, by: "email" },
    },
  });
  return { memberNumber: membership.memberNumber };
};

export const submitMembershipClaim: SubmitMembershipClaim<
  ClaimInput,
  void
> = async (rawArgs, context) => {
  const user = requireUser(context.user);
  const { memberNumber, message } = ensureArgsSchemaOrThrowHttpError(
    claimSchema,
    rawArgs,
  );

  const pending = await context.entities.MembershipClaim.findFirst({
    where: { userId: user.id, status: "PENDING" },
  });
  if (pending) {
    await context.entities.MembershipClaim.update({
      where: { id: pending.id },
      data: { memberNumber, message: message || null },
    });
  } else {
    await context.entities.MembershipClaim.create({
      data: { userId: user.id, memberNumber, message: message || null },
    });
  }
};

export const completeOnboarding: CompleteOnboarding<void, void> = async (
  _args,
  context,
) => {
  const user = requireUser(context.user);
  const me = await context.entities.User.findUniqueOrThrow({
    where: { id: user.id },
    include: { _count: { select: { boats: { where: { archivedAt: null } } } } },
  });
  if (!me.fullName || !me.phone || me._count.boats === 0) {
    throw new HttpError(400, "Profile or boat is missing");
  }
  if (!me.onboardedAt) {
    await context.entities.User.update({
      where: { id: user.id },
      data: { onboardedAt: new Date() },
    });
  }
};

// ---------------------------------------------------------------------------
// Editing boats from "My account"
// ---------------------------------------------------------------------------

async function ownBoat(userId: string, boatId: string) {
  const boat = await prisma.boat.findFirst({
    where: { id: boatId, ownerId: userId, archivedAt: null },
  });
  if (!boat) throw new HttpError(404, "Boat not found");
  return boat;
}

/** Upcoming bookings that still need the boat (not cancelled/expired). */
function upcomingBookings(boatId: string) {
  const today = new Date(
    new Date().toISOString().slice(0, 10) + "T00:00:00.000Z",
  );
  return prisma.booking.findMany({
    where: {
      boatId,
      status: { in: ["HELD", "CONFIRMED"] },
      block: { date: { gte: today } },
    },
    select: { block: { select: { craneId: true } } },
  });
}

export const updateBoat: UpdateBoat<
  BoatInput & { id: string; forUserId?: string },
  void
> = async (rawArgs, context) => {
  const user = requireUser(context.user);
  const { id, forUserId, ...data } = ensureArgsSchemaOrThrowHttpError(
    boatInputSchema.extend({ id: z.string(), ...forUser }),
    rawArgs,
  );
  const current = await ownBoat(await boatOwnerId(user, forUserId), id);
  // A size change could move the boat to another crane: not allowed while it
  // has upcoming bookings on a different crane (those were placed in that
  // crane's queue). Adding a missing width that confirms the crane is fine.
  const cranes = await prisma.crane.findMany();
  const after = pickCrane({ ...current, ...data }, cranes)?.id ?? null;
  const booked = await upcomingBookings(id);
  if (booked.some((b) => b.block.craneId !== after)) {
    throw new HttpError(409, "BOAT_HAS_BOOKINGS", {
      code: "BOAT_HAS_BOOKINGS",
    });
  }
  await prisma.$transaction([
    prisma.boat.update({
      where: { id },
      data: boatData(data),
    }),
    prisma.auditLog.create({
      data: {
        actorId: user.id,
        action: "boat.update",
        entityType: "Boat",
        entityId: id,
        data: { ...data },
      },
    }),
  ]);
};

export const archiveBoat: ArchiveBoat<
  { id: string; forUserId?: string },
  void
> = async (rawArgs, context) => {
  const user = requireUser(context.user);
  const { id, forUserId } = ensureArgsSchemaOrThrowHttpError(
    z.object({ id: z.string(), ...forUser }),
    rawArgs,
  );
  await ownBoat(await boatOwnerId(user, forUserId), id);
  if ((await upcomingBookings(id)).length > 0) {
    throw new HttpError(409, "BOAT_HAS_BOOKINGS", {
      code: "BOAT_HAS_BOOKINGS",
    });
  }
  await prisma.$transaction([
    prisma.boat.update({ where: { id }, data: { archivedAt: new Date() } }),
    prisma.auditLog.create({
      data: {
        actorId: user.id,
        action: "boat.archive",
        entityType: "Boat",
        entityId: id,
      },
    }),
  ]);
};
