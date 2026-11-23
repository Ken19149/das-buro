import { Settings, Shield } from "lucide-react";
import { routes } from "wasp/client/router";

export const userMenuItems = [
  {
    name: "My account",
    to: routes.AccountRoute.to,
    icon: Settings,
    staffOnly: false,
  },
  {
    name: "Harbour office",
    to: routes.AdminRoute.to,
    icon: Shield,
    staffOnly: true,
  },
] as const;
