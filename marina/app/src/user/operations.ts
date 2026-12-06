import { type Prisma } from "@prisma/client";
import { type User } from "wasp/entities";
import { HttpError, prisma } from "wasp/server";
import {
  type GetPaginatedUsers,
  type UpdateUserRole,
} from "wasp/server/operations";
import * as z from "zod";
import { requireAdmin } from "../server/auth";
import { canSetRole, ROLES } from "../shared/roles";
import { notifyOwners, requireConfirmed, roleName } from "../system/guard";
import { ensureArgsSchemaOrThrowHttpError } from "../server/validation";

const roleSchema = z.enum(ROLES);

const updateUserRoleInputSchema = z.object({
  id: z.string().nonempty(),
  role: roleSchema,
});

export const updateUserRole: UpdateUserRole<
  z.infer<typeof updateUserRoleInputSchema>,
  User
> = async (rawArgs, context) => {
  const admin = requireAdmin(context.user);
  const { id, role } = ensureArgsSchemaOrThrowHttpError(
    updateUserRoleInputSchema,
    rawArgs,
  );
  if (id === admin.id) {
    throw new HttpError(400, "You cannot change your own role");
  }
  const target = await prisma.user.findUnique({ where: { id } });
  if (!target || target.deletedAt) throw new HttpError(404, "User not found");
  if (target.role === role) return target;
  if (!canSetRole(admin, target, role))
    throw new HttpError(403, "NOT_ALLOWED", { code: "NOT_ALLOWED" });
  const staffChange =
    role === "ADMIN" ||
    role === "OWNER" ||
    target.role === "ADMIN" ||
    target.role === "OWNER";
  if (staffChange) await requireConfirmed(admin.id);

  const updated = await prisma.$transaction(async (tx) => {
    // There must always be a system administrator left.
    if (target.role === "OWNER") {
      const owners = await tx.user.count({
        where: { role: "OWNER", deletedAt: null },
      });
      if (owners <= 1)
        throw new HttpError(409, "LAST_OWNER", { code: "LAST_OWNER" });
    }
    const u = await tx.user.update({ where: { id }, data: { role } });
    await tx.auditLog.create({
      data: {
        actorId: admin.id,
        action: "user.role.update",
        entityType: "User",
        entityId: id,
        data: { role, from: target.role },
      },
    });
    return u;
  });
  if (staffChange)
    await notifyOwners(admin, "whatRole", {
      user: target.fullName || target.email || `#${target.customerNumber}`,
      role: roleName(role),
    });
  return updated;
};

type UserRow = Pick<
  User,
  | "id"
  | "customerNumber"
  | "email"
  | "fullName"
  | "phone"
  | "role"
  | "createdAt"
  | "deletedAt"
> & {
  membership: {
    memberNumber: string;
    status: string;
    paidYear: number | null;
  } | null;
  _count: { boats: number; bookings: number };
};

type GetPaginatedUsersOutput = {
  users: UserRow[];
  totalPages: number;
};

const getPaginatorArgsSchema = z.object({
  skipPages: z.number().int().min(0),
  filter: z.object({
    search: z.string().nonempty().optional(), // name, email, phone or customer number
    role: roleSchema.optional(),
    showRemoved: z.boolean().optional(),
  }),
});

export const getPaginatedUsers: GetPaginatedUsers<
  z.infer<typeof getPaginatorArgsSchema>,
  GetPaginatedUsersOutput
> = async (rawArgs, context) => {
  requireAdmin(context.user);
  const {
    skipPages,
    filter: { search, role, showRemoved },
  } = ensureArgsSchemaOrThrowHttpError(getPaginatorArgsSchema, rawArgs);

  const pageSize = 20;
  const where: Prisma.UserWhereInput = {
    role,
    deletedAt: showRemoved ? { not: null } : null,
    ...(search && {
      OR: [
        { email: { contains: search, mode: "insensitive" } },
        { fullName: { contains: search, mode: "insensitive" } },
        { phone: { contains: search } },
        ...(/^\d{1,9}$/.test(search.trim())
          ? [{ customerNumber: Number(search.trim()) }]
          : []),
      ],
    }),
  };

  const [users, totalUsers] = await prisma.$transaction([
    context.entities.User.findMany({
      where,
      skip: skipPages * pageSize,
      take: pageSize,
      orderBy: [{ fullName: "asc" }, { email: "asc" }],
      select: {
        id: true,
        customerNumber: true,
        email: true,
        fullName: true,
        phone: true,
        role: true,
        createdAt: true,
        deletedAt: true,
        membership: {
          select: {
            memberNumber: true,
            status: true,
            paidYear: true,
          },
        },
        _count: {
          select: { boats: true, bookings: { where: { status: "NO_SHOW" } } },
        },
      },
    }),
    context.entities.User.count({ where }),
  ]);

  return { users, totalPages: Math.max(1, Math.ceil(totalUsers / pageSize)) };
};
