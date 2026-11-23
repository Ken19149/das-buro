import { type AuthUser } from "wasp/auth";
import { Breadcrumb } from "../../layout/Breadcrumb";
import { DefaultLayout } from "../../layout/DefaultLayout";

// Placeholder for the operator day view (today's queue per crane, mark
// done / no-show, print). Built in the operator milestone.
export function TodayPage({ user }: { user: AuthUser }) {
  return (
    <DefaultLayout user={user}>
      <Breadcrumb pageName="Today" />
      <p className="text-muted-foreground text-lg">
        The day view for crane operators will appear here.
      </p>
    </DefaultLayout>
  );
}
