import { useTranslation } from "react-i18next";
import { type AuthUser } from "wasp/auth";
import { Breadcrumb } from "../../layout/Breadcrumb";
import { DefaultLayout } from "../../layout/DefaultLayout";
import { UsersTable } from "./UsersTable";

export function UsersDashboardPage({ user }: { user: AuthUser }) {
  const { t } = useTranslation();
  return (
    <DefaultLayout user={user} adminOnly>
      <Breadcrumb pageName={t("office.nav.users")} />
      <div className="flex flex-col gap-10">
        <UsersTable />
      </div>
    </DefaultLayout>
  );
}
