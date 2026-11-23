import { HttpError } from "wasp/server";
import { isAdmin, isStaff } from "../shared/roles";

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
