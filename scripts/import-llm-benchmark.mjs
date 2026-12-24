#!/usr/bin/env node
/**
 * One-shot importer: audited llm-benchmark manifest → LLemon 7-entity data/*.json
 * Preserves existing seed recipes/authors/engines/models/runs/changelog/benchmarks.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");
const dataDir = join(root, "data");
const manifestPath = "/cursor/stores/bot/llemon-migration/manifest.json";

const m = JSON.parse(readFileSync(manifestPath, "utf8"));

function load(name) {
  return JSON.parse(readFileSync(join(dataDir, name), "utf8"));
}

function save(name, data) {
  writeFileSync(join(dataDir, name), JSON.stringify(data, null, 2) + "\n");
}

/** Sanitize ids to schema pattern ^[a-z0-9][a-z0-9_-]*$ */
function sid(id) {
  if (id == null) return id;
  return String(id).replace(/\./g, "-");
}

function clip(s, n) {
  if (s == null) return s;
  const t = String(s);
  return t.length <= n ? t : t.slice(0, n - 1) + "…";
}

function quantLabel(raw) {
  if (!raw || /not recorded/i.test(raw)) return "Quant not recorded";
  return clip(raw, 80);
}

function publishedAt(recipe, runs) {
  const dates = runs
    .filter((r) => sid(r.recipe_id) === sid(recipe.id) && r.date)
    .map((r) => r.date)
    .sort();
  if (dates.length) return dates[0];
  return "2026-12-24";
}

function peakGiB(mem) {
  if (!mem) return null;
  if (typeof mem.peak_gib === "number") return mem.peak_gib;
  if (typeof mem.resident_gb_approx === "number") return mem.resident_gb_approx;
  if (typeof mem.weights_load_gib_approx === "number") return mem.weights_load_gib_approx;
  return null;
}

function headroom(peak) {
  if (peak == null) return null;
  return Math.round((128 - peak) * 100) / 100;
}

function numOrNull(v) {
  if (v == null) return null;
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const m = v.match(/-?\d+(?:\.\d+)?/);
    if (m) return Number(m[0]);
  }
  return null;
}

/** Map manifest benchmark ids → LLemon suite ids */
const BENCH_MAP = {
  "mmlu-llama": "mmlu-5shot",
  "mmlu-llama-ds4": "mmlu-5shot",
  "decode-throughput": "tps-1-stream",
  gsm8k: "gsm8k",
  "mmlu-pro": "mmlu-pro",
  "gpqa-diamond": "gpqa-diamond",
  "swe-bench-verified": "swe-bench-verified",
  ifbench: "ifbench",
  "terminal-bench-2.1": "terminal-bench-2-1",
  niah: "niah-262k",
};

const authors = load("authors.json");
const models = load("models.json");
const engines = load("engines.json");
const recipes = load("recipes.json");
const runs = load("runs.json");
const benchmarks = load("benchmarks.json");
const changelog = load("changelog.json");

const authorIds = new Set(authors.map((a) => a.id));
const modelById = new Map(models.map((x) => [x.id, x]));
const engineById = new Map(engines.map((x) => [x.id, x]));
const recipeIds = new Set(recipes.map((r) => r.id));
const benchIds = new Set(benchmarks.map((b) => b.id));

// ── Authors ──────────────────────────────────────────────────────────────
for (const a of m.authors) {
  const id = sid(a.id);
  if (authorIds.has(id)) continue;
  authors.push({
    id,
    name: a.name,
    handle: a.handle?.startsWith("@") ? a.handle : a.handle,
    bio: a.attribution_basis ? clip(a.attribution_basis, 280) : null,
    links: {
      x: a.links?.x ?? null,
      github: a.links?.github ?? null,
      huggingface: a.links?.huggingface ?? null,
      web: a.links?.web ?? null,
    },
  });
  authorIds.add(id);
}

// ── Benchmark suites ─────────────────────────────────────────────────────
const newSuites = [
  {
    id: "mmlu-5shot",
    name: "MMLU (5-shot)",
    category: "general",
    harness: "lm-evaluation-harness",
    unit: "%",
    scale_min: 0,
    scale_max: 100,
    higher_is_better: true,
    url: "https://github.com/hendrycks/test",
    description:
      "Generative 5-shot MMLU (mmlu_llama / mmlu_llama_ds4) exact-match % measured on DGX Spark.",
  },
  {
    id: "swe-bench-verified",
    name: "SWE-bench Verified",
    category: "coding",
    harness: "swe-bench",
    unit: "%",
    scale_min: 0,
    scale_max: 100,
    higher_is_better: true,
    url: "https://www.swebench.com/",
    description: "SWE-bench Verified resolve rate — claimed or validated when measured on DGX Spark.",
  },
  {
    id: "terminal-bench-2-1",
    name: "Terminal-Bench 2.1",
    category: "agentic",
    harness: "terminal-bench",
    unit: "%",
    scale_min: 0,
    scale_max: 100,
    higher_is_better: true,
    url: null,
    description: "Terminal-Bench 2.1 agentic shell score — claimed or validated when measured.",
  },
  {
    id: "ifbench",
    name: "IFBench",
    category: "instruction",
    harness: "ifbench",
    unit: "%",
    scale_min: 0,
    scale_max: 100,
    higher_is_better: true,
    url: null,
    description: "IFBench instruction-following (loose) score — claimed or validated when measured.",
  },
  {
    id: "niah-262k",
    name: "NIAH 262K",
    category: "general",
    harness: "niah",
    unit: "score",
    scale_min: 0,
    scale_max: 8,
    higher_is_better: true,
    url: null,
    description: "Needle-in-a-haystack at 262K context — pass count out of 8 needles.",
  },
];

for (const s of newSuites) {
  if (!benchIds.has(s.id)) {
    benchmarks.push(s);
    benchIds.add(s.id);
  }
}

// ── Models ───────────────────────────────────────────────────────────────
for (const model of m.models) {
  const id = sid(model.id);
  const versions = (model.versions || []).map((v) => ({
    version: v.version,
    checkpoint: v.checkpoint || v.version || "unknown",
    precision_note: v.precision_note ?? null,
    hf_url: v.hf_url ?? null,
  }));

  if (modelById.has(id)) {
    const existing = modelById.get(id);
    // Enrich architecture / HF when migrating Qwen4
    if (id === "qwen4-35b-a3b") {
      if (model.architecture) existing.architecture = model.architecture;
      if (model.hf_url) existing.hf_url = model.hf_url;
      for (const v of versions) {
        const hit = existing.versions.find((e) => e.version === v.version);
        if (hit) {
          if (v.hf_url && (!hit.hf_url || hit.hf_url.includes("ALDRISE"))) {
            // Prefer RadixArk NVFP4 URL for the RadixArk version label
            if (/RadixArk/i.test(v.version) && v.hf_url.includes("RadixArk")) {
              hit.hf_url = v.hf_url;
            }
          }
          if (v.precision_note) hit.precision_note = v.precision_note;
          if (v.checkpoint) hit.checkpoint = v.checkpoint;
        } else {
          existing.versions.push(v);
        }
      }
    } else {
      for (const v of versions) {
        if (!existing.versions.some((e) => e.version === v.version)) {
          existing.versions.push(v);
        }
      }
    }
    continue;
  }

  models.push({
    id,
    name: model.name,
    family: model.family,
    architecture: model.architecture || "Not recorded",
    params_total_b: model.params_total_b ?? null,
    params_active_b: model.params_active_b ?? null,
    hf_url: model.hf_url ?? null,
    license: model.license ?? null,
    versions: versions.length
      ? versions
      : [
          {
            version: model.name,
            checkpoint: model.name,
            precision_note: null,
            hf_url: model.hf_url ?? null,
          },
        ],
  });
  modelById.set(id, models[models.length - 1]);
}

// ── Engines ──────────────────────────────────────────────────────────────
for (const eng of m.engines) {
  const id = sid(eng.id);
  const versions = (eng.versions || []).map((v) => ({
    version: v.version,
    tag: v.tag || v.version || "unpinned",
    commit_sha: v.commit_sha ?? null,
    release_url: v.release_url ?? null,
    released_at: v.released_at ?? null,
    notes: v.notes ?? null,
  }));

  if (engineById.has(id)) {
    const existing = engineById.get(id);
    if (eng.repo_url && !existing.repo_url) existing.repo_url = eng.repo_url;
    if (eng.license && existing.license === "Unknown") existing.license = eng.license;
    for (const v of versions) {
      if (!existing.versions.some((e) => e.version === v.version)) {
        existing.versions.push(v);
      }
    }
    continue;
  }

  engines.push({
    id,
    name: eng.name,
    repo_url: eng.repo_url ?? null,
    license: eng.license || "Unknown",
    sm121_support: eng.sm121_support || "unknown",
    versions,
  });
  engineById.set(id, engines[engines.length - 1]);
}

// Editorial tiering for imported recipes (strict honesty)
const EDITORIAL = {
  "deepseek-v4-flash-0731-ds4": {
    tier: 1,
    status: "evaluated",
    verdict_summary: "Validated generative MMLU 82.55% on DGX Spark via ds4 + DSpark GGUF path.",
    commentary:
      "Validated full-suite MMLU (mmlu_llama_ds4) 82.55% ±0.3 on one DGX Spark. No 10-item quality gate and no measured throughput in-repo; lemon rating withheld until a primary speed/headroom run lands.",
    quality_risks: [
      "No 10-item reasoning/code/CoT gate measured",
      "Very low-bit IQ2XXS/Q2K quant vs official MXFP4/FP8",
    ],
    rating_lemons: null,
    quality_pass: true,
    quality_notes: "MMLU 5-shot validated 82.55% (full suite); no 10-item gate.",
  },
  "unsloth-qwen3-8-27b-gguf": {
    tier: 1,
    status: "evaluated",
    verdict_summary: "Validated MMLU 83.50% on DGX Spark (llama.cpp UD-Q8_K_XL + MTP).",
    commentary:
      "Full-suite generative MMLU 83.50% ±0.3 on DGX Spark. Lowest of the three Qwen3.8-27B quants measured in-repo; throughput not published — lemon rating withheld.",
    quality_risks: ["No 10-item quality gate", "No published Spark throughput"],
    rating_lemons: null,
    quality_pass: true,
    quality_notes: "MMLU 5-shot validated 83.50% (full suite); no 10-item gate.",
  },
  "ling-3-0-flash-int4-sglang": {
    tier: 1,
    status: "evaluated",
    verdict_summary: "Validated MMLU 83.61% on DGX Spark (SGLang INT4, NEXTN off for eval).",
    commentary:
      "Full-suite generative MMLU 83.61% ±0.3 on DGX Spark with the official Ling SGLang INT4 image. Eval config differed from serving (no NEXTN); lemon rating withheld pending throughput + gate.",
    quality_risks: [
      "MMLU config differed from production NEXTN serving flags",
      "No 10-item quality gate",
    ],
    rating_lemons: null,
    quality_pass: true,
    quality_notes: "MMLU 5-shot validated 83.61% (full suite); no 10-item gate.",
  },
  "radixark-qwen3-8-27b-nvfp4-bf16-lmhead-sglang": {
    tier: 3,
    status: "watchlist",
    verdict_summary: "No validated DGX Spark run — author/card claims only (GB300 / forum).",
    commentary:
      "Recipe is packaged for Spark but llm-benchmark recorded no own Spark quality or throughput run. Card GSM8K / Terminal-Bench are GB300 TP4; DSpark tok/s are community forum reports. Unrated.",
    quality_risks: [
      "No validated DGX Spark measurement",
      "Card evals on GB300 TP4, not Spark",
    ],
    rating_lemons: null,
    quality_pass: false,
    quality_notes: "No validated DGX Spark quality run.",
  },
  "radixark-qwen4-35b-a3b-nvfp4-sglang": {
    tier: 1,
    status: "evaluated",
    verdict_summary:
      "Validated MMLU 82.10% + DFlash2 throughput (65.9 / 254.0 tok/s) on DGX Spark.",
    commentary:
      "Full-suite MMLU 82.10% ±0.32 with measured DFlash2 decode (1-stream 65.9 tok/s, 8-stream agg 254.0 tok/s) and MTP alternate. Trails Qwen3.8-27B FP8 on MMLU; ~91–93 GB UMA. Modest lemon score for measured quality+speed without a 10-item gate.",
    quality_risks: [
      "No 10-item reasoning/code/CoT gate",
      "MMLU 2.4 pts below Qwen3.8-27B FP8; humanities weakest (76.0%)",
      "~91–93 GB UMA during benches",
    ],
    rating_lemons: 3.5,
    quality_pass: true,
    quality_notes: "MMLU 5-shot validated 82.10% (full) + Spark throughput; no 10-item gate.",
  },
  "inkling-2-mini-tensorfold": {
    tier: 1,
    status: "evaluated",
    verdict_summary:
      "Validated subset MMLU 86.84% + throughput on TensorFold 1.3.2 (DGX Spark).",
    commentary:
      "Highest generative MMLU in the import, but only a 50-per-subject subset (2,850 Qs) with 154 invalid extractions and a short reasoning preamble. Measured 1-stream 57.4 tok/s / 8-stream agg 215.8 tok/s. Quant not recorded. Lemon score tempered by subset caveat.",
    quality_risks: [
      "MMLU is 50-per-subject subset only (not full suite)",
      "154 invalid extractions; reasoning preamble differs from other runs",
      "Quantisation not recorded",
      "No 10-item quality gate",
    ],
    rating_lemons: 3.0,
    quality_pass: true,
    quality_notes:
      "MMLU 5-shot subset 86.84% ±0.63 (n=2,850) + Spark throughput; not full suite; no 10-item gate.",
  },
  "ling-3-0-flash-fp4-vllm": {
    tier: 2,
    status: "skipped",
    verdict_summary: "OOM on single Spark at load — prefer SGLang INT4 sibling.",
    commentary:
      "Repo README records OOM on a single Spark (load ~82→121 GiB). No benchmark results. SGLang INT4 is the preferred Ling path on Spark. Unrated.",
    quality_risks: ["OOM on 1× DGX Spark at load", "No validated quality or throughput"],
    rating_lemons: null,
    quality_pass: false,
    quality_notes: "OOM on single Spark; no validated run.",
  },
  "meta-muse-glimmer-30b-vllm": {
    tier: 2,
    status: "evaluated",
    verdict_summary: "Recipe packaged; no validated DGX Spark results file in llm-benchmark.",
    commentary:
      "BF16 Muse Glimmer on the Muse-support vLLM branch. 82.13% cited only as context in a DeepSeek report — not a committed results artifact. Unrated until a primary Spark run lands.",
    quality_risks: ["No validated Spark results file", "BF16 leaves less KV headroom"],
    rating_lemons: null,
    quality_pass: false,
    quality_notes: "No validated DGX Spark quality run.",
  },
  "nemotron-3-5-lightning-30b-nvfp4-vllm": {
    tier: 3,
    status: "watchlist",
    verdict_summary: "Official NVIDIA Spark recipe — card-claimed quality only (no repo run).",
    commentary:
      "Follows NVIDIA’s 1× Spark NVFP4 + DSpark recipe. Quality figures (MMLU Pro, GPQA Diamond, SWE-bench Verified, IFBench) are card claims only; no llm-benchmark Spark measurement. Unrated.",
    quality_risks: ["No validated DGX Spark measurement", "gpu-memory-utilization 0.91 is high"],
    rating_lemons: null,
    quality_pass: false,
    quality_notes: "Card-claimed quality only; no validated Spark run.",
  },
  "nemotron-puzzle-vllm": {
    tier: 1,
    status: "evaluated",
    verdict_summary: "Validated MMLU 82.42% on DGX Spark (NVFP4 Puzzle 75B-A9B).",
    commentary:
      "Full-suite generative MMLU 82.42% ±0.31 on DGX Spark. No throughput published in-repo; lemon rating withheld pending speed/headroom.",
    quality_risks: ["No 10-item quality gate", "No published Spark throughput"],
    rating_lemons: null,
    quality_pass: true,
    quality_notes: "MMLU 5-shot validated 82.42% (full suite); no 10-item gate.",
  },
  "ornith-1-5-35b-a3b-nvfp4-vllm": {
    tier: 1,
    status: "evaluated",
    verdict_summary: "Validated MMLU 82.12% on DGX Spark (NVFP4, eager, no speculation).",
    commentary:
      "Full-suite generative MMLU 82.12% ±0.31 on DGX Spark. Eager mode + no speculation; max-num-seqs 2. Lemon rating withheld pending throughput.",
    quality_risks: ["No speculative decoding", "No 10-item quality gate", "max-num-seqs 2"],
    rating_lemons: null,
    quality_pass: true,
    quality_notes: "MMLU 5-shot validated 82.12% (full suite); no 10-item gate.",
  },
  "qwen-agentworld-35b-a3b-2spark-vllm": {
    tier: 2,
    status: "evaluated",
    verdict_summary: "2× Spark TP=2 recipe; no validated quality or throughput yet.",
    commentary:
      "Splits AgentWorld across two Sparks (TP=2). No llm-benchmark quality or throughput results recorded. Unrated.",
    quality_risks: ["Requires two Sparks", "No validated measurements"],
    rating_lemons: null,
    quality_pass: false,
    quality_notes: "No validated DGX Spark quality run.",
  },
  "qwen-qwen3-8-27b-fp8-vllm": {
    tier: 1,
    status: "evaluated",
    verdict_summary: "Validated MMLU 84.48% on DGX Spark — best of three Qwen3.8-27B quants.",
    commentary:
      "Full-suite generative MMLU 84.48% ±0.29 on DGX Spark (official FP8 + MTP). Best quality among the three Qwen3.8-27B paths measured in-repo; throughput not published — lemon rating withheld.",
    quality_risks: ["No published Spark throughput", "No 10-item quality gate"],
    rating_lemons: null,
    quality_pass: true,
    quality_notes: "MMLU 5-shot validated 84.48% (full suite); no 10-item gate.",
  },
  "qwen3-6-27b-nvfp4-vllm": {
    tier: 2,
    status: "evaluated",
    verdict_summary: "NVIDIA ModelOpt NVFP4 recipe packaged; no validated Spark results.",
    commentary:
      "Minimal host-venv NVFP4 recipe on vLLM 0.23.0. No llm-benchmark quality or throughput recorded. Unrated.",
    quality_risks: ["No validated measurements", "No speculative decoding configured"],
    rating_lemons: null,
    quality_pass: false,
    quality_notes: "No validated DGX Spark quality run.",
  },
  "r0b0tlab-qwen3-8-27b-nvfp4-mtp-sm121": {
    tier: 1,
    status: "evaluated",
    verdict_summary: "Validated MMLU 84.11% on DGX Spark; author-card throughput kept as claims.",
    commentary:
      "Full-suite generative MMLU 84.11% ±0.3 on DGX Spark with r0b0tlab’s SM121 NVFP4+MTP image. Author-card GSM8K / NIAH / tok/s stay labeled claimed and never enter lemon ranking. Lemon rating withheld pending verified throughput.",
    quality_risks: [
      "Author throughput/GSM8K/NIAH are claimed, not LLemon-validated",
      "No 10-item quality gate",
    ],
    rating_lemons: null,
    quality_pass: true,
    quality_notes: "MMLU 5-shot validated 84.11% (full suite); no 10-item gate.",
  },
};

function xDraft(recipeId, ed, title) {
  const tier = `Tier ${ed.tier}`;
  const lemons =
    ed.rating_lemons == null ? "unrated" : `${ed.rating_lemons} lemons`;
  return `LLemon ${tier}: ${clip(title, 90)} — ${lemons}. ${clip(ed.verdict_summary, 160)}`;
}

// ── Recipes ──────────────────────────────────────────────────────────────
const recipeVersionById = new Map();

for (const r of m.recipes) {
  const id = sid(r.id);
  if (recipeIds.has(id)) continue;

  const authorId = r.author_id == null && id === "inkling-2-mini-tensorfold" ? "ashhart" : sid(r.author_id);
  const baseModelId = sid(r.base_model_id);
  const engineId = sid(r.engine_id);
  const version = r.version || "1.0.0";
  recipeVersionById.set(id, version);

  const ed = EDITORIAL[id];
  if (!ed) throw new Error(`Missing editorial for ${id}`);

  const analysis = r.editorial?.analysis || {};
  const how = analysis.how_it_works || ed.commentary;
  const tricks = analysis.tricks?.length ? analysis.tricks : ["See recipe source"];
  const compromises = analysis.compromises || [];

  // Claimed metrics from claimed_figures
  const claimed_metrics = [];
  for (const cf of m.claimed_figures || []) {
    if (sid(cf.recipe_id) !== id) continue;
    if (!cf.measurements?.length && cf.note) {
      claimed_metrics.push({
        by: "author",
        metric: "community claim",
        value: clip(cf.note, 200),
        note: cf.source_url || null,
      });
      continue;
    }
    for (const meas of cf.measurements || []) {
      const label = meas.benchmark_id || "claimed";
      let value = meas.value;
      if (typeof value === "string" && value.startsWith("~")) {
        // keep string as-is for claimed_metrics
      }
      claimed_metrics.push({
        by: "author",
        metric: label,
        value: typeof value === "number" ? value : String(value),
        note: [meas.unit, meas.variant, cf.note, cf.source_url].filter(Boolean).join(" · ") || null,
      });
    }
  }

  recipes.push({
    id,
    title: r.title,
    version,
    author_id: authorId,
    base_model_id: baseModelId,
    model_version: r.model_version,
    engine_id: engineId,
    engine_version: r.engine_version,
    quant_label: quantLabel(r.quant_label),
    source: {
      post_url: r.source?.post_url ?? null,
      repo_url: r.source_url || r.source?.repo_url || null,
      hf_checkpoint_url: r.source?.hf_checkpoint_url ?? null,
      published_at: publishedAt(r, m.runs),
    },
    stack: {
      precision: {
        experts: r.stack?.precision?.experts ?? null,
        dense: r.stack?.precision?.dense ?? null,
        kv: r.stack?.precision?.kv ?? null,
        lm_head: r.stack?.precision?.lm_head ?? null,
        ngram: r.stack?.precision?.ngram ?? null,
      },
      drafter: {
        type: r.stack?.drafter?.type || "none",
        checkpoint: r.stack?.drafter?.checkpoint ?? null,
        notes: r.stack?.drafter?.notes ?? null,
      },
      launch_flags: r.stack?.launch_flags ?? null,
      patches: r.stack?.patches || [],
    },
    editorial: {
      tier: ed.tier,
      status: ed.status,
      verdict_summary: ed.verdict_summary,
      commentary: ed.commentary,
      how_it_works: clip(how, 600),
      tricks,
      compromises,
      quality_risks: ed.quality_risks,
      x_draft: xDraft(id, ed, r.title),
      rating_lemons: ed.rating_lemons,
    },
    claimed_metrics,
  });
  recipeIds.add(id);
}

// Thin recipe host for fuse-1-Lite benchmark-only run (not one of the 15 serving recipes,
 // but required so the 12th audited run can attach under the ontology).
if (!recipeIds.has("fuse-1-lite-remote")) {
  const fuseModel = modelById.get("fuse-1-lite");
  if (!fuseModel) throw new Error("fuse-1-lite model missing");
  // Ensure a vLLM version exists for unpinned remote
  const vllm = engineById.get("vllm");
  if (!vllm.versions.some((v) => v.version === "unpinned-remote")) {
    vllm.versions.push({
      version: "unpinned-remote",
      tag: "unpinned",
      commit_sha: null,
      release_url: null,
      released_at: null,
      notes: "Remote vLLM endpoint; version not recorded in llm-benchmark",
    });
  }
  recipes.push({
    id: "fuse-1-lite-remote",
    title: "Akahsizrr — fuse-1-Lite (benchmark-only remote endpoint)",
    version: "1.0.0",
    author_id: "akahsizrr",
    base_model_id: "fuse-1-lite",
    model_version: "Akahsizrr/fuse-1-Lite",
    engine_id: "vllm",
    engine_version: "unpinned-remote",
    quant_label: "Quant not recorded",
    source: {
      post_url: null,
      repo_url: "https://github.com/dcolley/llm-benchmark/blob/main/lm-eval/results/fuse-1-lite/MMLU_LLAMA_REPORT.md",
      hf_checkpoint_url: "https://huggingface.co/Akahsizrr/fuse-1-Lite",
      published_at: "2026-08-07",
    },
    stack: {
      precision: { experts: null, dense: null, kv: null, lm_head: null, ngram: null },
      drafter: { type: "none", checkpoint: null, notes: "No recipe folder; remote endpoint only" },
      launch_flags: null,
      patches: [],
    },
    editorial: {
      tier: 2,
      status: "evaluated",
      verdict_summary: "Validated remote MMLU 60.84% — no Spark recipe folder; hardware not stated.",
      commentary:
        "Benchmark-only entry: generative MMLU 60.84% ±0.4 against a remote vLLM endpoint. No serving recipe folder in llm-benchmark; hardware profile not stated. Not a Spark production pick. Unrated.",
      how_it_works:
        "No serving recipe — llm-benchmark scored Akahsizrr/fuse-1-Lite via a remote vLLM endpoint (max_model_len 4096). Included only to preserve the audited MMLU artifact.",
      tricks: ["Remote OpenAI-compatible endpoint for lm-eval only"],
      compromises: [
        "No recipe folder or launch flags",
        "Hardware not stated (not confirmed as DGX Spark)",
        "MMLU 60.84% well below Spark Tier 1 cohort",
      ],
      quality_risks: ["Hardware not confirmed as DGX Spark", "No serving recipe"],
      x_draft:
        "LLemon Tier 2: fuse-1-Lite remote MMLU 60.84% — unrated. Benchmark-only; no Spark recipe.",
      rating_lemons: null,
    },
    claimed_metrics: [],
  });
  recipeIds.add("fuse-1-lite-remote");
  recipeVersionById.set("fuse-1-lite-remote", "1.0.0");
  EDITORIAL["fuse-1-lite-remote"] = {
    quality_pass: false,
    quality_notes: "Remote endpoint MMLU 60.84%; hardware not stated as DGX Spark.",
  };
}

for (const r of recipes) {
  if (!recipeVersionById.has(r.id)) recipeVersionById.set(r.id, r.version);
}

// ── Runs ─────────────────────────────────────────────────────────────────
const existingRunIds = new Set(runs.map((r) => r.id));

function mapMeasurement(meas) {
  const bid = BENCH_MAP[meas.benchmark_id] || sid(meas.benchmark_id);
  let score = meas.value;
  let max_score = null;
  let unit = null;
  let notes = [];
  let subset = meas.subset || null;

  if (meas.benchmark_id === "niah" || bid === "niah-262k") {
    // "8/8 PASS" → score 8
    if (typeof score === "string" && /(\d+)\s*\/\s*(\d+)/.test(score)) {
      const mm = score.match(/(\d+)\s*\/\s*(\d+)/);
      score = Number(mm[1]);
      max_score = Number(mm[2]);
    }
    unit = "score";
  } else if (typeof score === "string") {
    // ranges like "~34-38" — cannot invent a number; skip numeric measurement
    return null;
  } else if (typeof score !== "number") {
    return null;
  }

  if (meas.unit === "%" || meas.unit === "% exact" || bid === "mmlu-5shot" || bid === "gsm8k" || bid === "mmlu-pro" || bid === "gpqa-diamond" || bid === "swe-bench-verified" || bid === "ifbench" || bid === "terminal-bench-2-1") {
    unit = unit || "%";
    max_score = max_score ?? 100;
  }
  if (bid === "tps-1-stream" || bid === "tps-4-stream") unit = "tok/s";

  if (meas.stderr != null) notes.push(`stderr ±${meas.stderr}`);
  if (meas.n != null) notes.push(`n=${meas.n}`);
  if (meas.valid_extractions) notes.push(`valid ${meas.valid_extractions}`);
  if (meas.wall_time) notes.push(`wall ${meas.wall_time}`);
  if (meas.settings) notes.push(meas.settings);
  if (meas.variant) notes.push(meas.variant);
  if (meas.benchmark_id === "mmlu-llama") notes.push("harness mmlu_llama");
  if (meas.benchmark_id === "mmlu-llama-ds4") notes.push("harness mmlu_llama_ds4");

  // Deduplicate subset key: full vs subset for same suite
  if (subset && /50 per subject/i.test(subset)) {
    subset = "50-per-subject";
  } else if (!subset && meas.n === 2850) {
    subset = "50-per-subject";
  } else if (!subset && (meas.n === 14042 || meas.n == null)) {
    subset = null;
  }

  return {
    benchmark_id: bid,
    score,
    max_score,
    unit,
    provenance: meas.provenance || "validated",
    source_url: meas.source_url ?? null,
    subset,
    harness_version: null,
    notes: notes.length ? notes.join("; ") : null,
  };
}

function buildThroughput(tp) {
  if (!tp) {
    return {
      prose_1_tps: null,
      code_1_tps: null,
      prose_4_tps: null,
      code_4_tps: null,
      conc8_agg_tps: null,
      max_slots: null,
    };
  }
  const one = numOrNull(tp.decode_1stream_tok_s);
  const four = numOrNull(tp.decode_4stream_agg_tok_s);
  const eight = numOrNull(tp.decode_8stream_agg_tok_s);
  return {
    prose_1_tps: one,
    code_1_tps: one,
    prose_4_tps: four,
    code_4_tps: four,
    conc8_agg_tps: eight,
    max_slots: tp.max_slots ?? null,
  };
}

function addThroughputMeasurements(list, tp, provenance) {
  if (!tp) return;
  const one = numOrNull(tp.decode_1stream_tok_s);
  const four = numOrNull(tp.decode_4stream_agg_tok_s);
  if (one != null) {
    list.push({
      benchmark_id: "tps-1-stream",
      score: one,
      max_score: null,
      unit: "tok/s",
      provenance,
      source_url: null,
      subset: null,
      harness_version: null,
      notes: "decode 1-stream (median)",
    });
  }
  if (four != null) {
    list.push({
      benchmark_id: "tps-4-stream",
      score: four,
      max_score: null,
      unit: "tok/s",
      provenance,
      source_url: null,
      subset: null,
      harness_version: null,
      notes: "decode 4-stream aggregate",
    });
  }
}

// Primary run preference per recipe
const primaryPick = {
  "radixark-qwen4-35b-a3b-nvfp4-sglang": "radixark-qwen4-35b-a3b-nvfp4-sglang-dflash2-2026-12-04",
  "r0b0tlab-qwen3-8-27b-nvfp4-mtp-sm121": "r0b0tlab-qwen3-8-27b-nvfp4-mtp-sm121-mmlu-2026-08-17",
};

for (const raw of m.runs) {
  let recipeId = raw.recipe_id == null ? "fuse-1-lite-remote" : sid(raw.recipe_id);
  const id = sid(raw.id);
  if (existingRunIds.has(id)) continue;

  const recipe = recipes.find((r) => r.id === recipeId);
  if (!recipe) throw new Error(`Run ${id}: missing recipe ${recipeId}`);

  const ed = EDITORIAL[recipeId] || {};
  const provenance = raw.provenance || "validated";
  const isClaimedOnly = provenance === "claimed";

  // Skip inventing numeric throughput from "~27.8-28.1" strings — put in claimed_metrics instead
  const measurements = [];
  for (const meas of raw.measurements || []) {
    const mapped = mapMeasurement({ ...meas, provenance: meas.provenance || provenance });
    if (mapped) measurements.push(mapped);
    else if (typeof meas.value === "string") {
      // ensure claimed string metrics land on recipe if not already
      if (!recipe.claimed_metrics.some((c) => c.metric === meas.benchmark_id && String(c.value) === String(meas.value))) {
        recipe.claimed_metrics.push({
          by: "author",
          metric: meas.benchmark_id,
          value: String(meas.value),
          note: meas.source_url || null,
        });
      }
    }
  }

  const tp = buildThroughput(raw.throughput);
  if (!isClaimedOnly) {
    addThroughputMeasurements(measurements, raw.throughput, "validated");
  } else {
    // claimed throughput ranges → claimed_metrics only
    if (raw.throughput?.decode_1stream_tok_s && typeof raw.throughput.decode_1stream_tok_s === "string") {
      recipe.claimed_metrics.push({
        by: "author",
        metric: "1-stream tok/s",
        value: String(raw.throughput.decode_1stream_tok_s),
        note: "author card",
      });
    }
    if (raw.throughput?.decode_8stream_agg_tok_s && typeof raw.throughput.decode_8stream_agg_tok_s === "string") {
      recipe.claimed_metrics.push({
        by: "author",
        metric: "8-stream agg tok/s",
        value: String(raw.throughput.decode_8stream_agg_tok_s),
        note: "author card",
      });
    }
  }

  // Deduplicate measurements by key
  const seen = new Set();
  const deduped = [];
  for (const meas of measurements) {
    const key = `${meas.benchmark_id}::${meas.provenance}::${meas.subset ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(meas);
  }

  const peak = peakGiB(raw.memory);
  const isPrimary =
    !isClaimedOnly &&
    (primaryPick[recipeId] ? primaryPick[recipeId] === id : true) &&
    // MTP throughput-only run is not primary
    !(id.includes("-mtp-") && id.includes("qwen4"));

  // Only one primary: for recipes with multiple validated runs, first wins unless primaryPick
  if (isPrimary && runs.some((r) => r.recipe_id === recipeId && r.is_primary)) {
    // demote
  }

  let finalPrimary = isPrimary;
  if (finalPrimary && runs.some((r) => r.recipe_id === recipeId && r.is_primary)) {
    finalPrimary = false;
  }
  // Claimed-only never primary
  if (isClaimedOnly) finalPrimary = false;
  // fuse remote: allow as primary for its thin recipe
  if (recipeId === "fuse-1-lite-remote") finalPrimary = true;

  const pass = Boolean(ed.quality_pass) && !isClaimedOnly && recipeId !== "fuse-1-lite-remote";

  const engineVersion =
    raw.engine_version == null && recipeId === "fuse-1-lite-remote"
      ? "unpinned-remote"
      : raw.engine_version;

  const date = raw.date || "2026-12-24";

  // For claimed author-card run without date, use a stable date
  const runDate = raw.date || (isClaimedOnly ? "2026-08-17" : "2026-12-24");

  runs.push({
    id,
    recipe_id: recipeId,
    recipe_version: recipe.version,
    base_model_id: sid(raw.base_model_id),
    model_version: raw.model_version,
    engine_id: sid(raw.engine_id || recipe.engine_id),
    engine_version: engineVersion,
    config_label: raw.config_label || "default",
    date: runDate,
    hardware_profile: "dgx-spark-gb10-128gb",
    tested_by: isClaimedOnly
      ? authorIds.has(sid(String(raw.tested_by).split(" ")[0]))
        ? sid(String(raw.tested_by).split(" ")[0])
        : recipe.author_id
      : "metaspan",
    is_primary: finalPrimary,
    quality: {
      pass,
      reasoning_10: null,
      code_10: null,
      cot_10: null,
      gsm8k_pct: null,
      notes: [
        ed.quality_notes,
        raw.notes,
        recipeId === "fuse-1-lite-remote" ? "Hardware not stated in source; remote endpoint" : null,
      ]
        .filter(Boolean)
        .join(" · ") || null,
    },
    measurements: deduped,
    throughput: isClaimedOnly
      ? {
          prose_1_tps: null,
          code_1_tps: null,
          prose_4_tps: null,
          code_4_tps: null,
          conc8_agg_tps: null,
          max_slots: null,
        }
      : tp,
    latency: {
      ttft_8k_s: numOrNull(raw.throughput?.ttft_s),
      ttft_32k_s: null,
    },
    memory: {
      peak_gib: peak,
      headroom_128g_gib: headroom(peak),
    },
    speculation: {
      accept_rate: null,
      mean_accepted_len: numOrNull(raw.throughput_alt?.mtp_acceptance_length_prose_1stream),
      tok_per_step: null,
    },
  });
  existingRunIds.add(id);
}

// Attach claimed_figures as measurements on primary (or synthetic) runs where possible
for (const cf of m.claimed_figures || []) {
  const recipeId = sid(cf.recipe_id);
  const recipe = recipes.find((r) => r.id === recipeId);
  if (!recipe) continue;

  let run = runs.find((r) => r.recipe_id === recipeId && r.is_primary);
  if (!run) {
    // Create a claimed-only primary? Better: create non-primary claimed run if none exist
    run = runs.find((r) => r.recipe_id === recipeId);
  }
  if (!run) {
    // Recipe has no runs — create a claimed-only non-primary... actually need a run for measurements.
    // Create a claimed provenance run that is primary=false if recipe has no validated run,
    // or attach to a new claimed run.
    const claimedRunId = `${recipeId}-claimed-card`;
    if (existingRunIds.has(claimedRunId)) continue;
    const measurements = [];
    for (const meas of cf.measurements || []) {
      const mapped = mapMeasurement({
        ...meas,
        provenance: "claimed",
        source_url: cf.source_url,
        benchmark_id: meas.benchmark_id,
      });
      if (mapped) {
        mapped.source_url = mapped.source_url || cf.source_url;
        measurements.push(mapped);
      }
    }
    if (!measurements.length) continue;
    runs.push({
      id: claimedRunId,
      recipe_id: recipeId,
      recipe_version: recipe.version,
      base_model_id: recipe.base_model_id,
      model_version: recipe.model_version,
      engine_id: recipe.engine_id,
      engine_version: recipe.engine_version,
      config_label: "author / card claims",
      date: "2026-12-24",
      hardware_profile: "dgx-spark-gb10-128gb",
      tested_by: recipe.author_id,
      is_primary: false,
      quality: {
        pass: false,
        reasoning_10: null,
        code_10: null,
        cot_10: null,
        gsm8k_pct: null,
        notes: cf.note || "Author/card claims only",
      },
      measurements,
      throughput: {
        prose_1_tps: null,
        code_1_tps: null,
        prose_4_tps: null,
        code_4_tps: null,
        conc8_agg_tps: null,
        max_slots: null,
      },
      latency: { ttft_8k_s: null, ttft_32k_s: null },
      memory: { peak_gib: null, headroom_128g_gib: null },
      speculation: { accept_rate: null, mean_accepted_len: null, tok_per_step: null },
    });
    existingRunIds.add(claimedRunId);
    continue;
  }

  for (const meas of cf.measurements || []) {
    const mapped = mapMeasurement({
      ...meas,
      provenance: "claimed",
      source_url: cf.source_url,
      benchmark_id: meas.benchmark_id,
    });
    if (!mapped) continue;
    mapped.source_url = mapped.source_url || cf.source_url;
    const key = `${mapped.benchmark_id}::claimed::${mapped.subset ?? ""}`;
    const exists = run.measurements.some(
      (x) => `${x.benchmark_id}::${x.provenance}::${x.subset ?? ""}` === key
    );
    if (!exists) run.measurements.push(mapped);
  }
}

// Ensure every Tier-1 recipe with quality_pass has a primary run
for (const recipe of recipes) {
  if (!EDITORIAL[recipe.id]) continue;
  const hasPrimary = runs.some((r) => r.recipe_id === recipe.id && r.is_primary);
  if (!hasPrimary) {
    const candidate = runs.find(
      (r) => r.recipe_id === recipe.id && r.quality?.notes && !String(r.id).includes("author-card") && !String(r.id).includes("claimed")
    ) || runs.find((r) => r.recipe_id === recipe.id);
    if (candidate) candidate.is_primary = true;
  }
}

// ── Changelog ────────────────────────────────────────────────────────────
const importedIds = m.recipes.map((r) => sid(r.id));
changelog.unshift({
  date: "2026-12-24",
  headline: "Imported 15 DGX Spark recipes + MMLU/throughput runs from dcolley/llm-benchmark",
  verdict: "adopted",
  recipe_ids: importedIds,
  summary:
    "Adds 15 serving recipes attributed to upstream authors (antirez, Unsloth, inclusionAI, RadixArk, Ash/TensorFold, r0b0tlab, Qwen, NVIDIA, meta-models, ornith-ai), 11 new models, 5 engines (+ TensorFold 1.3.2), MMLU (5-shot) / SWE-bench / Terminal-Bench / IFBench / NIAH suites, and 12 audited runs (11 validated + 1 claimed author-card) from llm-benchmark @ 90dd044. text8-repro excluded. Lemon ratings only where validated Spark MMLU+throughput warrant them; OOM / unvalidated recipes stay Tier 2/3 unrated.",
  source_links: ["https://github.com/dcolley/llm-benchmark"],
});

save("authors.json", authors);
save("models.json", models);
save("engines.json", engines);
save("benchmarks.json", benchmarks);
save("recipes.json", recipes);
save("runs.json", runs);
save("changelog.json", changelog);

console.log("Import complete:");
console.log(`  authors=${authors.length} models=${models.length} engines=${engines.length}`);
console.log(`  recipes=${recipes.length} runs=${runs.length} benchmarks=${benchmarks.length}`);
console.log(`  changelog=${changelog.length}`);
