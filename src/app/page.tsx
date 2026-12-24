import Link from "next/link";
import { playgrounds, projects, techInhabitants } from "@/lib/constants/data";
import { homeSchema } from "@/schema/home-schema";
import JsonLd from "@/components/json-ld";
import type { Metadata } from "next";
import { createPageMetadata } from "@/lib/seo/metadata";
import CalendlyButton from "@/components/calendly-button";
import { getAllContentMetadata } from "@/lib/utils/content-metadata";
import { getContributionCalendar, getGitHubProfile, GITHUB_USERNAME } from "@/lib/github-contributions";
import ContributionGraph from "@/components/contribution-graph";
import GitHubHovercard from "@/components/github-hovercard";
import RetroRing from "@/components/retro-ring";
import ThreadClimber from "@/components/thread-climber";

export const metadata: Metadata = createPageMetadata({
  title: "Software Engineer & Researcher - Evans Elabo",
  description:
    "Software engineer and researcher working at the intersection of full-stack development and computational linguistics. Building high-performing front-ends with Angular & Next.js, and researching NLP for West African languages.",
  path: "/",
  keywords: [
    "Evans Elabo",
    "Software Engineer",
    "Researcher",
    "Computational Linguistics",
    "NLP",
    "TypeScript Engineer",
    "Frontend Engineer",
    "Angular Developer",
  ],
});

const monthYear = new Intl.DateTimeFormat("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" });

function Section({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3.5" aria-labelledby={`h-${title}`}>
      <div className="flex justify-between items-baseline gap-4">
        <h2 id={`h-${title}`} className="m-0 text-[15px] font-medium">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

const ext = { target: "_blank", rel: "noopener noreferrer" } as const;

export default async function Home() {
  const [posts, calendar, profile] = await Promise.all([
    getAllContentMetadata({ published: true, sortBy: "createdAt", sortDirection: "desc" }),
    getContributionCalendar(),
    getGitHubProfile(),
  ]);
  const playground = Object.fromEntries(playgrounds.map((p) => [p.name, p.path]));

  return (
    <div className="flex flex-col gap-16">
      <JsonLd id="home-schema" data={homeSchema as unknown as Record<string, unknown>} />

      <Section title="Today">
        <p className="m-0 text-(--body)">
          I’m a software engineer at{" "}
          <a className="u" href="https://amalitech.com/" {...ext}>
            AmaliTech
          </a>
          , working where full-stack development meets computational linguistics. I build interfaces
          in Angular and Next.js, and the services behind them in Node.js, Prisma, Supabase and Go.
        </p>
        <p className="m-0 text-(--body)">
          On the research side, I study orthographic variation, corpus construction and NLP evaluation
          for West African languages, as I prepare for doctoral studies in Linguistics. Outside code
          and corpora, I’m fascinated by{" "}
          <a className="u" href="https://en.wikipedia.org/wiki/Human-centered_design" {...ext}>
            human-centred design
          </a>{" "}
          and{" "}
          <a className="u" href="https://en.wikipedia.org/wiki/Constructed_language" {...ext}>
            constructed languages
          </a>
          .
        </p>
        <p className="m-0 text-(--body)">
          Always open to engineering work, research collaborations and good conversations.{" "}
          <CalendlyButton className="u">Book a call</CalendlyButton>, or connect with me on{" "}
          <a className="u" href="https://linkedin.com/in/evanselabo" {...ext}>
            LinkedIn
          </a>
          .
        </p>
      </Section>

      <Section title="2026 in review">
        <p className="m-0 text-(--body)">
          Exhausting and super: my year in nine slides. Open any one to read it, or drag to turn them.
        </p>
        <RetroRing />
      </Section>

      <Section
        title="Selected work"
        action={
          <Link href="/projects" className="u text-[13px] text-(--muted)!">
            All {projects.length} projects
          </Link>
        }
      >
        <div className="rows">
          {projects.map((project, i) => {
            const newYear = i === 0 || project.year !== projects[i - 1].year;
            return (
              <a key={project.link} className="row" href={project.link} {...ext}>
                <span className="when">{newYear ? project.year : ""}</span>
                <div>
                  <b>{project.name}</b>
                  <br />
                  <span className="muted">{project.summary}</span>
                </div>
              </a>
            );
          })}
        </div>
      </Section>

      {calendar && (
        <Section
          title="Contributions"
          action={
            profile ? (
              <GitHubHovercard profile={profile} contributions={calendar.total} className="u text-[13px] text-(--muted)!">
                @{GITHUB_USERNAME} on GitHub
              </GitHubHovercard>
            ) : (
              <a className="u text-[13px] text-(--muted)!" href={`https://github.com/${GITHUB_USERNAME}`} {...ext}>
                @{GITHUB_USERNAME} on GitHub
              </a>
            )
          }
        >
          <p className="m-0 text-(--body)">
            {calendar.total.toLocaleString("en-US")} contributions in the last year
          </p>
          <ContributionGraph calendar={calendar} />
        </Section>
      )}

      <Section title="Research">
        <p className="m-0 text-(--body)">
          Can off-the-shelf language ID tell closely related Ghanaian varieties apart? Three findings
          so far:
        </p>
        <ol className="m-0 pl-5 text-(--body) flex flex-col gap-2 list-decimal">
          <li>
            Typing <code className="font-(family-name:--font-ipa) text-[13px]">e/o</code> for{" "}
            <code className="font-(family-name:--font-ipa) text-[13px]">ɛ/ɔ</code> pushes error rates from
            2–27% up to 42–88%.
          </li>
          <li>
            Ghanaian Pidgin is recognised 88% of the time with Nigerian markers, 22% without. AfroLID
            guesses Wolof for 48% of Pidgin tweets.
          </li>
          <li>Built with 47 native Nzema sentences I wrote and 375 hand-checked Akan tweets.</li>
        </ol>
        <p className="m-0 text-[14px]">
          <Link className="u" href="/lab">
            Open the lab
          </Link>{" "}
          ·{" "}
          <a className="u" href="https://github.com/ellaboevans/ghanaian-langid-eval" {...ext}>
            Read the code
          </a>
        </p>
      </Section>

      <Section title="Writing">
        <div className="rows">
          {posts.map((post) => (
            <Link key={post.slug} className="row" href={`/blog/${post.slug}`}>
              <span className="when">{monthYear.format(new Date(post.createdAt))}</span>
              <b>{post.title}</b>
            </Link>
          ))}
        </div>
      </Section>

      <Section title="Experience">
        <div className="rows">
          {techInhabitants.map((job) => (
            <a key={job.link} className="row" href={job.link} {...ext}>
              <span className="when">{job.years}</span>
              <div>
                <b>{job.shortName}</b>
                <br />
                <span className="muted">{job.summary}</span>
              </div>
            </a>
          ))}
        </div>
      </Section>

      <Section title="Playground">
        <p className="m-0 text-(--body)">
          Small things to poke at: a{" "}
          <Link className="u" href={playground["Password Generator"]}>
            password generator
          </Link>
          ,{" "}
          <Link className="u" href={playground["Keypp"]}>
            Keypp
          </Link>{" "}
          the typing test,{" "}
          <Link className="u" href={playground["Regfatto"]}>
            Regfatto
          </Link>{" "}
          for practising regex, and{" "}
          <Link className="u" href={playground["Truth JS"]}>
            Truth JS
          </Link>{" "}
          for running snippets.
        </p>
      </Section>

      <ThreadClimber />
    </div>
  );
}
