import { ReactNode, useState } from "react";
import { type AuthUser } from "wasp/auth";
import { Navigate } from "react-router";
import { routes } from "wasp/client/router";
import { isAdmin, isStaff } from "../../shared/roles";
import { Header } from "./Header";
import { Sidebar } from "./Sidebar";

interface Props {
  user: AuthUser;
  children?: ReactNode;
  /** Admin (harbour office) only; operators are sent to the day view. */
  adminOnly?: boolean;
}

export function DefaultLayout({ children, user, adminOnly }: Props) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  if (!isStaff(user)) {
    return <Navigate to={routes.LandingPageRoute.to} replace />;
  }
  if (adminOnly && !isAdmin(user)) {
    return <Navigate to={routes.AdminRoute.to} replace />;
  }

  return (
    <div className="bg-background text-foreground">
      <div className="flex h-screen overflow-hidden print:block print:h-auto print:overflow-visible">
        <div className="print:hidden">
          <Sidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />
        </div>
        <div className="relative flex flex-1 flex-col overflow-y-auto overflow-x-hidden print:overflow-visible">
          <div className="print:hidden">
            <Header
              sidebarOpen={sidebarOpen}
              setSidebarOpen={setSidebarOpen}
              user={user}
            />
          </div>
          <main>
            <div className="max-w-(--breakpoint-2xl) mx-auto p-4 md:p-6 2xl:p-10">
              {children}
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
