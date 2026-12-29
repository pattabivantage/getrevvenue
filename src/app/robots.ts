import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/marketing";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: ["/", "/features", "/pricing", "/blog", "/demo"], disallow: ["/api/", "/admin", "/dashboard", "/login"] },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
