// Membership fee payment claims ("I have paid the fee for 2027").
import { HttpError, prisma } from "wasp/server";
import type {
  GetFeeClaims,
  ReviewFeeClaim,
  SubmitFeeClaim,
} from "wasp/server/operations";
import * as z from "zod";
import { loadSettings, lockCustomer } from "../booking/queue";
import { audit } from "../server/audit";
import { requireAdmin, requireUser } from "../server/auth";
import { ensureArgsSchemaOrThrowHttpError } from "../server/validation";
import { loadFeeState } from "./fee";

const submitArgs = z.object({
  message: z.string().trim().max(500).optional(),
});

/** The customer tells the office that this year's fee has been paid. */
export const submitFeeClaim: SubmitFeeClaim<
  z.infer<typeof submitArgs>,
  void
> = async (rawArgs, context) => {
  const user = requireUser(context.user);
  const { message } = ensureArgsSchemaOrThrowHttpError(submitArgs, rawArgs);
  const settings = await loadSettings(prisma);
  await prisma.$transaction(async (tx) => {
    // Two taps at once must not make two claims.
    await lockCustomer(tx, user.id);
    const membership = await tx.membership.findUnique({
      where: { userId: user.id },
    });
    const fee = await loadFeeState(tx, user.id, membership, settings);
    if (!fee || fee.paid)
      throw new HttpError(409, "FEE_NOT_DUE", { code: "FEE_NOT_DUE" });
    const pending = await tx.feeClaim.findFirst({
      where: { userId: user.id, year: fee.year, status: "PENDING" },
    });
    if (pending) {
      // Sent twice: keep the note unless there is a new one.
      if (message)
        await tx.feeClaim.update({
          where: { id: pending.id },
          data: { message },
        });
      return;
    }
    await tx.feeClaim.create({
      data: { userId: user.id, year: fee.year, message: message || null },
    });
    await audit(tx, {
      actorId: user.id,
      action: "membership.fee_claim",
      entityType: "User",
      entityId: user.id,
      data: { year: fee.year, message: message || null },
    });
  });
};

export type FeeClaimRow = {
  id: string;
  createdAt: Date;
  year: number;
  message: string | null;
  user: {
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
  };
  memberNumber: string | null;
  paidYear: number | null;
};

export const getFeeClaims: GetFeeClaims<void, FeeClaimRow[]> = async (
  _args,
  context,
) => {
  requireAdmin(context.user);
  const claims = await prisma.feeClaim.findMany({
    where: { status: "PENDING" },
    orderBy: { createdAt: "asc" },
    include: { user: { include: { membership: true } } },
  });
  return claims.map((c) => ({
    id: c.id,
    createdAt: c.createdAt,
    year: c.year,
    message: c.message,
    user: {
      id: c.user.id,
      name: c.user.fullName ?? c.user.email ?? "—",
      email: c.user.email,
      phone: c.user.phone,
    },
    memberNumber: c.user.membership?.memberNumber ?? null,
    paidYear: c.user.membership?.paidYear ?? null,
  }));
};

const reviewArgs = z.object({ claimId: z.string(), approve: z.boolean() });

/** Approving registers the fee as paid for the claim's year. */
export const reviewFeeClaim: ReviewFeeClaim<
  z.infer<typeof reviewArgs>,
  void
> = async (rawArgs, context) => {
  const admin = requireAdmin(context.user);
  const { claimId, approve } = ensureArgsSchemaOrThrowHttpError(
    reviewArgs,
    rawArgs,
  );
  await prisma.$transaction(async (tx) => {
    // Claim the row, so two admins can't both answer it.
    const claimed = await tx.feeClaim.updateMany({
      where: { id: claimId, status: "PENDING" },
      data: {
        status: approve ? "APPROVED" : "REJECTED",
        reviewedById: admin.id,
        reviewedAt: new Date(),
      },
    });
    if (claimed.count === 0) throw new HttpError(404, "Claim not found");
    const claim = await tx.feeClaim.findUniqueOrThrow({
      where: { id: claimId },
    });
    const m = await tx.membership.findUnique({
      where: { userId: claim.userId },
    });
    if (approve) {
      if (!m)
        throw new HttpError(409, "MEMBER_NOT_FOUND", {
          code: "MEMBER_NOT_FOUND",
        });
      await tx.membership.update({
        where: { id: m.id },
        data: { paidYear: Math.max(m.paidYear ?? 0, claim.year) },
      });
    }
    await audit(tx, {
      actorId: admin.id,
      action: approve ? "membership.fee_approve" : "membership.fee_reject",
      entityType: "User",
      entityId: claim.userId,
      data: { year: claim.year, memberNumber: m?.memberNumber ?? null },
    });
  });
};
