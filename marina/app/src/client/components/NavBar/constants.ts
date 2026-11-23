import { routes } from "wasp/client/router";
import type { NavigationItem } from "./NavBar";

// Top navigation for customers. Booking pages get added here as they are built.
export const customerNavigationItems: NavigationItem[] = [
  { name: "Home", to: routes.LandingPageRoute.to },
];
