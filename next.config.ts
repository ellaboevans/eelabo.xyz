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
  experimental: {
    optimizePackageImports: ["@iconify/react"],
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
