# SparkLadder

Quality-gated daily leaderboard and commentary for **NVIDIA DGX Spark (GB10, 128 GB unified memory)** LLM serving recipes.

Live site: [https://metaspan.github.io/sparkladder/](https://metaspan.github.io/sparkladder/)

## Ontology (`data/*.json`)

All versions come from **upstream** tags / releases / commits / checkpoints — never invented locally.

| File | Entity | Notes |
|------|--------|--------|
| `authors.json` | Author | Verified links only (`x`, `github`, `huggingface`, `web`) |
| `models.json` | BaseModel | `versions[]` of upstream checkpoints |
| `engines.json` | Engine | `versions[]` with tag + commit SHA |
| `recipes.json` | Recipe | Pins `version`, `model_version`, `engine_version`, `author_id` |
| `runs.json` | BenchmarkRun | Every run tags recipe + model + engine **versions** |
| `changelog.json` | ChangelogEntry | Daily watch log with verdict tags |

JSON Schemas live in `schemas/`. Build-time validation:

```bash
yarn validate
```

Checks schema compliance **and** referential integrity (author / model / engine / recipe / version resolution), plus a privacy lint (no private LAN IPs, home paths, or internal hostnames).

## Local development

```bash
yarn install
yarn validate          # schema + refs
yarn cards             # 1200×675 X Verdict Card PNGs → public/cards/
yarn dev               # http://localhost:4321/sparkladder/
yarn build             # validate + cards + Astro SSG → dist/
yarn preview
```

Base path is `/sparkladder/` so routes and `og:image` URLs match GitHub Pages.

## Adding content

1. **Author** — add to `data/authors.json` with only verified URLs (omit / null the rest).
2. **Model / engine versions** — append to `versions[]` using the upstream tag/commit/checkpoint string.
3. **Recipe** — new slug in `data/recipes.json`; set `version`, `model_version`, `engine_version`, editorial tier/status, and optional `claimed_metrics` (`by: "author"` only).
4. **Run** — append to `data/runs.json` with explicit `recipe_version`, `model_version`, `engine_version`. Mark exactly one `is_primary: true` per recipe for the leaderboard row.
5. **Changelog** — append a dated entry in `data/changelog.json`.
6. Run `yarn validate` then `yarn build`.

## Pages

- `/` — 3-tier leaderboard, Pareto chart, What's new
- `/recipes/<slug>/` — verdict, measured runs vs claims, memory bar, launch flags, X card + copy summary
- `/changelog/` — reverse-chronological watch log
- `/methodology/` — quality gate + version pinning explained

## Deploy

`.github/workflows/deploy.yml` runs on push to `main` and `workflow_dispatch`: validate → build (cards + site) → GitHub Pages via `actions/configure-pages`, `upload-pages-artifact`, and `deploy-pages`.

## Privacy

Zero secrets. No private LAN addresses, local usernames/paths, or internal hostnames in data or generated pages. Hardware is always described as **NVIDIA DGX Spark GB10 128 GB**.
