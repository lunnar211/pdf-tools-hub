import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/supabase/server";

// M10: same onboarding/age gate as /account — a signed-in user who has
// not confirmed their age + terms is sent to /onboarding first. Suspended
// users are not redirected (their gate already ran).
export const dynamic = "force-dynamic";

export default async function Layout({ children }: { children: React.ReactNode }) {
  const { supabaseUser, dbUser } = await getCurrentUser();
  if (!supabaseUser) redirect("/signin");
  if (dbUser && !dbUser.ageConfirmed && dbUser.status === "ACTIVE") {
    redirect("/onboarding");
  }
  return <>{children}</>;
}
