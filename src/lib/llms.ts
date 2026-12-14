// Plain-text versions of the site for AI assistants and agents, built from the
// same data as the pages so they never go stale:
//   /llms.txt         an introduction with links (llmstxt.org format)
//   /llms-full.txt    the same, with every project, finding and post in full
//   /blog/<slug>.md   one post in Markdown (rewritten to /blog/<slug>/markdown)
import * as fs from "node:fs/promises";
import * as path from "node:path";
import matter from "gray-matter";
import { playgrounds, projects, techInhabitants } from "@/lib/constants/data";
import { labManifesto, researchKeyFindings } from "@/lib/constants/lab-data";
import { getAbsoluteUrl, SITE_CONFIG } from "@/lib/seo/site";
import { getAllContentMetadata, getContentMetadata } from "@/lib/utils/content-metadata";

const CONTENT_DIR = path.join(process.cwd(), "src", "contents");
const CALENDLY_URL = "https://calendly.com/ellaboevans/30min";
const RESEARCH_REPO = "https://github.com/ellaboevans/ghanaian-langid-eval";

/**
 * The question the footer's "Ask an AI" links send. It carries the key facts
 * itself and points at /llms.txt for the rest, because an assistant may not
 * open links: ChatGPT browses only with search on, and others answer from a
 * search index that may not have the file yet. Keep it in step with INTRO.
 */
export function askAiPrompt(): string {
  return [
    "Give me a short overview of Evans Elabo's work. Here's what elabo.me says:",
    "- Software engineer in Ghana, at AmaliTech since October 2024. Builds front ends with Angular and Next.js, and back ends with Node.js, Prisma, Supabase and Go; also writes Rust and Python.",
    "- Projects include Focal (a free Mac and Windows app that blurs every window except the one in use), Big Studio (a 3D photo studio in the browser), InkBoard (a public board of poems), Ark (backs up a whole VS Code setup) and JED (event ticketing with offline USSD voting).",
    "- Researches language identification and NLP evaluation for Ghanaian and West African languages, with a background in Linguistics.",
    "- Writes about building JED, moving from Linguistics into software engineering, Angular and NestJS.",
    "- Contact: book a call or use the contact form on elabo.me, or GitHub (ellaboevans) and LinkedIn (evanselabo).",
    `Full details, with every project and post: ${getAbsoluteUrl("/llms.txt")} (open it if you can browse).`,
    "Cover the software, the research, the writing and how to get in touch.",
  ].join("\n");
}

const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

async function publishedPosts() {
  return getAllContentMetadata({ published: true, sortBy: "createdAt", sortDirection: "desc" });
}

function postMarkdownUrl(slug: string): string {
  return getAbsoluteUrl(`/blog/${slug}.md`);
}

const INTRO = [
  `# ${SITE_CONFIG.name}`,
  "",
  "> Evans Elabo is a software engineer and researcher in Ghana, working where full-stack development meets computational linguistics. This is the personal site: software projects, research on language identification for Ghanaian languages, writing, and contact details.",
  "",
  "- Software engineer at AmaliTech Ghana (since October 2024), building reusable UI, SEO and multi-market features for a content-commerce platform.",
  "- Builds front ends with Angular and Next.js, and back ends with Node.js, Prisma, Supabase and Go. Also writes Rust (Focal) and Python (NLP research).",
  "- Researches orthographic variation, corpus construction and NLP evaluation for West African languages, and is preparing for doctoral studies in Linguistics.",
  "- Background in Linguistics; moved into software engineering through self-directed learning and building real products.",
  "- Open to engineering work, research collaborations and conversations.",
].join("\n");

const CONTACT = [
  "## Contact",
  "",
  `- [Book a 30-minute call](${CALENDLY_URL})`,
  `- [Contact form](${getAbsoluteUrl("/contact")})`,
  "- [GitHub](https://github.com/ellaboevans)",
  "- [LinkedIn](https://linkedin.com/in/evanselabo)",
  `- [X](https://x.com/${SITE_CONFIG.twitterHandle.replace(/^@/, "")})`,
  `- [RSS feed of the blog](${getAbsoluteUrl("/feed.xml")})`,
].join("\n");

export async function buildLlmsTxt(): Promise<string> {
  const posts = await publishedPosts();
  const parts = [
    INTRO,
    "",
    "## Projects",
    "",
    ...projects.map((p) => {
      const extra = p.github && p.github !== p.link ? ` Source: ${p.github}` : "";
      return `- [${p.name}](${p.link}) (${p.year ?? ""}): ${p.summary}${extra}`;
    }),
    `- [All projects, with details](${getAbsoluteUrl("/projects")})`,
    "",
    "## Research",
    "",
    `- [${labManifesto.title}](${getAbsoluteUrl("/lab")}): ${labManifesto.subtitle} Interactive tools, findings and datasets.`,
    `- [Ghanaian language identification evaluation, code and data](${RESEARCH_REPO}): can off-the-shelf language ID tell closely related Ghanaian varieties apart?`,
    "",
    "## Writing",
    "",
    ...posts.map((p) => `- [${p.title}](${postMarkdownUrl(p.slug)}): ${p.description}`),
    "",
    "## Experience",
    "",
    ...techInhabitants.map((j) => {
      // The summary opens with a short restatement of the role ("Core team."); drop it.
      const detail = j.summary.replace(/^[^.]*\.\s*/, "");
      return `- [${j.name}](${j.link}): ${j.role}, ${j.duration}${detail ? `. ${detail}` : ""}`;
    }),
    "",
    CONTACT,
    "",
    "## Optional",
    "",
    `- [Everything in one file](${getAbsoluteUrl("/llms-full.txt")}): every project, finding and blog post in full`,
    ...playgrounds.map((g) => `- [${g.name}](${getAbsoluteUrl(g.path)}): ${g.description.trim()}`),
  ];
  return parts.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

/** Pushes Markdown headings down two levels, leaving fenced code (shell comments) alone. */
function nestHeadings(markdown: string): string {
  let fence: string | null = null;
  return markdown
    .split("\n")
    .map((line) => {
      const open = /^\s*(```|~~~)/.exec(line);
      if (open) {
        if (fence === null) fence = open[1];
        else if (open[1] === fence) fence = null;
        return line;
      }
      return fence === null ? line.replace(/^(#{1,4}) /, "$1## ") : line;
    })
    .join("\n");
}

async function postBody(slug: string): Promise<string> {
  const raw = await fs.readFile(path.join(CONTENT_DIR, `${slug}.mdx`), "utf-8");
  return matter(raw).content.trim();
}

/** One blog post as Markdown, or null if there's no published post with that slug. */
export async function buildPostMarkdown(slug: string): Promise<string | null> {
  if (!/^[a-z0-9-]+$/.test(slug)) return null;
  let post;
  try {
    post = await getContentMetadata(slug);
  } catch {
    return null;
  }
  if (!post.published) return null;
  const body = await postBody(slug);
  return [
    `# ${post.title}`,
    "",
    `> ${post.description}`,
    "",
    `By ${post.author}. Published ${date.format(new Date(post.createdAt))}, about ${post.readTime} minutes to read.`,
    `On the web: ${getAbsoluteUrl(`/blog/${slug}`)}`,
    "",
    body,
    "",
  ].join("\n");
}

export async function buildLlmsFull(): Promise<string> {
  const posts = await publishedPosts();
  const projectSections = projects.map((p) => {
    const lines = [
      `### ${p.title}`,
      "",
      [p.year, p.role].filter(Boolean).join(" · "),
      "",
      p.longDescription || p.description,
    ];
    if (p.highlights?.length) lines.push("", ...p.highlights.map((h) => `- ${h}`));
    lines.push("", `Built with: ${p.stack.map((s) => s.label).join(", ")}.`);
    const links = [`[Project](${p.link})`];
    if (p.github && p.github !== p.link) links.push(`[Source](${p.github})`);
    if (p.article) links.push(`[Article](${getAbsoluteUrl(p.article)})`);
    lines.push("", links.join(" · "));
    return lines.join("\n");
  });

  const postSections = await Promise.all(
    posts.map(async (p) => {
      const body = await postBody(p.slug);
      // Push the post's own headings down two levels so they sit under "## Writing".
      const nested = nestHeadings(body);
      return [
        `### ${p.title}`,
        "",
        `Published ${date.format(new Date(p.createdAt))}. ${getAbsoluteUrl(`/blog/${p.slug}`)}`,
        "",
        nested,
      ].join("\n");
    }),
  );

  const parts = [
    INTRO,
    "",
    `This file holds the full text of the site in one place. A shorter index with links is at ${getAbsoluteUrl("/llms.txt")}.`,
    "",
    "## Projects",
    "",
    projectSections.join("\n\n"),
    "",
    "## Research",
    "",
    `### ${labManifesto.title}`,
    "",
    labManifesto.subtitle,
    "",
    ...labManifesto.focusAreas.map((a) => `- **${a.title}.** ${a.description}`),
    "",
    "Key findings:",
    "",
    ...researchKeyFindings.map((f) => `- **${f.label} (${f.metric}).** ${f.description}`),
    "",
    `The lab, with interactive tools: ${getAbsoluteUrl("/lab")}. Code and data: ${RESEARCH_REPO}.`,
    "",
    "## Experience",
    "",
    ...techInhabitants.map((j) => `- **${j.name}**, ${j.role}, ${j.duration}. ${j.description} (${j.link})`),
    "",
    "## Playground",
    "",
    ...playgrounds.map((g) => `- [${g.name}](${getAbsoluteUrl(g.path)}): ${g.description.trim()}`),
    "",
    CONTACT,
    "",
    "## Writing",
    "",
    postSections.join("\n\n---\n\n"),
  ];
  return parts.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

export const TEXT_HEADERS = {
  "Cache-Control": "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400",
  "Access-Control-Allow-Origin": "*",
};
