// Role helpers shared by client and server. Server operations must always
// check roles themselves — hiding a button in the UI is not access control.

type WithRole = { role?: "CUSTOMER" | "OPERATOR" | "ADMIN" } | null | undefined;

/** Operators and admins (harbour staff). */
export function isStaff(user: WithRole): boolean {
  return user?.role === "OPERATOR" || user?.role === "ADMIN";
}

export function isAdmin(user: WithRole): boolean {
  return user?.role === "ADMIN";
}
