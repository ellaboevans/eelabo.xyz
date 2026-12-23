/** The nine slides of the 2026 retrospective, as posted on LinkedIn (public/images/retro-2026). */
export interface RetroSlide {
  src: string;
  /** Short name, shown under the open slide. */
  title: string;
  /** Everything the slide says, for screen readers. */
  alt: string;
}

const dir = "/images/retro-2026";

export const RETRO_YEAR = 2026;

export const retroSlides: RetroSlide[] = [
  {
    src: `${dir}/01-cover.webp`,
    title: "2026",
    alt: "2026. Exhausting and super. My year in review.",
  },
  {
    src: `${dir}/02-work.webp`,
    title: "Work",
    alt: "Work. My first promotion: Associate Software Engineer at AmaliTech. Assistant Branch Lead, Frontend Chapter. Mentored interns. Gave a talk on what the industry really expects from new engineers, beyond the CV. Joined a new team, with new tools and new ways of working, learned all over again.",
  },
  {
    src: `${dir}/03-focal.webp`,
    title: "Focal",
    alt: "Building: Focal. Blurs everything except the window you're using. Open source, for Mac and Windows. 11 releases in 16 days, 165 downloads, 31 GitHub stars, and the first outside contribution the day after launch. The feedback I keep hearing: people love that it's simple. Public since 5 December; figures as of 23 December.",
  },
  {
    src: `${dir}/04-jed.webp`,
    title: "JED",
    alt: "Building: rebuilt JED from the ground up. Event ticketing with offline USSD voting, over GH₵500K processed. One of the year's last features came straight from a customer: a combined weekly leaderboard for organisers.",
  },
  {
    src: `${dir}/05-more-builds.webp`,
    title: "More builds",
    alt: "Building: and a few more. InkBoard, where writers publish poems and novels chapter by chapter. Big Studio, a 3D product photo studio with a video editor, in the browser. Ark, which backs up and restores your whole VS Code setup in one click. elabo.me, my portfolio, with a 3D language lab you can walk through or enter in VR.",
  },
  {
    src: `${dir}/06-research.webp`,
    title: "Research",
    alt: "Research: can language ID tell Ghanaian languages apart? I tested GlotLID, AfroLID and a simple baseline on Twi, Fante, Nzema and Ghanaian Pidgin. Leave out ɛ and ɔ and everything breaks: Twi typed the informal way trips up all three systems. Ghanaian Pidgin hides: it's mostly recognised only when it looks like Nigerian Pidgin. When unsure, Wolof: AfroLID falls back to Wolof when it can't place a text.",
  },
  {
    src: `${dir}/07-community.webp`,
    title: "Community",
    alt: "Community: giving back. Digital literacy for 20 children over four sessions at SOS Children's Villages, Kumasi. Added a terminal command to Chat, an open-source Rust IDE. Wrote a contribution guide for Everything Open Source's events repository. Built Focal in the open and merged my first outside contribution.",
  },
  {
    src: `${dir}/08-lessons.webp`,
    title: "What I learned",
    alt: "What I learned. Not everything went to plan: a scholarship I really wanted didn't work out, and starting over on a new team was humbling. Stay calm. Observe before acting. Ask better questions. Keep taking initiative. Don't stop dreaming.",
  },
  {
    src: `${dir}/09-2027.webp`,
    title: "2027",
    alt: "2027: going big at everything. Thank you to my colleagues, mentors and family, the maintainers who reviewed my work, and everyone who downloaded, starred or shared Focal.",
  },
];
