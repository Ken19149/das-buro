import { Lock } from "lucide-react";
import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import { type AuthUser } from "wasp/auth";
import { getStaffList, useQuery } from "wasp/client/operations";
import { Link, routes } from "wasp/client/router";
import { Breadcrumb } from "../admin/layout/Breadcrumb";
import { DefaultLayout } from "../admin/layout/DefaultLayout";
import { cn } from "../client/utils";
import { can, PERMISSIONS, ROLES, type Permission } from "../shared/roles";

/** Permissions whose changes need a code from the app (src/system/guard.ts). */
const LOCKED: Permission[] = [
  "users.staffRoles",
  "users.resetStaffApp",
  "system.keys",
  "system.backup",
];

/**
 * /admin/roles — what each role can do, straight from PERMISSIONS (the same
 * table the server checks), and who has which staff role.
 */
export function RolesPage({ user }: { user: AuthUser }) {
  const { t } = useTranslation();
  const { data: staff } = useQuery(getStaffList);
  const perms = Object.keys(PERMISSIONS) as Permission[];

  return (
    <DefaultLayout user={user} adminOnly>
      <Breadcrumb pageName={t("office.roles.title")} />
      <div className="flex max-w-5xl flex-col gap-10">
        <p className="text-lg">{t("office.roles.intro")}</p>

        <div className="grid gap-4 sm:grid-cols-2">
          {ROLES.map((r) => (
            <div key={r} className="rounded-md border p-4">
              <h2 className="text-xl font-semibold">
                {t(`office.users.roles.${r}`)}
              </h2>
              <p className="mt-1 text-lg">
                {t(`office.roles.descriptions.${r}`)}
              </p>
            </div>
          ))}
        </div>

        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-left text-lg">
            <thead className="bg-muted">
              <tr>
                <th className="p-3" />
                {ROLES.map((r) => (
                  <th
                    key={r}
                    className="p-3 text-center text-base font-semibold"
                  >
                    {t(`office.users.roles.${r}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {perms.map((p) => (
                <tr key={p} className="border-t">
                  <td className="p-3">
                    {LOCKED.includes(p) && (
                      <Lock
                        className="mr-1 inline size-4 align-[-2px]"
                        aria-label="🔒"
                      />
                    )}
                    {t(`office.roles.permissions.${p.replace(".", "_")}`)}
                  </td>
                  {ROLES.map((r) => {
                    const yes = can({ role: r }, p);
                    return (
                      <td
                        key={r}
                        className={cn(
                          "p-3 text-center text-xl",
                          yes
                            ? "font-bold text-green-800"
                            : "text-muted-foreground",
                        )}
                        aria-label={
                          yes ? t("office.roles.can") : t("office.roles.cannot")
                        }
                      >
                        {yes ? "✓" : "–"}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <section>
          <h2 className="mb-3 text-2xl font-semibold">
            {t("office.roles.safety")}
          </h2>
          <ul className="flex list-disc flex-col gap-1 pl-6 text-lg">
            {t("office.roles.safetyList")
              .split("\n")
              .map((line) => (
                <li key={line}>{line}</li>
              ))}
          </ul>
        </section>

        <section>
          <h2 className="mb-3 text-2xl font-semibold">
            {t("office.roles.staff")}
          </h2>
          {(["OWNER", "ADMIN", "OPERATOR"] as const).map((r) => {
            const people = staff?.filter((s) => s.role === r) ?? [];
            return (
              <Fragment key={r}>
                <h3 className="mt-4 text-xl font-semibold">
                  {t(`office.users.roles.${r}`)}
                </h3>
                {people.length === 0 ? (
                  <p className="text-muted-foreground text-lg">
                    {t("office.roles.noStaff")}
                  </p>
                ) : (
                  <ul className="flex flex-col gap-1 text-lg">
                    {people.map((s) => (
                      <li key={s.id}>
                        <Link
                          to={routes.AdminUserRoute.to}
                          params={{ userId: s.id }}
                          className="font-medium underline"
                        >
                          {s.name}
                        </Link>
                        <span className="text-muted-foreground">
                          {" "}
                          ·{" "}
                          {s.appEnabled
                            ? t("office.roles.appOn")
                            : t("office.roles.appOff")}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Fragment>
            );
          })}
        </section>
      </div>
    </DefaultLayout>
  );
}
