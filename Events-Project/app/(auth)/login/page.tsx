import { LoginForm } from "@/components/login-form";
import { LoginPageShell } from "@/components/MyComponents/LoginPageShell";
import { redirectAuthenticatedAccount } from "@/lib/auth/authPage";

export default async function LoginPage(props: { searchParams?: Promise<{ callbackUrl?: string | string[] }> }) {
  const searchParams = await props.searchParams;
  await redirectAuthenticatedAccount(searchParams?.callbackUrl);
  return <LoginPageShell><LoginForm /></LoginPageShell>;
}
