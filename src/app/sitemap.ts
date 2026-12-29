import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/marketing";
import { POSTS } from "@/content/blog";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    ...["", "/features", "/pricing", "/blog", "/demo"].map((p) => ({ url: `${SITE_URL}${p}` })),
    ...POSTS.map((p) => ({ url: `${SITE_URL}/blog/${p.slug}`, lastModified: p.date })),
  ];
}
