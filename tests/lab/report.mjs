// Prints the tables in docs/lab from the evidence the suite wrote.
//   npm run test:lab && node tests/lab/report.mjs
// Each test records what it measured in test-results/lab-evidence/<topic>/<project>--<key>.json.
import fs from "node:fs";
import path from "node:path";

const ROOT = path.join("test-results", "lab-evidence");
const PROJECTS = ["chromium", "firefox", "webkit", "android", "iphone", "ipad"];

function read(topic, project, key) {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, topic, `${project}--${key}.json`), "utf8"));
  } catch {
    return null;
  }
}
const cell = (value) => (value === null || value === undefined ? "not reported" : String(value));
function table(head, rows) {
  const line = (cells) => `| ${cells.join(" | ")} |`;
  return [line(head), line(head.map(() => "---")), ...rows.map(line)].join("\n");
}
const section = (title, body) => console.log(`\n### ${title}\n\n${body}\n`);

/* ---- axe ---- */
{
  const views = ["classic", "tour", "walk", "preview", "switching"];
  const rows = PROJECTS.map((p) => [
    p,
    ...views.map((v) => {
      const d = read("axe", p, v);
      return d ? `${d.violations.length} violations in ${d.scans} scans` : "not run";
    }),
  ]);
  section("axe: violations", table(["Project", "Classic", "Tour", "Walk", "VR Preview", "While switching"], rows));
  const all = PROJECTS.flatMap((p) => views.map((v) => read("axe", p, v))).filter(Boolean);
  console.log(`Totals: ${all.reduce((n, d) => n + d.scans, 0)} scans, ${all.reduce((n, d) => n + d.passes, 0)} rule checks passed, ${all.reduce((n, d) => n + d.violations.length, 0)} violations.`);
}

/* ---- target size ---- */
{
  const views = ["classic", "tour", "walk", "preview"];
  const rows = PROJECTS.map((p) => {
    const first = views.map((v) => read("targets", p, v)).find(Boolean);
    return [
      p,
      first ? `${first.min} px` : "not run",
      ...views.map((v) => {
        const d = read("targets", p, v);
        return d ? `${d.small.length} too small of ${d.measured}` : "not run";
      }),
    ];
  });
  section("Target size", table(["Project", "Minimum", "Classic", "Tour", "Walk", "VR Preview"], rows));
  const inline = new Set();
  for (const p of PROJECTS) for (const v of views) (read("targets", p, v)?.inline ?? []).forEach((t) => inline.add(t.replace(/^\S+ /, "").replace(/ [\d.]+×[\d.]+$/, "")));
  console.log(`Inline exceptions (links in a sentence): ${Array.from(inline).join("; ") || "none"}`);
}

/* ---- keyboard ---- */
{
  const tests = [
    ["K1-classic", "K1 Classic tab stops", (d) => `${d.stops} stops`],
    ["K2-tour", "K2 Tour", (d) => `${Object.values(d.stops).reduce((a, b) => a + b, 0)} stops (${d.layout})`],
    ["K2-walk", "K2 Walk", (d) => `${Object.values(d.stops).reduce((a, b) => a + b, 0)} stops`],
    ["K2-preview", "K2 VR Preview", (d) => `${Object.values(d.stops).reduce((a, b) => a + b, 0)} stops`],
    ["K3-stations", "K3 stations", (d) => `${d.log.length} moves`],
    ["K4-controls-classic", "K4 controls, Classic", (d) => `${d.controls} controls`],
    ["K4-controls-tour", "K4 controls, Tour", (d) => `${d.controls} controls`],
    ["K5-modes", "K5 modes, Esc", () => "pass"],
    ["K6-walk", "K6 Walk", () => "pass"],
    ["K7-preview", "K7 VR Preview", () => "pass"],
  ];
  const rows = tests.map(([key, name, show]) => [
    name,
    ...PROJECTS.map((p) => {
      const d = read("keyboard", p, key);
      if (!d) return "not run";
      return d.problems.length ? `${d.problems.length} problems` : show(d);
    }),
  ]);
  section("Keyboard script: stops checked, problems found", table(["Test", ...PROJECTS], rows));
}

/* ---- devices ---- */
{
  const rows = PROJECTS.map((p) => {
    const d = read("devices", p, "D1-start");
    if (!d) return [p, "not run", "", "", "", "", ""];
    return [p, `${d.viewport.width}×${d.viewport.height}`, d.layout, d.switcher, d.modes.join(", "), d.tier, d.renderer.replace(/ANGLE \((\w+), /, "$1 ").slice(0, 46)];
  });
  section("What each device gets", table(["Project", "Viewport", "Layout", "Switcher", "Views offered", "Tier", "Graphics"], rows));
  const checks = [
    ["D2-tour", "D2 Tour: all 8 stations"],
    ["D2-walk", "D2 Walk: all 8 stations"],
    ["D2-preview", "D2 VR Preview: all 8 stations"],
    ["D3-reflow", "D3 reflow at 320 px"],
    ["D4-zoom", "D4 zoom"],
    ["D5-no-webgl", "D5 no WebGL2"],
    ["D6-context-lost", "D6 lost context"],
    ["D7-reduce-motion", "D7 Reduce Motion"],
    ["D8-state", "D8 state kept"],
    ["D9-look-buttons", "D9 look buttons"],
    ["D10-pause", "D10 stop motion"],
  ];
  section("Device checks", table(["Check", ...PROJECTS], checks.map(([key, name]) => [name, ...PROJECTS.map((p) => (read("devices", p, key) ? "pass" : "not run"))])));
}

/* ---- performance ---- */
{
  const rows = PROJECTS.map((p) => {
    const d = read("perf", p, "P1-download");
    return d ? [p, d.gzipKb.classic, d.gzipKb.tourAdds, d.gzipKb.walkAdds, d.gzipKb.previewAdds, d.gzipKb.everything, d.otherSites.length ? d.otherSites.join(", ") : "none"] : [p, "not run", "", "", "", "", ""];
  });
  section("JavaScript downloaded (kB, gzip)", table(["Project", "Classic", "Tour adds", "Walk adds", "VR Preview adds", "Everything", "Other sites contacted"], rows));

  const load = PROJECTS.map((p) => {
    const d = read("perf", p, "P2-classic-load");
    return d ? [p, cell(d.ttfbMs), cell(d.fcpMs), cell(d.lcpMs), cell(d.cls), cell(d.longTasks), cell(d.blockedMs)] : [p, "not run", "", "", "", "", ""];
  });
  section("Classic page load (ms)", table(["Project", "TTFB", "FCP", "LCP", "CLS", "Long tasks", "Blocked"], load));

  for (const view of ["tour", "walk", "preview"]) {
    const ids = ["foyer", "continuum", "token-tax", "orthography", "lexicon", "findings", "archive", "horizon"];
    const rows = PROJECTS.map((p) => {
      const d = read("perf", p, `P3-${view}`);
      return d ? [p, d.tier, ...ids.map((id) => `${d.stations[id].drawCalls} / ${(d.stations[id].triangles / 1000).toFixed(1)}k`)] : [p, "not run", ...ids.map(() => "")];
    });
    section(`${view}: draw calls / triangles per frame`, table(["Project", "Tier", ...ids], rows));
  }
  const leaks = PROJECTS.map((p) => {
    const d = read("perf", p, "P4-leaks");
    if (!d) return [p, "not run", "", "", ""];
    const last = d.laps[d.laps.length - 1];
    return [p, d.laps.map((l) => l.geometries).join(", "), d.laps.map((l) => l.textures).join(", "), last.heapMb === null ? "not reported" : d.laps.map((l) => l.heapMb).join(", "), String(last.canvases)];
  });
  section("Leak check: after each of six laps through every view", table(["Project", "Geometries on the GPU", "Textures", "JS heap (MB)", "Canvases"], leaks));
}
