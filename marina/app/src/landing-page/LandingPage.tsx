import { useAuth } from "wasp/client/auth";
import { Link as WaspRouterLink, routes } from "wasp/client/router";
import { Button } from "../client/components/ui/button";

// Placeholder home page. Logged-in customers will land on "Book crane" /
// "My bookings" here once the booking flow exists.
export function LandingPage() {
  const { data: user, isLoading } = useAuth();

  return (
    <main className="mx-auto flex max-w-2xl flex-col items-center gap-6 px-6 py-20 text-center">
      <h1 className="text-4xl font-bold">Holbæk Marina</h1>
      <p className="text-muted-foreground text-xl">Book a crane time</p>

      {!isLoading && !user && (
        <div className="flex w-full flex-col gap-4 sm:w-auto sm:flex-row">
          <WaspRouterLink to={routes.LoginRoute.to}>
            <Button size="lg" className="h-14 w-full px-10 text-lg">
              Log in
            </Button>
          </WaspRouterLink>
          <WaspRouterLink to={routes.SignupRoute.to}>
            <Button
              size="lg"
              variant="outline"
              className="h-14 w-full px-10 text-lg"
            >
              Create account
            </Button>
          </WaspRouterLink>
        </div>
      )}

      {user && (
        <p className="text-lg">
          Welcome{user.fullName ? `, ${user.fullName}` : ""}. Booking is coming
          soon.
        </p>
      )}
    </main>
  );
}
