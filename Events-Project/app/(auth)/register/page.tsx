import { RegisterForm } from "@/components/register-form";
import { LoginPageShell } from "@/components/MyComponents/LoginPageShell";
import { redirectAuthenticatedAccount } from "@/lib/auth/authPage";

export default async function RegisterPage(props: { searchParams?: Promise<{ callbackUrl?: string | string[] }> }) {
  const searchParams = await props.searchParams;
  await redirectAuthenticatedAccount(searchParams?.callbackUrl);
  return <LoginPageShell mode="register"><RegisterForm /></LoginPageShell>;
}
