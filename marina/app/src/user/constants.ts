import { Settings, Shield } from "lucide-react";
import { routes } from "wasp/client/router";

export const userMenuItems = [
  {
    name: "nav.myAccount",
    to: routes.AccountRoute.to,
    icon: Settings,
    staffOnly: false,
  },
  {
    name: "nav.harbourOffice",
    to: routes.AdminRoute.to,
    icon: Shield,
    staffOnly: true,
  },
] as const;
