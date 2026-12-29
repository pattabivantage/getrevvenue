import Link from "next/link";
import { Logo } from "@/components/app/logo";
import { LinkButton } from "@/components/app/link-button";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-5 text-center">
      <Link href="/"><Logo /></Link>
      <h1 className="mt-10 text-3xl font-semibold tracking-tight">Page not found</h1>
      <p className="mt-3 text-muted-foreground">The page you are looking for does not exist.</p>
      <div className="mt-8 flex gap-3"><LinkButton href="/">Home</LinkButton><LinkButton href="/login" variant="outline">Log in</LinkButton></div>
    </div>
  );
}
