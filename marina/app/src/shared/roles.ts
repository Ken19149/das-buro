// Roles and what each may do, shared by client and server. The table below is
// both the rule and its documentation: the "Roller og rettigheder" page shows
// it as is, and server operations check it with requirePermission (hiding a
// button in the UI is not access control).

export const ROLES = ["CUSTOMER", "OPERATOR", "ADMIN", "OWNER"] as const;
export type Role = (typeof ROLES)[number];

type WithRole = { role?: Role } | null | undefined;

/** Each role can do everything the roles before it can. */
const rank = (role: Role | undefined) => (role ? ROLES.indexOf(role) : -1);

/** Every permission, with the lowest role that has it. */
export const PERMISSIONS = {
  "own.book": "CUSTOMER", // book and pay for own boats
  "day.view": "OPERATOR", // day view: done / no-show, notes
  "office.book": "ADMIN", // book for customers, cancel any booking
  "office.customers": "ADMIN", // customers, boats, memberships, fee claims
  "office.settings": "ADMIN", // prices, rules, cranes, week schedule, texts
  "office.log": "ADMIN", // activity and login history
  "users.operator": "ADMIN", // make someone crane operator (and back)
  "users.resetOperatorApp": "ADMIN", // reset a crane operator's authenticator app
  "users.staffRoles": "OWNER", // make or remove office staff and system administrators
  "users.resetStaffApp": "OWNER", // reset the app of office staff / system administrators
  "system.keys": "OWNER", // Stripe, Resend, sender address
  "system.backup": "OWNER", // make, download, upload and restore backups
} as const satisfies Record<string, Role>;
export type Permission = keyof typeof PERMISSIONS;

export function can(user: WithRole, permission: Permission): boolean {
  return rank(user?.role) >= rank(PERMISSIONS[permission]);
}

/** Crane operators, office staff and system administrators. */
export function isStaff(user: WithRole): boolean {
  return rank(user?.role) >= rank("OPERATOR");
}

/** Office staff and system administrators. */
export function isAdmin(user: WithRole): boolean {
  return rank(user?.role) >= rank("ADMIN");
}

export function isOwner(user: WithRole): boolean {
  return user?.role === "OWNER";
}

/** Whether `actor` may give `target` the role `to` (from its current one). */
export function canSetRole(
  actor: WithRole,
  target: { role: Role },
  to: Role,
): boolean {
  const staffChange =
    rank(target.role) >= rank("ADMIN") || rank(to) >= rank("ADMIN");
  return can(actor, staffChange ? "users.staffRoles" : "users.operator");
}

/** Whether `actor` may reset the authenticator app of `target`. */
export function canResetApp(actor: WithRole, target: { role: Role }): boolean {
  return can(
    actor,
    rank(target.role) >= rank("ADMIN")
      ? "users.resetStaffApp"
      : "users.resetOperatorApp",
  );
}
