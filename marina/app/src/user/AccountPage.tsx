import type { User } from "wasp/entities";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "../client/components/ui/card";
import { Separator } from "../client/components/ui/separator";

// Placeholder: will become "My details & boats" during onboarding work.
export function AccountPage({ user }: { user: User }) {
  const rows: Array<[string, string | null]> = [
    ["Name", user.fullName],
    ["Email", user.email],
    ["Phone", user.phone],
  ];

  return (
    <div className="mx-auto mt-10 max-w-2xl px-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">My account</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {rows.map(([label, value], i) => (
            <div key={label}>
              {i > 0 && <Separator />}
              <div className="grid grid-cols-1 gap-1 px-6 py-4 sm:grid-cols-3 sm:gap-4">
                <div className="text-muted-foreground font-medium">{label}</div>
                <div className="sm:col-span-2">{value ?? "—"}</div>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
