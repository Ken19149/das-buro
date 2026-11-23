import { useTranslation } from "react-i18next";
import { useAuth } from "wasp/client/auth";
import { Link as WaspRouterLink, routes } from "wasp/client/router";
import { Button } from "../client/components/ui/button";

// Home page. Logged-in customers get a "Book crane time" entry point; the
// booking flow itself is the next milestone.
export function LandingPage() {
  const { t } = useTranslation();
  const { data: user, isLoading } = useAuth();

  return (
    <main className="mx-auto flex max-w-2xl flex-col items-center gap-6 px-6 py-20 text-center">
      <h1 className="text-4xl font-bold">{t("landing.title")}</h1>
      <p className="text-muted-foreground text-xl">{t("landing.subtitle")}</p>

      {!isLoading && !user && (
        <div className="flex w-full flex-col gap-4 sm:w-auto sm:flex-row">
          <WaspRouterLink to={routes.LoginRoute.to}>
            <Button size="lg" className="h-14 w-full px-10 text-lg">
              {t("landing.logIn")}
            </Button>
          </WaspRouterLink>
          <WaspRouterLink to={routes.SignupRoute.to}>
            <Button
              size="lg"
              variant="outline"
              className="h-14 w-full px-10 text-lg"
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
          <Button
            size="lg"
            className="h-14 w-full px-10 text-lg sm:w-auto"
            disabled
          >
            {t("landing.bookCrane")}
          </Button>
          <p className="text-muted-foreground text-lg">
            {t("landing.bookingComingSoon")}
          </p>
        </div>
      )}
    </main>
  );
}
