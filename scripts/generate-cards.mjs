#!/usr/bin/env node
/**
 * Build-time X Verdict Cards — crisp 1200×675 dark bottle-green + lemon PNGs via SVG → @resvg/resvg-js.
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
const benchmarks = new Map(load("benchmarks.json").map((b) => [b.id, b]));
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

/**
 * Recognized suites that can stand in for the 10-item reasoning/code/CoT gate
 * when a run's gate scores were never measured (mirrors src/lib/data.ts).
 */
const GATE_FALLBACK_SUITES = ["mmlu-5shot"];

function gateFallbackMeasurement(run) {
  if (!run?.measurements?.length) return null;
  const q = run.quality;
  if (q.reasoning_10 != null || q.code_10 != null || q.cot_10 != null) return null;
  for (const id of GATE_FALLBACK_SUITES) {
    const list = run.measurements.filter(
      (m) => m.benchmark_id === id && m.provenance === "validated"
    );
    if (!list.length) continue;
    return list.find((m) => m.subset == null || m.subset === "") ?? list[0];
  }
  return null;
}

function fmtMeasurement(m) {
  const suite = benchmarks.get(m.benchmark_id);
  const unit = m.unit ?? suite?.unit ?? "";
  if (unit === "%") return `${m.score}%`;
  if (unit === "/10" || unit === "/12") {
    return `${m.score}/${m.max_score ?? suite?.scale_max ?? (unit === "/10" ? 10 : 12)}`;
  }
  if (m.max_score != null) return `${m.score}/${m.max_score}`;
  return String(m.score);
}

function gateShortName(m) {
  const name = benchmarks.get(m.benchmark_id)?.name ?? m.benchmark_id;
  return name.replace(/\s*\(.*\)$/, "");
}

function gateSubLabel(m) {
  const name = benchmarks.get(m.benchmark_id)?.name ?? m.benchmark_id;
  return m.subset ? `${name} · ${m.subset} subset` : `${name} · no 10-item gate`;
}

function qualityLabel(run) {
  if (!run) return "UNTESTED";
  const r = run.quality.reasoning_10;
  const c = run.quality.code_10;
  const t = run.quality.cot_10;
  const pass = run.quality.pass ? "PASS" : "FAIL";
  if (r == null && c == null && t == null) {
    const fb = gateFallbackMeasurement(run);
    if (fb) return `${pass}  ${gateShortName(fb)} ${fmtMeasurement(fb)}`;
  }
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

/** Lemon silhouette paths in a 24×24 box, translated to (x,y). */
function lemonPaths(x, y, s = 1) {
  const t = (d) =>
    d.replace(/[\d.]+/g, (n, offset, str) => {
      // Only translate absolute coords that follow M/C/Q commands — keep simple: scale whole path via transform
      return n;
    });
  void t;
  const body =
    "M12 3.2C9.6 3.2 7.5 4.6 6.2 6.8 4.6 9.5 4.2 12.8 5.6 15.6c1.1 2.2 3.1 3.7 5.4 4.1.3.1.7.1 1 .1s.7 0 1-.1c2.3-.4 4.3-1.9 5.4-4.1 1.4-2.8 1-6.1-.6-8.8C16.5 4.6 14.4 3.2 12 3.2Z";
  const leaf = "M12 2.2C12 2.2 10.4 4.2 12 5.8C13.6 4.2 12 2.2 12 2.2Z";
  const shine =
    "M9.2 8.2C10.1 7.1 11.2 6.5 12.4 6.3C11.2 7.6 10.2 9.2 9.8 11.1C9.2 10.1 9 9.1 9.2 8.2Z";
  return { body, leaf, shine, transform: `translate(${x} ${y}) scale(${s})` };
}

function lemonIcon(x, y, kind, scale = 1) {
  const { body, leaf, shine, transform } = lemonPaths(x, y, scale);
  if (kind === "empty") {
    return `<g transform="${transform}">
      <path d="${body}" fill="none" stroke="#194536" stroke-width="1.5"/>
      <path d="${leaf}" fill="none" stroke="#194536" stroke-width="1.2"/>
    </g>`;
  }
  if (kind === "half") {
    const id = `h${Math.abs(Math.round(x * 10 + y))}`;
    return `<g transform="${transform}">
      <defs><clipPath id="${id}"><rect x="0" y="0" width="12" height="24"/></clipPath></defs>
      <path d="${body}" fill="none" stroke="#194536" stroke-width="1.4"/>
      <path d="${leaf}" fill="none" stroke="#194536" stroke-width="1.1"/>
      <g clip-path="url(#${id})">
        <path d="${body}" fill="#facc15"/>
        <path d="${shine}" fill="#fde047" opacity="0.45"/>
        <path d="${leaf}" fill="#194536"/>
      </g>
    </g>`;
  }
  return `<g transform="${transform}">
    <path d="${body}" fill="#facc15"/>
    <path d="${shine}" fill="#fde047" opacity="0.55"/>
    <path d="${leaf}" fill="#194536"/>
  </g>`;
}

function lemonRowSvg(rating, x, y, unratedLabel = "Unrated") {
  if (rating == null || Number.isNaN(rating)) {
    const icons = Array.from({ length: 5 }, (_, i) => lemonIcon(x + i * 28, y, "empty")).join("");
    return `${icons}<text x="${x + 150}" y="${y + 18}" fill="#6f8f80" font-family="ui-sans-serif, system-ui, sans-serif" font-size="16">${escapeXml(unratedLabel)}</text>`;
  }
  const clamped = Math.max(0, Math.min(5, rating));
  const halves = Math.round(clamped * 2);
  const icons = Array.from({ length: 5 }, (_, i) => {
    const filled = halves - i * 2;
    const kind = filled >= 2 ? "full" : filled === 1 ? "half" : "empty";
    return lemonIcon(x + i * 28, y, kind);
  }).join("");
  return `${icons}<text x="${x + 150}" y="${y + 18}" fill="#fde047" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="18" font-weight="700">${clamped.toFixed(1)} lemons</text>`;
}

const HARDWARE_PROFILE_LABELS = {
  "dgx-spark-gb10-128gb": "NVIDIA DGX Spark GB10 · 128 GB unified memory",
  remote: "Remote endpoint · hardware not stated",
  "gb300-tp4": "NVIDIA GB300 · TP4",
  unknown: "Hardware not stated",
};

function renderSvg({
  kicker,
  title,
  author,
  versions,
  quant = null,
  badge,
  stats,
  rating = null,
  unratedLabel = "Unrated",
  footer = "metaspan.github.io/llemon",
  hardware = HARDWARE_PROFILE_LABELS["dgx-spark-gb10-128gb"],
}) {
  const titleLines = wrapText(title, 48);
  const titleBottom = 168 + titleLines.length * 42;
  const titleSvg = titleLines
    .map(
      (line, i) =>
        `<text x="64" y="${168 + i * 42}" fill="#f3f7f4" font-family="ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif" font-size="34" font-weight="700">${escapeXml(line)}</text>`
    )
    .join("\n");

  const quantY = titleBottom + 10;
  const quantSvg = quant
    ? (() => {
        const q = String(quant);
        const tw = Math.min(520, Math.max(120, q.length * 9.2 + 28));
        return `
  <rect x="64" y="${quantY}" width="${tw}" height="30" rx="4" fill="rgba(250,204,21,0.12)" stroke="rgba(250,204,21,0.5)"/>
  <text x="78" y="${quantY + 20}" fill="#fde047" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="15" font-weight="700">${escapeXml(q)}</text>`;
      })()
    : "";
  const lemonY = quant ? quantY + 42 : titleBottom + 18;
  const metaY = lemonY + 40;
  const versionsY = metaY + 32;

  const statStep = stats.length > 3 ? (1200 - 64 - 64) / stats.length : 280;
  const statBlocks = stats
    .map((s, i) => {
      const sx = 64 + i * statStep;
      return `
      <text x="${sx}" y="430" fill="#6f8f80" font-family="ui-sans-serif, system-ui, sans-serif" font-size="16" letter-spacing="1.5">${escapeXml(s.label)}</text>
      <text x="${sx}" y="478" fill="#f3f7f4" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="36" font-weight="700">${escapeXml(s.value)}</text>
      <text x="${sx}" y="508" fill="#9cb7aa" font-family="ui-sans-serif, system-ui, sans-serif" font-size="15">${escapeXml(s.sub ?? "")}</text>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg width="1200" height="675" viewBox="0 0 1200 675" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#061a14"/>
      <stop offset="55%" stop-color="#0b261d"/>
      <stop offset="100%" stop-color="#0f3025"/>
    </linearGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#facc15"/>
      <stop offset="100%" stop-color="#fde047"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="675" fill="url(#bg)"/>
  <rect x="0" y="0" width="1200" height="4" fill="url(#accent)"/>
  <path d="M0 120 H1200" stroke="#194536" stroke-width="1"/>
  <g transform="translate(58 28) scale(1.1)">
    <path d="M12 3.2C9.6 3.2 7.5 4.6 6.2 6.8 4.6 9.5 4.2 12.8 5.6 15.6c1.1 2.2 3.1 3.7 5.4 4.1.3.1.7.1 1 .1s.7 0 1-.1c2.3-.4 4.3-1.9 5.4-4.1 1.4-2.8 1-6.1-.6-8.8C16.5 4.6 14.4 3.2 12 3.2Z" fill="#facc15"/>
    <path d="M12 2.2C12 2.2 10.4 4.2 12 5.8C13.6 4.2 12 2.2 12 2.2Z" fill="#194536"/>
  </g>
  <text x="90" y="49" fill="#facc15" font-family="ui-sans-serif, system-ui, sans-serif" font-size="20" font-weight="700" letter-spacing="3">LLEMON</text>
  <text x="220" y="49" fill="#9cb7aa" font-family="ui-sans-serif, system-ui, sans-serif" font-size="16">${escapeXml(kicker)}</text>
  <rect x="900" y="28" width="236" height="34" rx="4" fill="#0f3025" stroke="#194536"/>
  <text x="1018" y="50" text-anchor="middle" fill="#f3f7f4" font-family="ui-sans-serif, system-ui, sans-serif" font-size="14" font-weight="600">${escapeXml(badge)}</text>
  ${titleSvg}
  ${quantSvg}
  ${lemonRowSvg(rating, 64, lemonY, unratedLabel)}
  <text x="64" y="${metaY + 18}" fill="#9cb7aa" font-family="ui-sans-serif, system-ui, sans-serif" font-size="20">${escapeXml(author)}</text>
  <text x="64" y="${versionsY + 10}" fill="#6f8f80" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="16">${escapeXml(versions)}</text>
  <rect x="64" y="360" width="1072" height="1" fill="#194536"/>
  ${statBlocks}
  <rect x="0" y="620" width="1200" height="55" fill="#04140f"/>
  <text x="64" y="653" fill="#6f8f80" font-family="ui-sans-serif, system-ui, sans-serif" font-size="16">${escapeXml(hardware)}</text>
  <text x="1136" y="653" text-anchor="end" fill="#facc15" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="16">${escapeXml(footer)}</text>
</svg>`;
}

function pngFromSvg(svg) {
  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: 1200 },
    background: "#061a14",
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
const profilesByRecipe = new Map();
for (const run of runs) {
  if (run.is_primary) primaryRuns.set(run.recipe_id, run);
  if (!profilesByRecipe.has(run.recipe_id)) profilesByRecipe.set(run.recipe_id, new Set());
  profilesByRecipe.get(run.recipe_id).add(run.hardware_profile);
}

// Hardware for a card: the primary run's profile, or — for recipes without a
// primary run — the single profile shared by its runs. Spark remains the
// default only for recipes with no runs (or mixed profiles).
function cardHardwareProfile(recipeId, run) {
  if (run) return run.hardware_profile;
  const profiles = [...(profilesByRecipe.get(recipeId) ?? [])];
  return profiles.length === 1 ? profiles[0] : "dgx-spark-gb10-128gb";
}

writeCard(
  "site",
  renderSvg({
    kicker: "DAILY LEADERBOARD",
    title: "Quality-gated DGX Spark LLM serving recipes",
    author: "Verified measured runs · Author claims separated",
    versions: "model · engine · recipe versions pinned to upstream",
    badge: "PHASE 1",
    rating: 4.5,
    stats: [
      { label: "HARDWARE", value: "GB10", sub: "128 GB unified" },
      { label: "GATE", value: "3-TIER", sub: "Quality first" },
      { label: "RECIPES", value: String(recipes.length), sub: "seed catalog" },
      { label: "RUNS", value: String(runs.length), sub: "verified" },
    ],
  })
);

function realmarkStat(recipeId) {
  const withScore = runs.filter(
    (r) =>
      r.recipe_id === recipeId &&
      r.realmark &&
      r.measurements.some((m) => m.benchmark_id === "realmark-ripal" && m.score != null),
  );
  const run = withScore.find((r) => r.is_primary) ?? withScore[0] ?? null;
  if (!run) return null;
  const m = run.measurements.find((x) => x.benchmark_id === "realmark-ripal");
  const grade = m.notes?.match(/grade ([A-Za-z+−-]+)/)?.[1];
  const status = run.realmark.status;
  const sub =
    status === "provisional_partial"
      ? `provisional (${run.realmark.tasks_completed}/${run.realmark.tasks_total} partial)`
      : status === "aborted"
        ? "aborted — no score"
        : (run.realmark.harness_version ?? "RealMark");
  return {
    label: "REALMARK",
    value: `${fmt(m.score)}${grade ? ` · ${grade}` : ""}`,
    sub,
  };
}

for (const recipe of recipes) {
  const author = authors.get(recipe.author_id);
  const run = primaryRuns.get(recipe.id);
  const hardwareProfile = cardHardwareProfile(recipe.id, run);
  const engVer = engineVersionDisplay(recipe.engine_id, recipe.engine_version);
  const engine = engines.get(recipe.engine_id);
  const gateFb = gateFallbackMeasurement(run);
  const stats = [
    {
      label: "QUALITY",
      value: qualityLabel(run),
      sub: gateFb
        ? gateSubLabel(gateFb)
        : run?.quality.gsm8k_pct != null
          ? `GSM8K ${run.quality.gsm8k_pct}%`
          : "R / Code / CoT",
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
  const rmStat = realmarkStat(recipe.id);
  if (rmStat) stats.push(rmStat);

  writeCard(
    recipe.id,
    renderSvg({
      kicker: "VERDICT CARD",
      title: recipe.title,
      author: authorEngineSubtitle(author, engine?.name ?? recipe.engine_id),
      versions: `recipe ${recipe.version} · engine ${engVer} · model ${recipe.model_version}`,
      quant: recipe.quant_label ?? null,
      badge: tierLabel(recipe.editorial.tier, recipe.editorial.status),
      rating: recipe.editorial.rating_lemons,
      unratedLabel: recipe.editorial.status === "watchlist" ? "Unrated · Watchlist" : "Unrated",
      stats,
      ...(hardwareProfile === "dgx-spark-gb10-128gb"
        ? {}
        : { hardware: HARDWARE_PROFILE_LABELS[hardwareProfile] }),
    })
  );
}

console.log(`✓ Generated ${1 + recipes.length} verdict cards → public/cards/`);
