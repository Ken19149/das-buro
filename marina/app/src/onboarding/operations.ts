import { HttpError } from "wasp/server";
import type {
  CompleteOnboarding,
  CreateBoat,
  GetMyProfile,
  LinkMembershipByEmail,
  SubmitMembershipClaim,
  UpdateProfile,
} from "wasp/server/operations";
import { requireUser } from "../server/auth";
import { ensureArgsSchemaOrThrowHttpError } from "../server/validation";
import { pickCrane, type CraneSize } from "../shared/cranes";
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
  type: "SAILBOAT" | "MOTORBOAT" | "OTHER";
  lengthCm: number;
  weightKg: number;
  weightIsEstimate: boolean;
  registrationNumber: string | null;
  crane: { name: string; size: CraneSize } | null;
};

export type MyProfile = {
  fullName: string | null;
  email: string | null;
  phone: string | null;
  onboardedAt: Date | null;
  boats: MyBoat[];
  membership: { memberNumber: string; status: "ACTIVE" | "INACTIVE" } | null;
  pendingClaim: { memberNumber: string } | null;
  officePhone: string | null;
};

export const getMyProfile: GetMyProfile<void, MyProfile> = async (
  _args,
  context,
) => {
  const user = requireUser(context.user);

  const [me, cranes, settings] = await Promise.all([
    context.entities.User.findUniqueOrThrow({
      where: { id: user.id },
      include: {
        boats: { where: { archivedAt: null }, orderBy: { createdAt: "asc" } },
        membership: { select: { memberNumber: true, status: true } },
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

  return {
    fullName: me.fullName,
    email: me.email,
    phone: me.phone,
    onboardedAt: me.onboardedAt,
    boats: me.boats.map((b) => {
      const crane = pickCrane(b, cranes);
      return {
        id: b.id,
        name: b.name,
        type: b.type,
        lengthCm: b.lengthCm,
        weightKg: b.weightKg,
        weightIsEstimate: b.weightIsEstimate,
        registrationNumber: b.registrationNumber,
        crane: crane ? { name: crane.name, size: crane.size } : null,
      };
    }),
    membership: me.membership,
    pendingClaim: me.membershipClaims[0] ?? null,
    officePhone: settings?.contactPhone ?? null,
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
  await context.entities.User.update({
    where: { id: user.id },
    data: { fullName, phone },
  });
};

export const createBoat: CreateBoat<BoatInput, { id: string }> = async (
  rawArgs,
  context,
) => {
  const user = requireUser(context.user);
  const data = ensureArgsSchemaOrThrowHttpError(boatInputSchema, rawArgs);
  const boat = await context.entities.Boat.create({
    data: {
      ...data,
      registrationNumber: data.registrationNumber || null,
      ownerId: user.id,
    },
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
