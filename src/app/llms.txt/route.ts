import { buildLlmsTxt, TEXT_HEADERS } from "@/lib/llms";

export const dynamic = "force-static";
export const revalidate = 3600;

export async function GET() {
  return new Response(await buildLlmsTxt(), {
    headers: { "Content-Type": "text/plain; charset=utf-8", ...TEXT_HEADERS },
  });
}
