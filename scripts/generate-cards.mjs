#!/usr/bin/env node
/**
 * Build-time X Verdict Cards — crisp 1200×675 dark PNGs via SVG → @resvg/resvg-js.
 */
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");
const outDir = join(root, "public", "cards");

mkdirSync(outDir, { recursive: true });

function load(name) {
  return JSON.parse(readFileSync(join(root, "data", name), "utf8"));
}

const authors = new Map(load("authors.json").map((a) => [a.id, a]));
const engines = new Map(load("engines.json").map((e) => [e.id, e]));
const recipes = load("recipes.json");
const runs = load("runs.json");

function escapeXml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function wrapText(text, maxLen = 52) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length > maxLen && cur) {
      lines.push(cur);
      cur = w;
    } else {
      cur = next;
    }
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 3);
}

function fmt(n, digits = 1) {
  if (n == null || Number.isNaN(n)) return "—";
  return Number(n).toFixed(digits);
}

function qualityLabel(run) {
  if (!run) return "UNTESTED";
  const r = run.quality.reasoning_10;
  const c = run.quality.code_10;
  const t = run.quality.cot_10;
  const pass = run.quality.pass ? "PASS" : "FAIL";
  return `${pass}  ${r ?? "—"}/${c ?? "—"}/${t ?? "—"}`;
}

function tierLabel(tier, status) {
  if (status === "resident") return "TIER 1 · RESIDENT";
  if (status === "watchlist") return "TIER 3 · WATCHLIST";
  if (tier === 1) return "TIER 1 · MEASURED";
  if (tier === 2) return "TIER 2";
  return "TIER 3 · CLAIMS";
}

function engineVersionDisplay(engineId, version) {
  const engine = engines.get(engineId);
  const v = engine?.versions.find((x) => x.version === version);
  if (v?.commit_sha) return `${version} (${v.commit_sha})`;
  return version;
}

/** Author · Engine subtitle; collapse when name/handle matches engine (case-insensitive). */
function authorEngineSubtitle(author, engineName) {
  const enginePart = (engineName || "").trim();
  const authorPart = (author?.handle || author?.name || "").trim();
  const norm = (s) => String(s).replace(/^@/, "").trim().toLowerCase();
  const authorTokens = [author?.handle, author?.name].filter(Boolean);
  const engineMatchesAuthor =
    Boolean(enginePart) && authorTokens.some((t) => norm(t) === norm(enginePart));
  if (engineMatchesAuthor) {
    return authorPart || enginePart;
  }
  if (authorPart && enginePart) return `${authorPart} · ${enginePart}`;
  return authorPart || enginePart;
}

function renderSvg({
  kicker,
  title,
  author,
  versions,
  badge,
  stats,
  footer = "metaspan.github.io/sparkladder",
}) {
  const titleLines = wrapText(title, 48);
  const titleSvg = titleLines
    .map(
      (line, i) =>
        `<text x="64" y="${168 + i * 42}" fill="#F4F7FB" font-family="ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif" font-size="34" font-weight="700">${escapeXml(line)}</text>`
    )
    .join("\n");

  const statBlocks = stats
    .map((s, i) => {
      const x = 64 + i * 280;
      return `
      <text x="${x}" y="430" fill="#7B8A9A" font-family="ui-sans-serif, system-ui, sans-serif" font-size="16" letter-spacing="1.5">${escapeXml(s.label)}</text>
      <text x="${x}" y="478" fill="#E8EEF5" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="36" font-weight="700">${escapeXml(s.value)}</text>
      <text x="${x}" y="508" fill="#9AA8B6" font-family="ui-sans-serif, system-ui, sans-serif" font-size="15">${escapeXml(s.sub ?? "")}</text>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg width="1200" height="675" viewBox="0 0 1200 675" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0B1219"/>
      <stop offset="55%" stop-color="#101A24"/>
      <stop offset="100%" stop-color="#0E1620"/>
    </linearGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#3DDC97"/>
      <stop offset="100%" stop-color="#2BB8A8"/>
    </linearGradient>
    <linearGradient id="grid" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#1A2A38" stop-opacity="0.35"/>
      <stop offset="100%" stop-color="#1A2A38" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="675" fill="url(#bg)"/>
  <rect x="0" y="0" width="1200" height="4" fill="url(#accent)"/>
  <path d="M0 120 H1200" stroke="#1C2A38" stroke-width="1"/>
  <rect x="64" y="36" width="14" height="14" fill="#3DDC97"/>
  <text x="90" y="49" fill="#3DDC97" font-family="ui-sans-serif, system-ui, sans-serif" font-size="20" font-weight="700" letter-spacing="3">SPARKLADDER</text>
  <text x="280" y="49" fill="#7B8A9A" font-family="ui-sans-serif, system-ui, sans-serif" font-size="16">${escapeXml(kicker)}</text>
  <rect x="900" y="28" width="236" height="34" rx="4" fill="#15202B" stroke="#2A3B4C"/>
  <text x="1018" y="50" text-anchor="middle" fill="#C5D2DE" font-family="ui-sans-serif, system-ui, sans-serif" font-size="14" font-weight="600">${escapeXml(badge)}</text>
  ${titleSvg}
  <text x="64" y="${168 + titleLines.length * 42 + 12}" fill="#A8B6C4" font-family="ui-sans-serif, system-ui, sans-serif" font-size="20">${escapeXml(author)}</text>
  <text x="64" y="${168 + titleLines.length * 42 + 44}" fill="#6F8192" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="16">${escapeXml(versions)}</text>
  <rect x="64" y="360" width="1072" height="1" fill="#1C2A38"/>
  ${statBlocks}
  <rect x="0" y="620" width="1200" height="55" fill="#0A1016"/>
  <text x="64" y="653" fill="#6F8192" font-family="ui-sans-serif, system-ui, sans-serif" font-size="16">NVIDIA DGX Spark GB10 · 128 GB unified memory</text>
  <text x="1136" y="653" text-anchor="end" fill="#3DDC97" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="16">${escapeXml(footer)}</text>
</svg>`;
}

function pngFromSvg(svg) {
  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: 1200 },
    background: "#0B1219",
  });
  return resvg.render().asPng();
}

function writeCard(name, svg) {
  const png = pngFromSvg(svg);
  const path = join(outDir, `${name}.png`);
  writeFileSync(path, png);
  console.log(`  wrote cards/${name}.png (${png.length} bytes)`);
}

const primaryRuns = new Map();
for (const run of runs) {
  if (run.is_primary) primaryRuns.set(run.recipe_id, run);
}

// Home / site card
writeCard(
  "site",
  renderSvg({
    kicker: "DAILY LEADERBOARD",
    title: "Quality-gated DGX Spark LLM serving recipes",
    author: "Verified measured runs · Author claims separated",
    versions: "model · engine · recipe versions pinned to upstream",
    badge: "PHASE 1",
    stats: [
      { label: "HARDWARE", value: "GB10", sub: "128 GB unified" },
      { label: "GATE", value: "3-TIER", sub: "Quality first" },
      { label: "RECIPES", value: String(recipes.length), sub: "seed catalog" },
      { label: "RUNS", value: String(runs.length), sub: "verified" },
    ],
  })
);

for (const recipe of recipes) {
  const author = authors.get(recipe.author_id);
  const run = primaryRuns.get(recipe.id);
  const engVer = engineVersionDisplay(recipe.engine_id, recipe.engine_version);
  const stats = [
    {
      label: "QUALITY",
      value: qualityLabel(run),
      sub: run?.quality.gsm8k_pct != null ? `GSM8K ${run.quality.gsm8k_pct}%` : "R / Code / CoT",
    },
    {
      label: "1-STREAM",
      value: run ? `${fmt(run.throughput.prose_1_tps)} / ${fmt(run.throughput.code_1_tps)}` : "—",
      sub: "prose / code tok/s",
    },
    {
      label: "MEMORY",
      value: run?.memory.peak_gib != null ? `${fmt(run.memory.peak_gib)} GiB` : "—",
      sub:
        run?.memory.headroom_128g_gib != null
          ? `${fmt(run.memory.headroom_128g_gib)} GiB headroom`
          : "peak on 128 GB",
    },
  ];

  const engine = engines.get(recipe.engine_id);
  writeCard(
    recipe.id,
    renderSvg({
      kicker: "VERDICT CARD",
      title: recipe.title,
      author: authorEngineSubtitle(author, engine?.name ?? recipe.engine_id),
      versions: `recipe ${recipe.version} · engine ${engVer} · model ${recipe.model_version}`,
      badge: tierLabel(recipe.editorial.tier, recipe.editorial.status),
      stats,
    })
  );
}

console.log(`✓ Generated ${1 + recipes.length} verdict cards → public/cards/`);
