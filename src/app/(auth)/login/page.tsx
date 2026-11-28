import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth-guard";
import { LoginForm } from "./login-form";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string }>;
}) {
  const user = await getCurrentUser();
  if (user) {
    redirect("/");
  }

  const sp = await searchParams;
  const callbackUrl = sp.callbackUrl ?? "/";

  return <LoginForm callbackUrl={callbackUrl} />;
}
