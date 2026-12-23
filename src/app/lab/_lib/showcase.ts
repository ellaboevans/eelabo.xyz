import { create } from "zustand";
import { playgrounds, projects, type Project } from "@/lib/constants/data";

/**
 * The things made alongside the research, shown on boards in the 3D lab's
 * corridor and listed under "Also made here" in the Foyer. Either opens the
 * project's details, the same dialog as the Projects page.
 */
export interface ShowcaseItem {
  id: string;
  project: Project;
  /** Short enough for a board's caption. */
  line: string;
  /** The board's picture, a small copy made for the 3D view (public/images/lab/boards). */
  image?: string;
}

const project = (name: string): Project => {
  const found = projects.find((p) => p.name === name);
  if (!found) throw new Error(`No project named ${name} in data.ts`);
  return found;
};

/** The playground isn't a project in data.ts; it is described here from its tools. */
const playground: Project = {
  title: "Playground: Small Tools",
  name: "Playground",
  summary: "Four small tools to try in the browser.",
  description: `Small tools built for fun and to learn: ${playgrounds
    .map((p) => `${p.name} (${p.description.trim().replace(/\.$/, "")})`)
    .join("; ")}.`,
  link: "/playground",
  stack: [],
  colors: "",
  tag: ["tool", "learning"],
};

export const showcase: ShowcaseItem[] = [
  { id: "focal", project: project("Focal"), line: "Blur everything but your window", image: "/images/lab/boards/focal.jpg" },
  { id: "inkboard", project: project("InkBoard"), line: "A living board of poems", image: "/images/lab/boards/inkboard.jpg" },
  { id: "big-studio", project: project("Big Studio"), line: "A photo studio in the browser", image: "/images/lab/boards/big-studio.jpg" },
  { id: "ark", project: project("Ark"), line: "Back up VS Code in one click", image: "/images/lab/boards/ark.jpg" },
  { id: "playground", project: playground, line: "Four small tools to try" },
];

/**
 * Which item's details are open, from a board or the Foyer's list, and where the
 * dialog renders: inside the open 3D view (a modal dialog, so the page under it is
 * inert), else the page. The place is kept after closing, so the dialog fades out
 * where it was.
 */
export const useShowcase = create<{
  open: string | null;
  container: Element | null;
  setOpen: (id: string | null) => void;
}>()((set) => ({
  open: null,
  container: null,
  setOpen: (open) =>
    set((s) => ({
      open,
      container: open ? (document.querySelector("dialog.lab-3d[open]") ?? document.body) : s.container,
    })),
}));
