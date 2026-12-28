import { LoginForm } from "./login-form";
export const metadata = { title: "Sign in" };
export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" && sp.next.startsWith("/") && !sp.next.startsWith("//") ? sp.next : "/dashboard";
  return (
    <div className="w-full max-w-sm">
      <LoginForm next={next} />
    </div>
  );
}
