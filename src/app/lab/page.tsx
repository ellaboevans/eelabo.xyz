import { Metadata } from "next";
import { createPageMetadata } from "@/lib/seo/metadata";
import { labManifesto, labName } from "@/lib/constants/lab-data";
import { stations } from "./_lib/stations";
import { stationPanels } from "./_components/station-panels";
import LabShell, { LabViewSwitch } from "./_components/lab-shell";

export const metadata: Metadata = createPageMetadata({
  title: "Language Research Lab - Evans Elabo",
  description:
    "Computational linguistics research workbench and evaluation lab investigating orthographic variation, Akan dialect continuum modeling, and NLP benchmarking for West African languages.",
  path: "/lab",
  keywords: [
    "Language Research Lab",
    "Computational Linguistics",
    "NLP",
    "Akan",
    "Twi",
    "Fante",
    "Nzema",
    "Ghanaian Pidgin",
    "Dialect Continuum",
    "Orthographic Variation",
    "Low Resource NLP",
    "Evans Elabo",
  ],
});

const number = (order: number) => String(order).padStart(2, "0");

/**
 * The classic lab: every station on one server-rendered page, in the order the
 * ink line visits them. Each section's id matches the station id, so
 * /lab#continuum opens at that station. LabShell adds the 3D view on top, on
 * devices that can run it; this page stays the server-rendered content underneath.
 */
export default function LabPage() {
  return (
    <LabShell>
      <article className="flex flex-col gap-16">
        <header className="flex flex-col gap-3.5">
          <h1 className="m-0 text-[15px] font-medium">{labName}</h1>
          <p className="m-0 text-(--body)">{labManifesto.subtitle}</p>
          <LabViewSwitch />

          <nav aria-label="Stations">
            <ol className="rows m-0 p-0 list-none">
              {stations.map((station) => (
                <li key={station.id}>
                  <a className="row" href={`#${station.id}`}>
                    <span className="when">{number(station.order)}</span>
                    <div>
                      <b>{station.title}</b>
                      <br />
                      <span className="muted">{station.summary}</span>
                    </div>
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        </header>

        {stations.map((station) => {
          const StationPanel = stationPanels[station.id];
          return (
            <section
              key={station.id}
              id={station.id}
              aria-labelledby={`${station.id}-title`}
              className="flex flex-col gap-4 scroll-mt-8"
            >
              <div className="flex flex-col gap-1">
                <h2
                  id={`${station.id}-title`}
                  className="m-0 text-[15px] font-medium flex items-baseline gap-3"
                >
                  <span
                    className="font-mono text-[13px] font-normal text-(--muted)"
                    aria-hidden="true"
                  >
                    {number(station.order)}
                  </span>
                  {station.title}
                </h2>
                <p className="m-0 text-(--muted)">{station.summary}</p>
              </div>
              <StationPanel />
            </section>
          );
        })}
      </article>
    </LabShell>
  );
}
