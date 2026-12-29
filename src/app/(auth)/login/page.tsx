import { LoginForm } from "./login-form";
export const metadata = { title: "Sign in" };
export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" && sp.next.startsWith("/") && !sp.next.startsWith("//") ? sp.next : "/dashboard";
  return (
    <div className="w-full max-w-sm">
      <LoginForm next={next} />
      <div className="mt-4 rounded-lg border border-dashed bg-muted/40 p-3 text-sm">
        <div className="font-medium">Try the demo account</div>
        <div className="mt-1 text-muted-foreground">Mobile <span className="font-mono text-foreground">9000000001</span> · Password <span className="font-mono text-foreground">Demo@12345</span></div>
        <div className="mt-1 text-xs text-muted-foreground">Sample data for a demo business. AI features are turned off in the demo.</div>
      </div>
    </div>
  );
}
