// Served at /blog/<slug>.md through the rewrite in next.config.ts.
import { buildPostMarkdown, TEXT_HEADERS } from "@/lib/llms";
import { getAllContentMetadata } from "@/lib/utils/content-metadata";

export const dynamicParams = false;

export async function generateStaticParams() {
  const posts = await getAllContentMetadata({ published: true });
  return posts.map((post) => ({ slug: post.slug }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const markdown = await buildPostMarkdown(slug);
  if (!markdown) return new Response("Not found\n", { status: 404 });
  return new Response(markdown, {
    headers: { "Content-Type": "text/markdown; charset=utf-8", ...TEXT_HEADERS },
  });
}
