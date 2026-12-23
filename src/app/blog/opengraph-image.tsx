import { OG_SIZE, OG_TYPE, shareCard } from "@/lib/og/share-card";
import { SITE_CONFIG } from "@/lib/seo/site";

export const runtime = "nodejs";
export const alt = `${SITE_CONFIG.authorName}'s blog: thoughts, project notes and discoveries in software engineering`;
export const size = OG_SIZE;
export const contentType = OG_TYPE;

export default function BlogOpenGraphImage() {
  return shareCard({ headline: ["Thoughts, project notes and", "discoveries in software engineering."], footer: "elabo.me/blog" });
}
