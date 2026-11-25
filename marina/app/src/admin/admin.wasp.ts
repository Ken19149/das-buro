import { page, route, type Spec } from "@wasp.sh/spec";

import { UsersDashboardPage } from "./dashboards/users/UsersDashboardPage" with { type: "ref" };
import { CranesPage } from "../office/CranesPage" with { type: "ref" };
import { DayPage } from "../office/DayPage" with { type: "ref" };
import { MembersPage } from "../office/MembersPage" with { type: "ref" };
import { StaffBookPage } from "../office/StaffBookPage" with { type: "ref" };
import { PricingPage } from "../office/PricingPage" with { type: "ref" };
import { WeekSchedulePage } from "../office/WeekSchedulePage" with { type: "ref" };
import { LogPage } from "../office/LogPage" with { type: "ref" };
import { UserPage } from "../office/UserPage" with { type: "ref" };

// Harbour office (staff) area. Pages check the role client-side via
// DefaultLayout; every operation they call checks it server-side too.
export const adminSpec: Spec = [
  route("AdminRoute", "/admin", page(DayPage, { authRequired: true })),
  route(
    "AdminBookRoute",
    "/admin/book",
    page(StaffBookPage, { authRequired: true }),
  ),
  route(
    "AdminMembersRoute",
    "/admin/members",
    page(MembersPage, { authRequired: true }),
  ),
  route(
    "AdminUsersRoute",
    "/admin/users",
    page(UsersDashboardPage, { authRequired: true }),
  ),
  route(
    "AdminUserRoute",
    "/admin/users/:userId",
    page(UserPage, { authRequired: true }),
  ),
  route(
    "AdminCranesRoute",
    "/admin/cranes",
    page(CranesPage, { authRequired: true }),
  ),
  route(
    "AdminScheduleRoute",
    "/admin/schedule",
    page(WeekSchedulePage, { authRequired: true }),
  ),
  route(
    "AdminPricingRoute",
    "/admin/prices",
    page(PricingPage, { authRequired: true }),
  ),
  route("AdminLogRoute", "/admin/log", page(LogPage, { authRequired: true })),
];
