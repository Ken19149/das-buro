import { action, query, type Spec } from "@wasp.sh/spec";

import {
  createCustomerByStaff,
  getDaySchedule,
  getMembershipClaims,
  reviewMembershipClaim,
  searchCustomers,
  setBookingOutcome,
  staffCreateBooking,
  updateStaffNote,
} from "./operations" with { type: "ref" };
import {
  getCranes,
  removeCrane,
  saveCrane,
  saveWeightOptions,
  setMembershipPaidYear,
  setUserMembership,
} from "./admin" with { type: "ref" };
import {
  deleteMyAccount,
  getAuditLog,
  removeUser,
} from "./accounts" with { type: "ref" };
import {
  adminSendLoginInvite,
  adminUpdateUser,
  getUserDetail,
} from "./users" with { type: "ref" };
import {
  getPriceInfo,
  getPricing,
  savePricing,
} from "./pricing" with { type: "ref" };
import {
  adjustDay,
  getWeekSchedule,
  saveWeekSchedule,
} from "./schedule" with { type: "ref" };

// Harbour office operations (pages are declared in src/admin/admin.wasp.ts).
const BOOKING = ["Booking", "Block", "Boat", "Crane", "User"] as const;

export const officeSpec: Spec = [
  query(getDaySchedule, { entities: [...BOOKING] }),
  action(setBookingOutcome, { entities: [...BOOKING] }),
  action(updateStaffNote, { entities: [...BOOKING] }),
  query(searchCustomers, { entities: ["User", "Boat", "Membership"] }),
  action(createCustomerByStaff, { entities: ["User", "Boat", "Membership"] }),
  action(staffCreateBooking, { entities: [...BOOKING] }),
  query(getMembershipClaims, {
    entities: ["MembershipClaim", "Membership", "User"],
  }),
  action(reviewMembershipClaim, {
    entities: ["MembershipClaim", "Membership", "User"],
  }),
  query(getCranes, {
    entities: ["Crane", "ScheduleTemplate", "Booking", "Block"],
  }),
  action(removeCrane, {
    entities: ["Crane", "ScheduleTemplate", "Block", "AuditLog"],
  }),
  action(saveCrane, { entities: ["Crane", "ScheduleTemplate"] }),
  action(saveWeightOptions, { entities: ["Settings"] }),
  action(setMembershipPaidYear, {
    entities: ["User", "Membership", "FeeClaim", "AuditLog"],
  }),
  action(setUserMembership, {
    entities: ["User", "Membership", "MembershipClaim", "FeeClaim"],
  }),
  action(adjustDay, { entities: [...BOOKING] }),
  query(getWeekSchedule, { entities: ["Crane", "ScheduleTemplate"] }),
  action(saveWeekSchedule, { entities: ["Crane", "ScheduleTemplate"] }),
  query(getPricing, { entities: ["Settings", "Season", "Crane"] }),
  action(savePricing, { entities: ["Settings", "Season", "Crane"] }),
  // Public: the prices page works without logging in.
  query(getPriceInfo, { entities: ["Settings", "Season", "Crane"] }),
  action(removeUser, {
    entities: ["User", "Boat", "Membership", "MembershipClaim", "Booking"],
  }),
  action(deleteMyAccount, {
    entities: ["User", "Boat", "Membership", "MembershipClaim", "Booking"],
  }),
  query(getUserDetail, {
    entities: [...BOOKING, "Membership", "Settings"],
  }),
  action(adminUpdateUser, { entities: ["User", "AuditLog"] }),
  action(adminSendLoginInvite, { entities: ["User", "AuditLog"] }),
  query(getAuditLog, { entities: ["AuditLog", "User", "Booking"] }),
];
