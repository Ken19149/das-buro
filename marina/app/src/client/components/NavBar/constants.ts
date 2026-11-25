import { routes } from "wasp/client/router";
import type { NavigationItem } from "./NavBar";

// Top navigation for customers. `name` is a translation key. Booking pages get added here as they are built.
export const customerNavigationItems: NavigationItem[] = [
  { name: "nav.home", to: routes.LandingPageRoute.to },
  { name: "nav.book", to: routes.BookRoute.to },
  { name: "nav.myBookings", to: routes.MyBookingsRoute.to },
  { name: "nav.prices", to: routes.PricesRoute.to },
];
