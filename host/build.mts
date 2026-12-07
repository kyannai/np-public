import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

// Only these encrypted publications and our own password form may enter dist.
// Read the public KDF parameters from each publisher shell for password rotations.
const reports: Record<string, string[]> = {
  index: ["index.enc"],
  dashboard: ["dashboard_analysis.enc", "dashboard_cases.enc"],
  facilities: ["facilities.enc"],
  eform: ["eform.enc"],
  eform_ev: ["eform_ev.enc"],
  eform_bicycle: ["eform_bicycle.enc"],
  mindmap: ["mindmap.enc"],
};

const login = readFileSync(new URL("./login.html", import.meta.url), "utf8");
const output = new URL("../dist/", import.meta.url);
rmSync(output, { recursive: true, force: true });
mkdirSync(output);
const token = process.env.MAPBOX_PUBLIC_TOKEN?.trim();
if (!token || !/^pk\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) {
  throw new Error("Set MAPBOX_PUBLIC_TOKEN to a public Mapbox token before building");
}
const assets = {
  "host/estate.css": "estate.css",
  "host/estate.webp": "estate.webp",
  "node_modules/mapbox-gl/dist/mapbox-gl.js": "mapbox-gl.js",
  "node_modules/mapbox-gl/dist/mapbox-gl.css": "mapbox-gl.css",
  "node_modules/@fontsource/hedvig-letters-serif/files/hedvig-letters-serif-latin-400-normal.woff2": "hedvig.woff2",
  "node_modules/@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2": "dm-sans.woff2",
};
for (const [source, filename] of Object.entries(assets)) copyFileSync(source, new URL(filename, output));
const revision = process.env.NP_PUBLIC_REVISION || process.env.VERCEL_GIT_COMMIT_SHA;
if (revision && /^[a-f0-9]{40}$/.test(revision)) {
  writeFileSync(new URL("release.json", output), JSON.stringify({ revision }));
}
for (const [page, files] of Object.entries(reports)) {
  const shell = readFileSync(`${page}.html`, "utf8");
  const parameters = /const SALT_HEX = "((?:[a-f0-9]{2})+)", ITERS = (\d+),/i.exec(shell);
  if (!parameters || !files.every(file => shell.includes(`"${file}"`))) {
    throw new Error(`Unrecognized encryption metadata for ${page}`);
  }
  for (const file of files) {
    const bytes = readFileSync(file);
    if (bytes.length <= 28) throw new Error(`Incomplete encrypted payload: ${file}`);
    writeFileSync(new URL(file, output), bytes);
  }
  const html = login.replace("__SALT__", parameters[1]).replace("__ITERATIONS__", parameters[2])
    .replace("__REPORT__", files[0]).replace("__CASES__", files[1] ?? "").replace("__MAP_TOKEN__", token);
  writeFileSync(new URL(`${page}.html`, output), html);
}
