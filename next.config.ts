import createMDX from "@next/mdx";
import remarkFrontmatter from "remark-frontmatter";
import remarkMdxFrontmatter from "remark-mdx-frontmatter";

/** @type {import('next').NextConfig} */
const nextConfig = {
  pageExtensions: ["js", "jsx", "md", "mdx", "ts", "tsx"],
  images: {
    remotePatterns: [
      {
        protocol: "https" as const,
        hostname: "ik.imagekit.io",
      },
      {
        protocol: "https" as const,
        hostname: "images.unsplash.com",
      },
      {
        protocol: "https" as const,
        hostname: "tryinkboard.elabo.me",
      },
      {
        protocol: "https" as const,
        hostname: "avatars.githubusercontent.com",
      },
    ],
  },
  eslint: {
    dirs: ["src"],
  },
  reactStrictMode: false,
  // Post share images are drawn on request and read these files from disk
  // (src/lib/og/share-card.tsx and the post's front matter): ship them with it.
  outputFileTracingIncludes: {
    "/blog/[slug]/opengraph-image": ["./src/lib/og/assets/**", "./src/contents/**"],
  },
  experimental: {
    optimizePackageImports: ["@iconify/react"],
  },
  // Booking is a popup now: old /book links open it on the contact page.
  async redirects() {
    return [{ source: "/book", destination: "/contact?book=1", permanent: true }];
  },
  // A Markdown version of each post, for AI assistants and agents (src/lib/llms.ts).
  async rewrites() {
    return [{ source: "/blog/:slug([a-z0-9-]+)\\.md", destination: "/blog/:slug/markdown" }];
  },
};

const withMDX = createMDX({
  options: {
    remarkPlugins: [remarkFrontmatter, remarkMdxFrontmatter],
  },
});

export default withMDX(nextConfig);
