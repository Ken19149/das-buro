import { useTranslation } from "react-i18next";
import { useAuth } from "wasp/client/auth";
import { Link as WaspRouterLink, routes } from "wasp/client/router";
import { Button } from "../client/components/ui/button";

// Home page: log in / sign up, or (logged in) book and see bookings.
export function LandingPage() {
  const { t } = useTranslation();
  const { data: user, isLoading } = useAuth();

  return (
    <main className="mx-auto flex max-w-2xl flex-col items-center gap-6 px-6 py-20 text-center">
      <h1 className="text-4xl font-bold">{t("landing.title")}</h1>
      <p className="text-muted-foreground text-xl">{t("landing.subtitle")}</p>

      {!isLoading && !user && (
        <div className="grid w-full gap-4 sm:w-auto sm:grid-cols-2">
          <WaspRouterLink to={routes.LoginRoute.to}>
            <Button size="lg" className="h-14 w-full px-10 text-lg">
              {t("landing.logIn")}
            </Button>
          </WaspRouterLink>
          <WaspRouterLink to={routes.SignupRoute.to}>
            <Button
              size="lg"
              variant="outline"
              className="h-14 w-full border-2 border-green-700 px-10 text-lg text-green-800"
            >
              {t("landing.createAccount")}
            </Button>
          </WaspRouterLink>
        </div>
      )}

      {user && (
        <div className="flex w-full flex-col items-center gap-4">
          {user.fullName && (
            <p className="text-xl">
              {t("landing.welcome", { name: user.fullName })}
            </p>
          )}
          {/* Same size on purpose: both are main actions for the customer. */}
          <div className="flex w-full flex-col gap-4 sm:w-96">
            <WaspRouterLink to={routes.BookRoute.to} className="w-full">
              <Button size="lg" className="h-16 w-full px-10 text-xl">
                {t("landing.bookCrane")}
              </Button>
            </WaspRouterLink>
            <WaspRouterLink to={routes.MyBookingsRoute.to} className="w-full">
              <Button
                size="lg"
                variant="outline"
                className="border-primary text-primary h-16 w-full border-2 px-10 text-xl"
              >
                {t("nav.myBookings")}
              </Button>
            </WaspRouterLink>
          </div>
        </div>
      )}
    </main>
  );
}
