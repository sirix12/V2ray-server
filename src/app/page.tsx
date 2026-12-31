import { isAuthenticated } from "@/lib/auth";
import { DashboardClient } from "@/components/DashboardClient";
import { LoginView } from "@/components/LoginView";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const authed = await isAuthenticated();
  return authed ? <DashboardClient /> : <LoginView />;
}
