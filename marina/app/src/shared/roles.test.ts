import { describe, expect, it } from "vitest";
import { can, canResetApp, canSetRole, isAdmin, isStaff } from "./roles";

const customer = { role: "CUSTOMER" as const };
const operator = { role: "OPERATOR" as const };
const admin = { role: "ADMIN" as const };
const owner = { role: "OWNER" as const };

describe("roles", () => {
  it("each role has the permissions of the roles below it", () => {
    expect(can(operator, "own.book")).toBe(true);
    expect(can(operator, "office.book")).toBe(false);
    expect(can(admin, "office.settings")).toBe(true);
    expect(can(admin, "system.backup")).toBe(false);
    expect(can(admin, "system.keys")).toBe(false);
    expect(can(owner, "system.backup")).toBe(true);
    expect(can(null, "own.book")).toBe(false);
    expect(isAdmin(owner) && isStaff(owner)).toBe(true);
    expect(isStaff(customer)).toBe(false);
  });

  it("office staff can only make crane operators", () => {
    expect(canSetRole(admin, customer, "OPERATOR")).toBe(true);
    expect(canSetRole(admin, operator, "CUSTOMER")).toBe(true);
    expect(canSetRole(admin, customer, "ADMIN")).toBe(false);
    expect(canSetRole(admin, admin, "CUSTOMER")).toBe(false);
    expect(canSetRole(admin, owner, "ADMIN")).toBe(false);
    expect(canSetRole(owner, customer, "OWNER")).toBe(true);
    expect(canSetRole(operator, customer, "OPERATOR")).toBe(false);
  });

  it("only system administrators reset the app of office staff", () => {
    expect(canResetApp(admin, operator)).toBe(true);
    expect(canResetApp(admin, admin)).toBe(false);
    expect(canResetApp(owner, admin)).toBe(true);
    expect(canResetApp(operator, operator)).toBe(false);
  });
});
