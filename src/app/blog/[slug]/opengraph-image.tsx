import { OG_SIZE, OG_TYPE, shareCard } from "@/lib/og/share-card";
import { getContentMetadata } from "@/lib/utils/content-metadata";

export const runtime = "nodejs";
export const alt = "Blog post preview";
export const size = OG_SIZE;
export const contentType = OG_TYPE;

type OpenGraphImageProps = {
  params: Promise<{ slug: string }>;
};

export default async function BlogPostOpenGraphImage({ params }: OpenGraphImageProps) {
  const { slug } = await params;
  let title = "Blog";
  try {
    const post = await getContentMetadata(slug);
    if (post.published) title = post.title;
  } catch {
    // Keep the fallback when the post can't be read.
  }
  return shareCard({ headline: title, footer: "elabo.me/blog" });
}
