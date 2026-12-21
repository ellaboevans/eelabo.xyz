export const GITHUB_USERNAME = "ellaboevans";

export type ContributionDay = {
  date: string; // YYYY-MM-DD
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
  /** GitHub's own wording, e.g. "13 contributions on December 21st." */
  label: string;
};

export type ContributionCalendar = {
  total: number;
  /** One entry per column (week, Sunday first). Days outside the range are null. */
  weeks: (ContributionDay | null)[][];
  /** Month labels across the top, with how many columns each covers. */
  months: { name: string; short: string; span: number }[];
};

const attr = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];

const decode = (s: string) =>
  s.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();

/**
 * Reads the same public calendar GitHub shows on the profile page, so the
 * days, levels and counts match it exactly. No token needed. Refreshed hourly.
 */
export async function getContributionCalendar(
  username = GITHUB_USERNAME,
): Promise<ContributionCalendar | null> {
  let html: string;
  try {
    const res = await fetch(`https://github.com/users/${username}/contributions`, {
      headers: { "User-Agent": "Mozilla/5.0 (portfolio contribution graph)" },
      next: { revalidate: 3600 },
    });
    if (!res.ok) return null;
    html = await res.text();
  } catch {
    return null;
  }

  const tooltips = new Map<string, string>();
  for (const m of Array.from(html.matchAll(/<tool-tip\b([^>]*)>([^<]*)<\/tool-tip>/g))) {
    const target = attr(m[1], "for");
    if (target) tooltips.set(target, decode(m[2]));
  }

  const days: ContributionDay[] = [];
  for (const m of Array.from(html.matchAll(/<td\b[^>]*\bContributionCalendar-day\b[^>]*>/g))) {
    const tag = m[0];
    const date = attr(tag, "data-date");
    const id = attr(tag, "id");
    const level = Number(attr(tag, "data-level"));
    if (!date || !id || !(level >= 0 && level <= 4)) continue;
    const label = tooltips.get(id) ?? "";
    const count = /^No contributions/.test(label) ? 0 : Number(label.match(/^([\d,]+)/)?.[1].replace(/,/g, "") ?? NaN);
    if (!Number.isFinite(count)) continue;
    days.push({ date, count, level: level as ContributionDay["level"], label });
  }
  if (days.length < 300) return null; // GitHub changed its markup: hide the graph rather than show a wrong one

  days.sort((a, b) => a.date.localeCompare(b.date));

  const totalText = html.match(/([\d,]+)\s+contributions?\s+in the last year/)?.[1];
  const total = totalText ? Number(totalText.replace(/,/g, "")) : days.reduce((n, d) => n + d.count, 0);

  // Lay the days out in columns of 7, Sunday at the top, as GitHub does.
  const utc = (d: string) => new Date(`${d}T00:00:00Z`);
  const lead = utc(days[0].date).getUTCDay();
  const weeks: (ContributionDay | null)[][] = [];
  days.forEach((day, i) => {
    const slot = i + lead;
    (weeks[Math.floor(slot / 7)] ??= Array(7).fill(null))[slot % 7] = day;
  });

  // A column belongs to the month of its first day, as on GitHub. The graph
  // only prints a month's name when it covers 3+ columns, so names never collide.
  const long = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" });
  const short = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });
  const months: ContributionCalendar["months"] = [];
  for (const week of weeks) {
    const first = utc(week.find(Boolean)!.date);
    const key = `${first.getUTCFullYear()}-${first.getUTCMonth()}`;
    const last = months.at(-1) as (ContributionCalendar["months"][number] & { key?: string }) | undefined;
    if (last?.key === key) last.span += 1;
    else months.push(Object.assign({ name: long.format(first), short: short.format(first), span: 1 }, { key }));
  }

  return { total, weeks, months: months.map(({ name, short, span }) => ({ name, short, span })) };
}

export type GitHubProfile = {
  login: string;
  name: string | null;
  bio: string | null;
  company: string | null;
  location: string | null;
  avatarUrl: string;
  publicRepos: number;
  followers: number;
  following: number;
};

/** Public profile details for the link's preview card. Refreshed hourly. */
export async function getGitHubProfile(username = GITHUB_USERNAME): Promise<GitHubProfile | null> {
  try {
    const res = await fetch(`https://api.github.com/users/${username}`, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "portfolio-contribution-graph" },
      next: { revalidate: 3600 },
    });
    if (!res.ok) return null;
    const u = await res.json();
    if (typeof u?.login !== "string" || typeof u?.avatar_url !== "string") return null;
    const clean = (s: unknown) => (typeof s === "string" && s.trim() ? s.trim() : null);
    return {
      login: u.login,
      name: clean(u.name),
      bio: clean(u.bio),
      company: clean(u.company)?.replace(/^@/, "") ?? null,
      location: clean(u.location),
      avatarUrl: u.avatar_url,
      publicRepos: Number(u.public_repos) || 0,
      followers: Number(u.followers) || 0,
      following: Number(u.following) || 0,
    };
  } catch {
    return null;
  }
}
