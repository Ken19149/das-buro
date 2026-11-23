import { page, route, type Spec } from "@wasp.sh/spec";

import { TodayPage } from "./dashboards/today/TodayPage" with { type: "ref" };
import { UsersDashboardPage } from "./dashboards/users/UsersDashboardPage" with { type: "ref" };

// Harbour office (staff) area. Pages check the role client-side via
// DefaultLayout; every operation they call must check it server-side too.
export const adminSpec: Spec = [
  route("AdminRoute", "/admin", page(TodayPage, { authRequired: true })),
  route(
    "AdminUsersRoute",
    "/admin/users",
    page(UsersDashboardPage, { authRequired: true }),
  ),
];
