import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "wasp/client/auth";
import { Link } from "react-router";
import {
  getPaginatedUsers,
  getPriceInfo,
  removeUser,
  setMembershipPaidYear,
  setUserMembership,
  updateUserRole,
  useQuery,
} from "wasp/client/operations";
import { Button } from "../../../client/components/ui/button";
import { Input } from "../../../client/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../client/components/ui/select";
import { cn } from "../../../client/utils";
import { useDebounce } from "../../../client/hooks/useDebounce";
import { LoadingSpinner } from "../../layout/LoadingSpinner";

type Role = "CUSTOMER" | "OPERATOR" | "ADMIN";
const ROLES: Role[] = ["CUSTOMER", "OPERATOR", "ADMIN"];

export function UsersTable() {
  const { t } = useTranslation();
  const { data: me } = useAuth();
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<Role | "ALL">("ALL");
  const [showRemoved, setShowRemoved] = useState(false);
  const debouncedSearch = useDebounce(search, 300);

  const { data, isLoading } = useQuery(getPaginatedUsers, {
    skipPages: page,
    filter: {
      ...(debouncedSearch && { search: debouncedSearch }),
      ...(roleFilter !== "ALL" && { role: roleFilter }),
      showRemoved,
    },
  });

  return (
    <div className="border-border bg-card rounded-sm border shadow-sm">
      <div className="bg-muted/40 flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <Input
          placeholder={t("office.users.search")}
          value={search}
          onChange={(e) => {
            setSearch(e.currentTarget.value);
            setPage(0);
          }}
          className="h-11 text-base sm:max-w-xs"
        />
        <Select
          value={roleFilter}
          onValueChange={(v) => {
            setRoleFilter(v as Role | "ALL");
            setPage(0);
          }}
        >
          <SelectTrigger className="h-11 text-base sm:w-56">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">{t("office.users.allRoles")}</SelectItem>
            {ROLES.map((r) => (
              <SelectItem key={r} value={r}>
                {t(`office.users.roles.${r}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-base">
          <input
            type="checkbox"
            className="size-5"
            checked={showRemoved}
            onChange={(e) => {
              setShowRemoved(e.target.checked);
              setPage(0);
            }}
          />
          {t("office.users.showRemoved")}
        </label>
      </div>

      {isLoading && <LoadingSpinner />}

      {/* Phones and iPads: one card per user; tap the name for everything else. */}
      <ul className="divide-border divide-y lg:hidden">
        {data?.users.map((u) => (
          <li key={u.id}>
            <Link
              to={`/admin/users/${u.id}`}
              className="hover:bg-muted/40 flex flex-col gap-1 p-4 text-base"
            >
              <span className="text-primary text-lg font-medium underline">
                {u.fullName ?? u.email ?? "—"}
              </span>
              <span className="text-muted-foreground">
                {t("office.users.customerNo", { n: u.customerNumber })}
                {u.phone && ` · ${u.phone}`}
              </span>
              <span className="text-muted-foreground break-all">
                {u.email ?? "—"}
              </span>
              <span className="flex flex-wrap gap-x-3">
                {u.deletedAt ? (
                  t("office.users.removedOn", {
                    date: new Date(u.deletedAt).toLocaleDateString("da-DK"),
                  })
                ) : (
                  <>
                    <span>{t(`office.users.roles.${u.role}`)}</span>
                    {u.membership && (
                      <span>
                        {u.membership.memberNumber} ·{" "}
                        {t(`office.portFee.${u.membership.portFee}`)}
                      </span>
                    )}
                    {u._count.bookings > 0 && (
                      <span className="font-semibold text-blue-800">
                        {t("office.users.noShows")}: {u._count.bookings}
                      </span>
                    )}
                  </>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <div className="hidden overflow-x-auto lg:block">
        <table className="w-full text-left text-base">
          <thead className="border-border border-b">
            <tr>
              <th className="p-4 font-semibold">
                {t("office.users.nameEmail")}
              </th>
              <th className="p-4 font-semibold">{t("office.users.phone")}</th>
              <th className="p-4 font-semibold">
                {t("office.users.membership")}
              </th>
              <th className="p-4 font-semibold">{t("office.users.boats")}</th>
              <th className="p-4 font-semibold">{t("office.users.noShows")}</th>
              <th className="p-4 font-semibold">{t("office.users.role")}</th>
              <th className="p-4 font-semibold">{t("office.users.actions")}</th>
            </tr>
          </thead>
          <tbody>
            {data?.users.map((u) => (
              <tr
                key={u.id}
                className="border-border border-b align-top last:border-0"
              >
                <td className="p-4">
                  <Link
                    to={`/admin/users/${u.id}`}
                    className="text-primary font-medium underline"
                  >
                    {u.fullName ?? u.email ?? "—"}
                  </Link>
                  <div className="text-muted-foreground text-sm">
                    {t("office.users.customerNo", { n: u.customerNumber })}
                    {u.email && ` · ${u.email}`}
                  </div>
                </td>
                <td className="p-4">{u.phone ?? "—"}</td>
                <td className="p-4">
                  {u.role === "CUSTOMER" && !u.deletedAt ? (
                    <MembershipCell
                      userId={u.id}
                      memberNumber={u.membership?.memberNumber ?? null}
                      portFee={u.membership?.portFee ?? "FULL"}
                      inactive={u.membership?.status === "INACTIVE"}
                      paidYear={u.membership?.paidYear ?? null}
                    />
                  ) : (
                    "—"
                  )}
                </td>
                <td className="p-4">{u._count.boats}</td>
                <td
                  className={
                    u._count.bookings > 0
                      ? "p-4 font-semibold text-blue-800"
                      : "p-4"
                  }
                >
                  {u._count.bookings}
                </td>
                <td className="p-4">
                  {u.deletedAt ? (
                    <span className="text-muted-foreground">
                      {t("office.users.removedOn", {
                        date: new Date(u.deletedAt).toLocaleDateString("da-DK"),
                      })}
                    </span>
                  ) : me?.id !== u.id ? (
                    <Select
                      value={u.role}
                      onValueChange={(role) =>
                        updateUserRole({ id: u.id, role: role as Role })
                      }
                    >
                      <SelectTrigger className="h-11 w-44 text-base">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ROLES.map((r) => (
                          <SelectItem key={r} value={r}>
                            {t(`office.users.roles.${r}`)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    t(`office.users.roles.${u.role}`)
                  )}
                </td>
                <td className="p-4">
                  <div className="flex flex-col items-start gap-2">
                    <Link
                      to={`/admin/users/${u.id}`}
                      className="text-primary underline"
                    >
                      {t("office.users.open")}
                    </Link>
                    <Link
                      to={`/admin/log?user=${u.id}`}
                      className="text-primary underline"
                    >
                      {t("office.users.history")}
                    </Link>
                    {!u.deletedAt && me?.id !== u.id && (
                      <RemoveUserButton
                        userId={u.id}
                        name={u.fullName ?? u.email ?? ""}
                      />
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {data && data.totalPages > 1 && (
        <div className="flex items-center justify-end gap-3 p-4">
          <Button
            variant="outline"
            disabled={page === 0}
            onClick={() => setPage((p) => p - 1)}
          >
            {t("office.users.prev")}
          </Button>
          <span>
            {t("office.users.page", { page: page + 1, total: data.totalPages })}
          </span>
          <Button
            variant="outline"
            disabled={page + 1 >= data.totalPages}
            onClick={() => setPage((p) => p + 1)}
          >
            {t("office.users.next")}
          </Button>
        </div>
      )}
    </div>
  );
}

export function RemoveUserButton({
  userId,
  name,
}: {
  userId: string;
  name: string;
}) {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  if (!confirming)
    return (
      <Button
        variant="outline"
        size="sm"
        className="text-destructive h-9"
        onClick={() => setConfirming(true)}
      >
        {t("office.users.remove")}
      </Button>
    );
  return (
    <div className="border-destructive flex max-w-64 flex-col gap-2 rounded-md border p-2">
      <p className="text-sm">{t("office.users.removeConfirm", { name })}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="destructive"
          className="h-9"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setErrorKey(null);
            try {
              await removeUser({ userId });
            } catch (err) {
              const code =
                (err as { data?: { code?: string } })?.data?.code ??
                (err as Error)?.message;
              setErrorKey(
                code === "HAS_UPCOMING_BOOKINGS"
                  ? "office.users.hasBookings"
                  : "common.somethingWentWrong",
              );
              setBusy(false);
            }
          }}
        >
          {t("office.users.removeYes")}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="h-9"
          onClick={() => {
            setConfirming(false);
            setErrorKey(null);
          }}
        >
          {t("common.cancel")}
        </Button>
      </div>
      {errorKey && <p className="text-destructive text-sm">{t(errorKey)}</p>}
    </div>
  );
}

export function MembershipCell({
  userId,
  memberNumber,
  portFee: initialPortFee,
  inactive,
  paidYear,
}: {
  userId: string;
  memberNumber: string | null;
  portFee: "FULL" | "HALF";
  inactive: boolean;
  paidYear: number | null;
}) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(memberNumber ?? "");
  const [portFee, setPortFee] = useState(initialPortFee);
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  const save = async (next: string | null) => {
    setBusy(true);
    setErrorKey(null);
    try {
      await setUserMembership({ userId, memberNumber: next, portFee });
      setEditing(false);
    } catch (err) {
      const code =
        (err as { data?: { code?: string } })?.data?.code ??
        (err as Error)?.message;
      setErrorKey(
        code === "MEMBER_ALREADY_LINKED"
          ? "office.errors.MEMBER_ALREADY_LINKED"
          : "common.somethingWentWrong",
      );
    } finally {
      setBusy(false);
    }
  };

  if (!editing) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span>
          {memberNumber
            ? `${memberNumber}${
                inactive ? ` (${t("office.users.inactive")})` : ""
              } · ${t(`office.portFee.${initialPortFee}`)}`
            : "—"}
        </span>
        {memberNumber && !inactive && (
          <FeeStatus userId={userId} paidYear={paidYear} />
        )}
        <Button
          variant="outline"
          size="sm"
          className="h-9"
          onClick={() => setEditing(true)}
        >
          {memberNumber
            ? t("office.users.editMember")
            : t("office.users.addMember")}
        </Button>
      </div>
    );
  }
  return (
    <div className="flex min-w-56 flex-col gap-2">
      <Input
        value={value}
        placeholder={t("office.users.memberPlaceholder")}
        inputMode="numeric"
        className="h-10 text-base"
        onChange={(e) => setValue(e.target.value)}
        autoFocus
      />
      <select
        aria-label={t("office.members.portFee")}
        className="border-input bg-background h-10 rounded-md border px-2 text-base"
        value={portFee}
        onChange={(e) => setPortFee(e.target.value as "FULL" | "HALF")}
      >
        <option value="FULL">{t("office.portFee.FULL")}</option>
        <option value="HALF">{t("office.portFee.HALF")}</option>
      </select>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          className="h-9"
          disabled={busy || !value.trim()}
          onClick={() => save(value.trim())}
        >
          {t("office.users.setMember")}
        </Button>
        {memberNumber && (
          <Button
            size="sm"
            variant="outline"
            className="text-destructive h-9"
            disabled={busy}
            onClick={() => save(null)}
          >
            {t("office.users.removeMember")}
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          className="h-9"
          onClick={() => setEditing(false)}
        >
          {t("common.cancel")}
        </Button>
      </div>
      {errorKey && <p className="text-destructive text-sm">{t(errorKey)}</p>}
    </div>
  );
}

/**
 * Yearly membership fee: "Betalt 2027" or "Ikke betalt for 2027", with a
 * button to register the payment (and undo a mistaken one).
 */
function FeeStatus({
  userId,
  paidYear,
}: {
  userId: string;
  paidYear: number | null;
}) {
  const { t, i18n } = useTranslation();
  const { data: info } = useQuery(getPriceInfo);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!info?.membershipFeeCheck) return null;

  const now = new Date();
  const year = now.getFullYear();
  const due = new Date(
    year,
    info.membershipFeeDueMonth - 1,
    info.membershipFeeDueDay,
  );
  const pastDue = now >= due;
  const paid = (paidYear ?? 0) >= year;
  // Next year to register: this year, or next year once this one is paid.
  const next = paid ? Math.max(paidYear!, year) + 1 : year;
  const dueText = due.toLocaleDateString(
    i18n.language === "en" ? "en-GB" : "da-DK",
    { day: "numeric", month: "long" },
  );

  const save = async (value: number | null) => {
    setBusy(true);
    setFailed(false);
    try {
      await setMembershipPaidYear({ userId, paidYear: value });
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="flex flex-wrap items-center gap-2">
      <span
        className={cn(
          "rounded-md px-2 py-0.5 text-sm font-semibold",
          paid
            ? "bg-green-100 text-green-900"
            : pastDue
              ? "bg-red-100 text-red-900"
              : "bg-blue-100 text-blue-900",
        )}
      >
        {paid
          ? t("office.users.fee.paid", { year: paidYear })
          : pastDue
            ? t("office.users.fee.unpaid", { year })
            : t("office.users.fee.notYet", { year, date: dueText })}
      </span>
      <Button
        variant="outline"
        size="sm"
        className="h-9"
        disabled={busy}
        onClick={() => save(next)}
      >
        {t("office.users.fee.markPaid", { year: next })}
      </Button>
      {paidYear !== null && (
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground h-9"
          disabled={busy}
          onClick={() => save(paidYear - 1)}
        >
          {t("office.users.fee.undo", { year: paidYear })}
        </Button>
      )}
      {failed && (
        <span className="text-destructive text-sm">
          {t("common.somethingWentWrong")}
        </span>
      )}
    </span>
  );
}
