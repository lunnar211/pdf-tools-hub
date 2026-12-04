import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/supabase/server";

// M10: the onboarding/age gate is enforced here, not just in the action.
// A signed-in user who has not confirmed their age + terms is sent to
// /onboarding before they can use the account pages. Suspended users are
// NOT redirected (their gate already ran — e.g. 13–15s — and onboarding
// would loop). Sign-out is an API route, and /onboarding itself has no
// such layout, so neither is caught by this redirect.
export const dynamic = "force-dynamic";

export default async function Layout({ children }: { children: React.ReactNode }) {
  const { supabaseUser, dbUser } = await getCurrentUser();
  if (!supabaseUser) redirect("/signin");
  if (dbUser && !dbUser.ageConfirmed && dbUser.status === "ACTIVE") {
    redirect("/onboarding");
  }
  return <>{children}</>;
}
