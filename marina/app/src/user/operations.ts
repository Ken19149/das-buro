import { type Prisma } from "@prisma/client";
import { type User } from "wasp/entities";
import { HttpError, prisma } from "wasp/server";
import {
  type GetPaginatedUsers,
  type UpdateUserRole,
} from "wasp/server/operations";
import * as z from "zod";
import { requireAdmin, requireStaff } from "../server/auth";
import { ensureArgsSchemaOrThrowHttpError } from "../server/validation";

const roleSchema = z.enum(["CUSTOMER", "OPERATOR", "ADMIN"]);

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

  const updated = await context.entities.User.update({
    where: { id },
    data: { role },
  });
  await prisma.auditLog.create({
    data: {
      actorId: admin.id,
      action: "user.role.update",
      entityType: "User",
      entityId: id,
      data: { role },
    },
  });
  return updated;
};

type UserRow = Pick<
  User,
  "id" | "email" | "fullName" | "phone" | "role" | "createdAt"
> & {
  membership: { memberNumber: string; status: string } | null;
  _count: { boats: number };
};

type GetPaginatedUsersOutput = {
  users: UserRow[];
  totalPages: number;
};

const getPaginatorArgsSchema = z.object({
  skipPages: z.number().int().min(0),
  filter: z.object({
    search: z.string().nonempty().optional(), // matches email or name
    role: roleSchema.optional(),
  }),
});

export const getPaginatedUsers: GetPaginatedUsers<
  z.infer<typeof getPaginatorArgsSchema>,
  GetPaginatedUsersOutput
> = async (rawArgs, context) => {
  requireStaff(context.user);
  const {
    skipPages,
    filter: { search, role },
  } = ensureArgsSchemaOrThrowHttpError(getPaginatorArgsSchema, rawArgs);

  const pageSize = 20;
  const where: Prisma.UserWhereInput = {
    role,
    ...(search && {
      OR: [
        { email: { contains: search, mode: "insensitive" } },
        { fullName: { contains: search, mode: "insensitive" } },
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
        email: true,
        fullName: true,
        phone: true,
        role: true,
        createdAt: true,
        membership: { select: { memberNumber: true, status: true } },
        _count: { select: { boats: true } },
      },
    }),
    context.entities.User.count({ where }),
  ]);

  return { users, totalPages: Math.max(1, Math.ceil(totalUsers / pageSize)) };
};
