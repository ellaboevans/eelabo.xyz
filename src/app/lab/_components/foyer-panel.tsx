import { labManifesto } from "@/lib/constants/lab-data";
import StartTour from "./start-tour";
import { MadeHere } from "./made-here";
import { Panel, Block } from "./ui";

/** Station 1: the lab's mission, its focus areas, and the way into the tour. */
export default function FoyerPanel() {
  return (
    <Panel>
      <p className="m-0">
        {labManifesto.subtitle} Directed by {labManifesto.researcher}.
      </p>

      <Block title="Focus areas">
        <ul className="m-0 p-0 list-none grid gap-x-6 gap-y-4 @md:grid-cols-2">
          {labManifesto.focusAreas.map((area) => (
            <li key={area.title} className="flex flex-col gap-1">
              <span className="font-medium text-(--foreground)">{area.title}</span>
              <span className="text-[13px] leading-[1.6]">{area.description}</span>
            </li>
          ))}
        </ul>
      </Block>

      <StartTour />

      <MadeHere />
    </Panel>
  );
}
