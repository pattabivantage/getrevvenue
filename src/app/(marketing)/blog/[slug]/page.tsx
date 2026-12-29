import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { CtaBand } from "@/components/marketing/bits";
import { POSTS, postBySlug, type Block } from "@/content/blog";
import { postDate } from "../post-date";

export function generateStaticParams() {
  return POSTS.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: PageProps<"/blog/[slug]">): Promise<Metadata> {
  const post = postBySlug((await params).slug);
  if (!post) return {};
  return {
    title: post.title, description: post.excerpt,
    openGraph: { type: "article", title: post.title, description: post.excerpt, publishedTime: post.date },
  };
}

function Body({ block }: { block: Block }) {
  switch (block.type) {
    case "h2": return <h2 className="mt-10 text-2xl font-semibold tracking-tight">{block.text}</h2>;
    case "ul": return <ul className="mt-5 list-disc space-y-2 pl-6 marker:text-primary">{block.items.map((i) => <li key={i}>{i}</li>)}</ul>;
    case "quote": return <blockquote className="my-8 border-l-4 border-gold pl-5 text-xl font-medium leading-snug text-foreground">{block.text}</blockquote>;
    default: return <p className="mt-5">{block.text}</p>;
  }
}

export default async function PostPage({ params }: PageProps<"/blog/[slug]">) {
  const post = postBySlug((await params).slug);
  if (!post) notFound();
  const more = POSTS.filter((p) => p.slug !== post.slug).slice(0, 2);
  return (
    <>
      <article className="mx-auto max-w-2xl px-5 pb-16 pt-14">
        <Link href="/blog" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> All articles</Link>
        <div className="mt-8 text-sm"><span className="font-medium text-primary">{post.category}</span><span className="text-muted-foreground"> · {post.readMinutes} min read</span></div>
        <h1 className="mt-3 text-4xl font-semibold leading-tight tracking-tight text-balance">{post.title}</h1>
        <p className="mt-4 text-lg text-muted-foreground">{post.excerpt}</p>
        <div className="mt-6 border-b pb-6 text-sm text-muted-foreground">{post.author} · <time dateTime={post.date}>{postDate(post.date)}</time></div>
        <div className="text-[1.05rem] leading-relaxed text-foreground/85">
          {post.body.map((b, i) => <Body key={i} block={b} />)}
        </div>
      </article>

      {more.length > 0 && (
        <section className="border-t bg-card">
          <div className="mx-auto max-w-4xl px-5 py-16">
            <h2 className="text-lg font-semibold">Keep reading</h2>
            <div className="mt-6 grid gap-5 sm:grid-cols-2">
              {more.map((p) => (
                <Link key={p.slug} href={`/blog/${p.slug}`} className="group rounded-2xl border bg-background p-6 hover:shadow-md">
                  <div className="text-xs font-medium text-primary">{p.category}</div>
                  <h3 className="mt-2 font-semibold leading-snug group-hover:text-primary">{p.title}</h3>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      <CtaBand />
    </>
  );
}
