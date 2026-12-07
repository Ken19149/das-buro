import {
  BadgeCheck,
  CalendarDays,
  CalendarPlus,
  CalendarClock,
  Construction,
  ExternalLink,
  History,
  Languages,
  Receipt,
  Settings,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "wasp/client/auth";
import { isAdmin, isOwner } from "../../shared/roles";
import { useTranslation } from "react-i18next";
import { useEffect, useRef } from "react";
import { NavLink } from "react-router";
import { Link, routes } from "wasp/client/router";
import Logo from "../../client/static/logo.png";
import { cn } from "../../client/utils";

interface SidebarProps {
  sidebarOpen: boolean;
  setSidebarOpen: (arg: boolean) => void;
}

export function Sidebar({ sidebarOpen, setSidebarOpen }: SidebarProps) {
  const { t } = useTranslation();
  const { data: user } = useAuth();
  // Operators (crane operators) only get the day view; admins get everything.
  const menu = [
    {
      to: routes.AdminRoute.to,
      label: "office.nav.today",
      Icon: CalendarDays,
      adminOnly: false,
    },
    {
      to: routes.AdminBookRoute.to,
      label: "office.nav.book",
      Icon: CalendarPlus,
      adminOnly: true,
    },
    {
      to: routes.AdminMembersRoute.to,
      label: "office.nav.members",
      Icon: BadgeCheck,
      adminOnly: true,
    },
    {
      to: routes.AdminUsersRoute.to,
      label: "office.nav.users",
      Icon: Users,
      adminOnly: true,
    },
    {
      to: routes.AdminCranesRoute.to,
      label: "office.nav.cranes",
      Icon: Construction,
      adminOnly: true,
    },
    {
      to: routes.AdminScheduleRoute.to,
      label: "office.nav.schedule",
      Icon: CalendarClock,
      adminOnly: true,
    },
    {
      to: routes.AdminPricingRoute.to,
      label: "office.nav.prices",
      Icon: Receipt,
      adminOnly: true,
    },
    {
      to: routes.AdminTextsRoute.to,
      label: "office.nav.texts",
      Icon: Languages,
      adminOnly: true,
    },
    {
      to: routes.AdminLogRoute.to,
      label: "office.nav.log",
      Icon: History,
      adminOnly: true,
    },
    {
      to: routes.AdminRolesRoute.to,
      label: "office.nav.roles",
      Icon: ShieldCheck,
      adminOnly: true,
    },
    {
      to: routes.AdminSystemRoute.to,
      label: "office.nav.system",
      Icon: Settings,
      adminOnly: true,
      ownerOnly: true,
    },
  ].filter(
    (item) =>
      (!item.adminOnly || isAdmin(user)) &&
      (!("ownerOnly" in item) || isOwner(user)),
  );
  const trigger = useRef<HTMLButtonElement>(null);
  const sidebar = useRef<HTMLElement>(null);

  // close on click outside
  useEffect(() => {
    const clickHandler = ({ target }: PointerEvent) => {
      if (!sidebar.current || !trigger.current) return;
      if (
        !sidebarOpen ||
        sidebar.current.contains(target as Node) ||
        trigger.current.contains(target as Node)
      )
        return;
      setSidebarOpen(false);
    };
    document.addEventListener("click", clickHandler);
    return () => document.removeEventListener("click", clickHandler);
  });

  // close if the esc key is pressed
  useEffect(() => {
    const keyHandler = ({ keyCode }: KeyboardEvent) => {
      if (!sidebarOpen || keyCode !== 27) return;
      setSidebarOpen(false);
    };
    document.addEventListener("keydown", keyHandler);
    return () => document.removeEventListener("keydown", keyHandler);
  });

  return (
    <aside
      ref={sidebar}
      className={cn(
        "bg-muted z-9999 w-72.5 absolute left-0 top-0 flex h-dvh flex-col overflow-y-auto border-r duration-300 ease-linear lg:static lg:translate-x-0",
        {
          "translate-x-0": sidebarOpen,
          "-translate-x-full": !sidebarOpen,
        },
      )}
    >
      {/* <!-- SIDEBAR HEADER --> */}
      <div className="flex items-center justify-between gap-2 px-6 py-4">
        <Link
          to={routes.LandingPageRoute.to}
          className="flex items-center gap-3 text-lg font-semibold"
        >
          <img src={Logo} alt="" width={48} height={48} className="size-12" />
          Holbæk Marina
        </Link>

        <button
          ref={trigger}
          onClick={() => setSidebarOpen(!sidebarOpen)}
          aria-controls="sidebar"
          aria-expanded={sidebarOpen}
          aria-label="Close menu"
          className="block p-2 lg:hidden"
        >
          <X />
        </button>
      </div>
      {/* <!-- SIDEBAR HEADER --> */}

      <div className="flex shrink-0 flex-col">
        {/* <!-- Sidebar Menu --> */}
        <nav className="px-4 py-2 lg:px-6">
          {/* <!-- Menu Group --> */}
          <div>
            <h3 className="text-muted-foreground mb-4 ml-4 text-sm font-semibold">
              {t("office.nav.office").toUpperCase()}
            </h3>

            <ul className="mb-6 flex flex-col gap-1.5">
              {menu.map(({ to, label, Icon }) => (
                <li key={to}>
                  <NavLink
                    to={to}
                    end
                    onClick={() => setSidebarOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        "text-muted-foreground hover:bg-accent hover:text-accent-foreground group relative flex min-h-12 items-center gap-3 rounded-sm px-4 py-2 text-base font-medium duration-300 ease-in-out",
                        { "bg-accent text-accent-foreground": isActive },
                      )
                    }
                  >
                    <Icon />
                    {t(label)}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        </nav>
        {/* <!-- Sidebar Menu --> */}
      </div>
      {/* Leaving the office area: kept apart at the bottom on purpose. */}
      <div className="border-border mt-auto border-t px-4 py-4 lg:px-6">
        <Link
          to={routes.LandingPageRoute.to}
          className="text-muted-foreground hover:bg-accent flex min-h-12 items-center gap-3 rounded-sm px-4 py-2 text-base font-medium"
        >
          <ExternalLink />
          {t("office.nav.toWebsite")}
        </Link>
      </div>
    </aside>
  );
}
