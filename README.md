# LLemon

Quality-gated daily leaderboard and commentary for **NVIDIA DGX Spark (GB10, 128 GB unified memory)** LLM serving recipes.

Live site: [https://metaspan.github.io/llemon/](https://metaspan.github.io/llemon/)

Tagline: **quality-gated daily DGX Spark LLM recipe leaderboard**.

## Ontology (`data/*.json`)

All versions come from **upstream** tags / releases / commits / checkpoints — never invented locally.
Quality and throughput scores are likewise never fabricated: only real verified or real upstream-claimed figures.

| File | Entity | Notes |
|------|--------|--------|
| `authors.json` | Author | Verified links only (`x`, `github`, `huggingface`, `web`) |
| `models.json` | BaseModel | `versions[]` of upstream checkpoints |
| `engines.json` | Engine | `versions[]` with tag + commit SHA |
| `recipes.json` | Recipe | Pins `version`, `model_version`, `engine_version`, `quant_label`, `author_id`, and `rating_lemons` |
| `runs.json` | BenchmarkRun | Every run tags recipe + model + engine **versions** and `measurements[]` |
| `benchmarks.json` | BenchmarkSuite | Pluggable suites (`reasoning-10`, `realmark`, `gsm8k`, `lm-bench`, `tps-1-stream`, …) |
| `changelog.json` | ChangelogEntry | Daily watch log with verdict tags |

JSON Schemas live in `schemas/`. Build-time validation:

```bash
yarn validate
```

Checks schema compliance **and** referential integrity (author / model / engine / recipe / version / **benchmark** resolution), plus a privacy lint (no private LAN IPs, home paths, or internal hostnames).

### Quality & throughput measurements

Each `BenchmarkRun` keeps the Tier 1 gate summary under `quality` (`pass`, `reasoning_10`, `code_10`, `cot_10`, optional `gsm8k_pct`) **and** a pluggable `measurements` array. Every measurement has explicit provenance:

```json
{
  "benchmark_id": "gsm8k",
  "score": 97,
  "max_score": 100,
  "unit": "%",
  "provenance": "validated",
  "source_url": null,
  "subset": null,
  "harness_version": null,
  "notes": null
}
```

- `provenance: "validated"` — measured on DGX Spark by LLemon (solid lemon markers on charts).
- `provenance: "claimed"` — author-reported figure already present upstream; include `source_url` when known (hollow amber markers). Never invent claimed or validated scores.
- The same suite may appear twice on a run (or across configs) as a claimed/validated pair — uniqueness is `(benchmark_id, provenance, subset)`.

Catalog suites include the 10-item gate, **RealMark**, lm_bench, lm-eval suites (GSM8K / MMLU-Pro / HumanEval / IFEval / GPQA), LiveCodeBench, SparkModelBench, Chronos, Tool Eval Hard, and `tps-1-stream` / `tps-4-stream` throughput.

### Logging a new `lm_bench`, `realmark`, or `lm-eval` score

1. Confirm the suite exists in `data/benchmarks.json` (or add one with schema fields: `id`, `name`, `category`, `harness`, `unit`, `scale_min`, `scale_max`, `higher_is_better`, `url`, `description`).
2. Append a measurement on the relevant run in `data/runs.json`:

```json
{
  "benchmark_id": "realmark",
  "score": 72.5,
  "max_score": 100,
  "unit": "score",
  "provenance": "validated",
  "harness_version": "0.1.0",
  "notes": "DGX Spark GB10 · verified"
}
```

For an author claim (only when the number already appears in an upstream post/repo/card):

```json
{
  "benchmark_id": "lm-bench",
  "score": 41.2,
  "unit": "score",
  "provenance": "claimed",
  "source_url": "https://example.com/author-post",
  "notes": "Author-reported"
}
```

3. Keep `quality.pass` / gate fields unchanged unless the 10-item gate itself changed.
4. Run `yarn validate` then `yarn build`. The Home Quality Metric selector, Claimed vs Validated chart, and Methodology table pick up coverage automatically.

### Lemon ratings

`editorial.rating_lemons` is `0.0`–`5.0` in `0.5` steps (or `null` for unrated watchlist entries). Scores weight Quality Gate pass, throughput, concurrency, and 128 GB headroom — a sub-4-bit quality drop never scores high. See `/methodology/`.

## Local development

```bash
yarn install
yarn validate          # schema + refs
yarn cards             # 1200×675 X Verdict Card PNGs → public/cards/
yarn dev               # http://localhost:4321/llemon/
yarn build             # validate + cards + Astro SSG → dist/
yarn preview
```

Base path is `/llemon/` so routes and `og:image` URLs match GitHub Pages.

## Adding content

1. **Author** — add to `data/authors.json` with only verified URLs (omit / null the rest).
2. **Model / engine versions** — append to `versions[]` using the upstream tag/commit/checkpoint string.
3. **Benchmark suite** (optional) — register in `data/benchmarks.json` before logging scores.
4. **Recipe** — new slug in `data/recipes.json`; set `version`, `model_version`, `engine_version`, a concise `quant_label` derived from the real stack (e.g. `EXL3 5.89 bpw (+ 4.00 bpw draft)`), editorial tier/status, `how_it_works` / `tricks` / `compromises`, `rating_lemons`, and optional free-form `claimed_metrics` (`by: "author"` only). Prefer structured `measurements[]` with `provenance: "claimed"` on runs for charting.
5. **Run** — append to `data/runs.json` with explicit `recipe_version`, `model_version`, `engine_version`, and `measurements[]`. Mark exactly one `is_primary: true` per recipe for the leaderboard row.
6. **Changelog** — append a dated entry in `data/changelog.json`.
7. Run `yarn validate` then `yarn build`.

## Pages

- `/` — Quality Metric selector, Quality vs Speed Pareto, **Claimed vs Validated** chart, 3-tier leaderboard, What's new
- `/recipes/<slug>/` — verdict, lemons, measured runs, quality measurements (claimed/validated), compact compare chart when both exist, author claims, launch flags, X card
- `/changelog/` — reverse-chronological watch log
- `/methodology/` — quality gate + lemon rubric + supported benchmarks + version pinning

## Deploy

`.github/workflows/deploy.yml` runs on push to `main` and `workflow_dispatch`: validate → build (cards + site) → GitHub Pages via `actions/configure-pages`, `upload-pages-artifact`, and `deploy-pages`.

## Privacy

Zero secrets. No private LAN addresses, local usernames/paths, or internal hostnames in data or generated pages. Hardware is always described as **NVIDIA DGX Spark GB10 128 GB**.
