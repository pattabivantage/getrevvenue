import { LinkButton } from "@/components/app/link-button";

export default function MarketingNotFound() {
  return (
    <section className="mx-auto max-w-xl px-5 py-28 text-center">
      <div className="text-sm font-semibold text-primary">404</div>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight">We couldn&apos;t find that page</h1>
      <p className="mt-3 text-muted-foreground">It may have moved, or the link may be mistyped.</p>
      <div className="mt-8 flex justify-center gap-3">
        <LinkButton href="/">Go to the home page</LinkButton>
        <LinkButton href="/blog" variant="outline">Read the blog</LinkButton>
      </div>
    </section>
  );
}
