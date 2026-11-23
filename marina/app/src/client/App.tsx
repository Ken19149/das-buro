import { useMemo } from "react";
import { Outlet, useLocation } from "react-router";
import { routes } from "wasp/client/router";
import { Toaster } from "../client/components/ui/toaster";
import "./Main.css";
import { NavBar } from "./components/NavBar/NavBar";
import { customerNavigationItems } from "./components/NavBar/constants";

/**
 * Root component wrapping every page.
 * - /admin/* pages bring their own layout (sidebar + header).
 * - Login/signup pages render without the top nav.
 */
export function App() {
  const location = useLocation();

  const shouldDisplayAppNavBar = useMemo(
    () =>
      location.pathname !== routes.LoginRoute.build() &&
      location.pathname !== routes.SignupRoute.build(),
    [location],
  );

  const isAdminDashboard = location.pathname.startsWith(routes.AdminRoute.to);

  return (
    <>
      <div className="bg-background text-foreground min-h-screen">
        {isAdminDashboard ? (
          <Outlet />
        ) : (
          <>
            {shouldDisplayAppNavBar && (
              <NavBar navigationItems={customerNavigationItems} />
            )}
            <div className="max-w-(--breakpoint-2xl) mx-auto">
              <Outlet />
            </div>
          </>
        )}
      </div>
      <Toaster position="bottom-right" />
    </>
  );
}
