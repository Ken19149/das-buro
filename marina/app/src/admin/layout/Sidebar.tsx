import {
  BadgeCheck,
  CalendarDays,
  CalendarPlus,
  CalendarClock,
  Construction,
  ExternalLink,
  History,
  Receipt,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "wasp/client/auth";
import { isAdmin } from "../../shared/roles";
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
      to: routes.AdminLogRoute.to,
      label: "office.nav.log",
      Icon: History,
      adminOnly: true,
    },
  ].filter((item) => !item.adminOnly || isAdmin(user));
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
        "bg-muted z-9999 w-72.5 absolute left-0 top-0 flex h-screen flex-col overflow-y-hidden border-r duration-300 ease-linear lg:static lg:translate-x-0",
        {
          "translate-x-0": sidebarOpen,
          "-translate-x-full": !sidebarOpen,
        },
      )}
    >
      {/* <!-- SIDEBAR HEADER --> */}
      <div className="py-5.5 lg:py-6.5 flex items-center justify-between gap-2 px-6">
        <Link to={routes.LandingPageRoute.to}>
          <img src={Logo} alt="Holbæk Marina" width={56} height={56} />
        </Link>

        <button
          ref={trigger}
          onClick={() => setSidebarOpen(!sidebarOpen)}
          aria-controls="sidebar"
          aria-expanded={sidebarOpen}
          className="block lg:hidden"
        >
          <X />
        </button>
      </div>
      {/* <!-- SIDEBAR HEADER --> */}

      <div className="no-scrollbar flex flex-col overflow-y-auto duration-300 ease-linear">
        {/* <!-- Sidebar Menu --> */}
        <nav className="mt-5 px-4 py-4 lg:mt-9 lg:px-6">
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
