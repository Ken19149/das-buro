import { useState } from "react";
import { useAuth } from "wasp/client/auth";
import {
  getPaginatedUsers,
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
import { useDebounce } from "../../../client/hooks/useDebounce";
import { isAdmin } from "../../../shared/roles";
import { LoadingSpinner } from "../../layout/LoadingSpinner";

type Role = "CUSTOMER" | "OPERATOR" | "ADMIN";
const ROLE_LABELS: Record<Role, string> = {
  CUSTOMER: "Customer",
  OPERATOR: "Operator",
  ADMIN: "Admin",
};

export function UsersTable() {
  const { data: me } = useAuth();
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<Role | "ALL">("ALL");
  const debouncedSearch = useDebounce(search, 300);

  const { data, isLoading } = useQuery(getPaginatedUsers, {
    skipPages: page,
    filter: {
      ...(debouncedSearch && { search: debouncedSearch }),
      ...(roleFilter !== "ALL" && { role: roleFilter }),
    },
  });

  return (
    <div className="border-border bg-card rounded-sm border shadow-sm">
      <div className="bg-muted/40 flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <Input
          placeholder="Search name or email"
          value={search}
          onChange={(e) => {
            setSearch(e.currentTarget.value);
            setPage(0);
          }}
          className="sm:max-w-xs"
        />
        <Select
          value={roleFilter}
          onValueChange={(v) => {
            setRoleFilter(v as Role | "ALL");
            setPage(0);
          }}
        >
          <SelectTrigger className="sm:w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All roles</SelectItem>
            {Object.entries(ROLE_LABELS).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {isLoading && <LoadingSpinner />}

      <div className="overflow-x-auto">
        <table className="w-full text-left">
          <thead className="border-border border-b">
            <tr>
              <th className="p-4 font-medium">Name / email</th>
              <th className="p-4 font-medium">Phone</th>
              <th className="p-4 font-medium">Member no.</th>
              <th className="p-4 font-medium">Boats</th>
              <th className="p-4 font-medium">Role</th>
            </tr>
          </thead>
          <tbody>
            {data?.users.map((u) => (
              <tr key={u.id} className="border-border border-b last:border-0">
                <td className="p-4">
                  <div className="font-medium">{u.fullName ?? "—"}</div>
                  <div className="text-muted-foreground text-sm">{u.email}</div>
                </td>
                <td className="p-4">{u.phone ?? "—"}</td>
                <td className="p-4">
                  {u.membership
                    ? `${u.membership.memberNumber}${
                        u.membership.status === "INACTIVE" ? " (inactive)" : ""
                      }`
                    : "—"}
                </td>
                <td className="p-4">{u._count.boats}</td>
                <td className="p-4">
                  {isAdmin(me) && me?.id !== u.id ? (
                    <Select
                      value={u.role}
                      onValueChange={(role) =>
                        updateUserRole({ id: u.id, role: role as Role })
                      }
                    >
                      <SelectTrigger className="w-36">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(ROLE_LABELS).map(([value, label]) => (
                          <SelectItem key={value} value={value}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    ROLE_LABELS[u.role]
                  )}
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
            Previous
          </Button>
          <span>
            Page {page + 1} of {data.totalPages}
          </span>
          <Button
            variant="outline"
            disabled={page + 1 >= data.totalPages}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </Button>
        </div>
      )}
    </div>
  );
}
