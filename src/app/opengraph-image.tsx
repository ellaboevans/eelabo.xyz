import { OG_SIZE, OG_TYPE, shareCard } from "@/lib/og/share-card";
import { SITE_CONFIG } from "@/lib/seo/site";

export const runtime = "nodejs";
export const alt = `${SITE_CONFIG.authorName}, software engineer and researcher, building in Ghana`;
export const size = OG_SIZE;
export const contentType = OG_TYPE;

export default function OpenGraphImage() {
  return shareCard({ headline: ["Software engineer & researcher,", "building in Ghana."], footer: "elabo.me" });
}
