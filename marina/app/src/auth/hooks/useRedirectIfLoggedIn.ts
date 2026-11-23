import { useEffect } from "react";
import { useNavigate } from "react-router";
import { useAuth } from "wasp/client/auth";
import { routes } from "wasp/client/router";

// Login/signup pages: if the user is already logged in, send them home.
// Must match `onAuthSucceededRedirectTo` in auth.wasp.ts.
export function useRedirectIfLoggedIn(redirectTo = routes.LandingPageRoute.to) {
  const { data: user } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (user) {
      navigate(redirectTo, { replace: true });
    }
  }, [user, navigate, redirectTo]);
}
