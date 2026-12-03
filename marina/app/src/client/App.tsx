import { useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, Outlet, useLocation } from "react-router";
import { useAuth } from "wasp/client/auth";
import { routes } from "wasp/client/router";
import { Toaster } from "../client/components/ui/toaster";
import { getChangedTexts, useQuery } from "wasp/client/operations";
import { applyStoredTexts, applyTexts } from "./i18n";
import "./Main.css";
import { NavBar } from "./components/NavBar/NavBar";
import { SiteFooter } from "./components/SiteFooter";
import { customerNavigationItems } from "./components/NavBar/constants";

// Pages a customer may visit before finishing onboarding. A function, not a
// module-level constant: `routes` isn't initialised yet when this file is first
// evaluated (the router imports App), so it must only be read at render time.
function isPreOnboardingPath(pathname: string): boolean {
  const allowed: string[] = [
    routes.OnboardingRoute.to,
    routes.PricesRoute.to,
    routes.LoginRoute.to,
    routes.SignupRoute.to,
    routes.RequestPasswordResetRoute.to,
    routes.PasswordResetRoute.to,
    routes.EmailVerificationRoute.to,
  ];
  return allowed.includes(pathname);
}

/**
 * Root component wrapping every page.
 * - Customers who haven't finished onboarding are sent to /onboarding.
 * - /admin/* pages bring their own layout (sidebar + header).
 * - Login/signup pages render without the top nav.
 */
export function App() {
  const location = useLocation();
  const { data: user } = useAuth();
  const { i18n } = useTranslation();

  // <html lang> follows the UI language (screen readers, hyphenation). Done in
  // an effect so the server-rendered HTML and first client render match.
  useEffect(() => {
    document.documentElement.lang = i18n.language;
  }, [i18n.language]);

  // Texts the office has changed, and whether English is switched on. In
  // effects, so the server-rendered HTML and first client render match.
  const { data: changedTexts } = useQuery(getChangedTexts);
  useEffect(applyStoredTexts, []);
  useEffect(() => {
    if (changedTexts) applyTexts(changedTexts);
  }, [changedTexts]);

  // A new page starts at the top. Without this, the browser keeps the old
  // scroll position, so e.g. "Book crane time" at the bottom of My bookings
  // opened the booking page scrolled down past its content.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  const shouldDisplayAppNavBar = useMemo(
    () =>
      location.pathname !== routes.LoginRoute.build() &&
      location.pathname !== routes.SignupRoute.build(),
    [location],
  );

  const isAdminDashboard = location.pathname.startsWith(routes.AdminRoute.to);

  const needsOnboarding =
    !!user &&
    user.role === "CUSTOMER" &&
    !user.onboardedAt &&
    !isPreOnboardingPath(location.pathname);

  if (needsOnboarding) {
    return <Navigate to={routes.OnboardingRoute.to} replace />;
  }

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
            <SiteFooter />
          </>
        )}
      </div>
      <Toaster position="bottom-right" />
    </>
  );
}
