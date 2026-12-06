import { HttpError } from "wasp/server";
import { can, isAdmin, isStaff, type Permission } from "../shared/roles";

type ContextUser = Parameters<typeof isStaff>[0];

export function requireUser<U extends NonNullable<ContextUser>>(
  user: U | null | undefined,
): U {
  if (!user) throw new HttpError(401, "Not logged in");
  return user;
}

export function requireStaff<U extends NonNullable<ContextUser>>(
  user: U | null | undefined,
): U {
  const u = requireUser(user);
  if (!isStaff(u)) throw new HttpError(403, "Staff only");
  return u;
}

export function requireAdmin<U extends NonNullable<ContextUser>>(
  user: U | null | undefined,
): U {
  const u = requireUser(user);
  if (!isAdmin(u)) throw new HttpError(403, "Admins only");
  return u;
}

/** The user has the permission (see PERMISSIONS in src/shared/roles.ts). */
export function requirePermission<U extends NonNullable<ContextUser>>(
  user: U | null | undefined,
  permission: Permission,
): U {
  const u = requireUser(user);
  if (!can(u, permission)) throw new HttpError(403, "Not allowed");
  return u;
}
