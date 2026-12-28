#!/usr/bin/env node
/**
 * Build-time validation: JSON Schema + referential integrity for LLemon data.
 * Versions must resolve to upstream engine/model version entries — never invented.
 */
import { readFileSync, existsSync } from "node:fs";
import { dirname, join, extname } from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");
const dataDir = join(root, "data");
const schemaDir = join(root, "schemas");

const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);

/** Run media must point at a real committed image, so a placeholder can never pass validation. */
const MEDIA_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg"]);

function loadJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function fail(messages) {
  console.error("✗ LLemon data validation failed:\n");
  for (const m of messages) console.error(`  • ${m}`);
  process.exit(1);
}

const schemaMap = {
  authors: "author.schema.json",
  models: "base-model.schema.json",
  engines: "engine.schema.json",
  recipes: "recipe.schema.json",
  runs: "benchmark-run.schema.json",
  benchmarks: "benchmark-suite.schema.json",
  changelog: "changelog-entry.schema.json",
};

const validators = {};
for (const [key, file] of Object.entries(schemaMap)) {
  validators[key] = ajv.compile(loadJson(join(schemaDir, file)));
}

const authors = loadJson(join(dataDir, "authors.json"));
const models = loadJson(join(dataDir, "models.json"));
const engines = loadJson(join(dataDir, "engines.json"));
const recipes = loadJson(join(dataDir, "recipes.json"));
const runs = loadJson(join(dataDir, "runs.json"));
const benchmarks = loadJson(join(dataDir, "benchmarks.json"));
const changelog = loadJson(join(dataDir, "changelog.json"));

const errors = [];

function validateCollection(name, items, validate) {
  if (!Array.isArray(items)) {
    errors.push(`${name}.json must be an array`);
    return;
  }
  items.forEach((item, i) => {
    if (!validate(item)) {
      for (const e of validate.errors ?? []) {
        errors.push(`${name}[${i}] (${item.id ?? item.date ?? i}): ${e.instancePath || "/"} ${e.message}`);
      }
    }
  });
}

validateCollection("authors", authors, validators.authors);
validateCollection("models", models, validators.models);
validateCollection("engines", engines, validators.engines);
validateCollection("recipes", recipes, validators.recipes);
validateCollection("runs", runs, validators.runs);
validateCollection("benchmarks", benchmarks, validators.benchmarks);
validateCollection("changelog", changelog, validators.changelog);

const authorById = new Map(authors.map((a) => [a.id, a]));
const modelById = new Map(models.map((m) => [m.id, m]));
const engineById = new Map(engines.map((e) => [e.id, e]));
const recipeById = new Map(recipes.map((r) => [r.id, r]));
const benchmarkById = new Map(benchmarks.map((b) => [b.id, b]));

function uniqueIds(items, label) {
  const seen = new Set();
  for (const item of items) {
    if (!item.id) continue;
    if (seen.has(item.id)) errors.push(`Duplicate ${label} id: ${item.id}`);
    seen.add(item.id);
  }
}

uniqueIds(authors, "author");
uniqueIds(models, "model");
uniqueIds(engines, "engine");
uniqueIds(recipes, "recipe");
uniqueIds(runs, "run");
uniqueIds(benchmarks, "benchmark");

for (const suite of benchmarks) {
  if (suite.scale_max != null && suite.scale_max < suite.scale_min) {
    errors.push(`Benchmark ${suite.id}: scale_max must be >= scale_min`);
  }
}

for (const model of models) {
  const versions = new Set();
  for (const v of model.versions) {
    if (versions.has(v.version)) {
      errors.push(`Model ${model.id}: duplicate version "${v.version}"`);
    }
    versions.add(v.version);
  }
}

for (const engine of engines) {
  const versions = new Set();
  for (const v of engine.versions) {
    if (versions.has(v.version)) {
      errors.push(`Engine ${engine.id}: duplicate version "${v.version}"`);
    }
    versions.add(v.version);
  }
}

for (const recipe of recipes) {
  const rating = recipe.editorial?.rating_lemons;
  if (rating != null) {
    const scaled = Math.round(rating * 2);
    if (Math.abs(rating * 2 - scaled) > 1e-9 || rating < 0 || rating > 5) {
      errors.push(
        `Recipe ${recipe.id}: rating_lemons must be 0–5 in 0.5 steps (got ${rating})`
      );
    }
  }

  if (!authorById.has(recipe.author_id)) {
    errors.push(`Recipe ${recipe.id}: unknown author_id "${recipe.author_id}"`);
  }
  const model = modelById.get(recipe.base_model_id);
  if (!model) {
    errors.push(`Recipe ${recipe.id}: unknown base_model_id "${recipe.base_model_id}"`);
  } else if (!model.versions.some((v) => v.version === recipe.model_version)) {
    errors.push(
      `Recipe ${recipe.id}: model_version "${recipe.model_version}" not in model ${recipe.base_model_id} versions`
    );
  }
  const engine = engineById.get(recipe.engine_id);
  if (!engine) {
    errors.push(`Recipe ${recipe.id}: unknown engine_id "${recipe.engine_id}"`);
  } else if (!engine.versions.some((v) => v.version === recipe.engine_version)) {
    errors.push(
      `Recipe ${recipe.id}: engine_version "${recipe.engine_version}" not in engine ${recipe.engine_id} versions`
    );
  }
}

const primaryByRecipe = new Map();
for (const run of runs) {
  if (!recipeById.has(run.recipe_id)) {
    errors.push(`Run ${run.id}: unknown recipe_id "${run.recipe_id}"`);
  } else {
    const recipe = recipeById.get(run.recipe_id);
    // The primary run must match the recipe's current version; preserved
    // non-primary runs may belong to a version listed in historical_versions.
    const allowedVersions = [recipe.version, ...(recipe.historical_versions ?? [])];
    if (run.is_primary && run.recipe_version !== recipe.version) {
      errors.push(
        `Run ${run.id}: primary recipe_version "${run.recipe_version}" != recipe.version "${recipe.version}"`
      );
    } else if (!run.is_primary && !allowedVersions.includes(run.recipe_version)) {
      errors.push(
        `Run ${run.id}: recipe_version "${run.recipe_version}" not in recipe versions [${allowedVersions.join(", ")}]`
      );
    }
    if (run.base_model_id !== recipe.base_model_id) {
      errors.push(
        `Run ${run.id}: base_model_id "${run.base_model_id}" != recipe ${run.recipe_id} base_model_id "${recipe.base_model_id}"`
      );
    }
    if (run.engine_id !== recipe.engine_id) {
      errors.push(
        `Run ${run.id}: engine_id "${run.engine_id}" != recipe ${run.recipe_id} engine_id "${recipe.engine_id}"`
      );
    }
  }

  const model = modelById.get(run.base_model_id);
  if (!model) {
    errors.push(`Run ${run.id}: unknown base_model_id "${run.base_model_id}"`);
  } else if (!model.versions.some((v) => v.version === run.model_version)) {
    errors.push(
      `Run ${run.id}: model_version "${run.model_version}" not in model ${run.base_model_id} versions`
    );
  }

  const engine = engineById.get(run.engine_id);
  if (!engine) {
    errors.push(`Run ${run.id}: unknown engine_id "${run.engine_id}"`);
  } else if (!engine.versions.some((v) => v.version === run.engine_version)) {
    errors.push(
      `Run ${run.id}: engine_version "${run.engine_version}" not in engine ${run.engine_id} versions`
    );
  }

  if (!authorById.has(run.tested_by) && run.tested_by !== "metaspan") {
    errors.push(`Run ${run.id}: tested_by "${run.tested_by}" is not a known author id`);
  }

  if (!Array.isArray(run.measurements)) {
    errors.push(`Run ${run.id}: measurements must be an array`);
  } else {
    const seenKey = new Set();
    for (const [mi, m] of run.measurements.entries()) {
      if (!benchmarkById.has(m.benchmark_id)) {
        errors.push(
          `Run ${run.id}: measurements[${mi}].benchmark_id "${m.benchmark_id}" not in benchmarks.json`
        );
        continue;
      }
      if (m.provenance !== "validated" && m.provenance !== "claimed") {
        errors.push(
          `Run ${run.id}: measurements[${mi}].provenance must be "validated" or "claimed"`
        );
      }
      if (m.provenance === "claimed" && (typeof m.source_url !== "string" || m.source_url.trim() === "")) {
        errors.push(
          `Run ${run.id}: measurements[${mi}] has provenance "claimed" but no non-empty source_url (claimed numbers must link to their upstream post/card)`
        );
      }
      const key = `${m.benchmark_id}::${m.provenance}::${m.subset ?? ""}`;
      if (seenKey.has(key)) {
        errors.push(
          `Run ${run.id}: duplicate measurement for ${m.benchmark_id} (${m.provenance}${m.subset ? ` / ${m.subset}` : ""})`
        );
      }
      seenKey.add(key);

      const suite = benchmarkById.get(m.benchmark_id);
      const outOfRange =
        m.score < suite.scale_min || (suite.scale_max != null && m.score > suite.scale_max);
      if (outOfRange) {
        errors.push(
          `Run ${run.id}: measurement ${m.benchmark_id} score ${m.score} outside suite scale [${suite.scale_min}, ${suite.scale_max ?? "∞"}]`
        );
      }
      if (m.unit != null && m.unit !== suite.unit) {
        errors.push(
          `Run ${run.id}: measurement ${m.benchmark_id} unit "${m.unit}" != suite unit "${suite.unit}"`
        );
      }
    }
  }

  if (run.media != null) {
    if (!Array.isArray(run.media)) {
      errors.push(`Run ${run.id}: media must be an array`);
    } else {
      const seenPath = new Set();
      for (const [i, item] of run.media.entries()) {
        const label = `Run ${run.id}: media[${i}]`;
        const p = item.path;
        if (typeof p !== "string" || !p.startsWith("public/")) {
          errors.push(`${label} path must be repo-relative and start with "public/" (got ${JSON.stringify(p)})`);
        } else if (!MEDIA_EXTENSIONS.has(extname(p).toLowerCase())) {
          errors.push(`${label} path must end in a supported image extension (got ${p})`);
        } else if (seenPath.has(p)) {
          errors.push(`${label} duplicates media path ${p}`);
        } else {
          if (!existsSync(join(root, p))) {
            errors.push(`${label} references a file that is not committed: ${p}`);
          }
          seenPath.add(p);
        }
        if (typeof item.alt !== "string" || item.alt.trim() === "") {
          errors.push(`${label} alt must be non-empty (images need accessible text)`);
        }
        if (item.caption != null && (typeof item.caption !== "string" || item.caption.trim() === "")) {
          errors.push(`${label} caption must be null or a non-empty string`);
        }
      }
    }
  }

  if (run.is_primary) {
    if (primaryByRecipe.has(run.recipe_id)) {
      errors.push(
        `Recipe ${run.recipe_id}: multiple primary runs (${primaryByRecipe.get(run.recipe_id)}, ${run.id})`
      );
    }
    primaryByRecipe.set(run.recipe_id, run.id);
  }
}

// Tier discipline: Tier 1 requires a quality-gate-passing primary run, and lemon
// ratings are only meaningful on passing Tier 1 recipes (claimed/watchlist entries stay unrated).
for (const recipe of recipes) {
  const primaryRunId = primaryByRecipe.get(recipe.id);
  const primaryRun = primaryRunId ? runs.find((r) => r.id === primaryRunId) : undefined;
  if (recipe.editorial?.tier === 1) {
    if (!primaryRun) {
      errors.push(`Recipe ${recipe.id}: Tier 1 recipe has no primary run`);
    } else if (!primaryRun.quality?.pass) {
      errors.push(
        `Recipe ${recipe.id}: Tier 1 recipe primary run ${primaryRun.id} fails the quality gate`
      );
    }
  }
  if (recipe.editorial?.rating_lemons != null && (recipe.editorial.tier !== 1 || !primaryRun?.quality?.pass)) {
    errors.push(
      `Recipe ${recipe.id}: rating_lemons requires a Tier 1 recipe with a passing primary run (tier ${recipe.editorial.tier}, primary ${primaryRun ? (primaryRun.quality?.pass ? "passing" : "failing") : "missing"})`
    );
  }
}

for (const entry of changelog) {
  for (const rid of entry.recipe_ids) {
    if (!recipeById.has(rid)) {
      errors.push(`Changelog ${entry.date}: unknown recipe_id "${rid}"`);
    }
  }
}

// Privacy lint: reject private LAN / home paths / internal hostnames in serialized data
const privacyPatterns = [
  { re: /\b10\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/, label: "private 10.x IP" },
  { re: /\b192\.168\.\d{1,3}\.\d{1,3}\b/, label: "private 192.168.x IP" },
  { re: /\/home\/[a-zA-Z0-9._-]+/, label: "local home path" },
  { re: /\b(spark[1-9]|OOMA)\b/, label: "internal hostname" },
  { re: /\b172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}\b/, label: "private 172.16-31.x IP" },
];
const dump = JSON.stringify({ authors, models, engines, recipes, runs, benchmarks, changelog });
for (const { re, label } of privacyPatterns) {
  if (re.test(dump)) errors.push(`Privacy violation: found ${label} in data/*.json`);
}

if (errors.length) fail(errors);

const coverage = benchmarks.map((b) => {
  const n = runs.filter((r) => r.measurements?.some((m) => m.benchmark_id === b.id)).length;
  return `${b.id}=${n}`;
});

console.log("✓ LLemon data validation passed");
console.log(`  authors=${authors.length} models=${models.length} engines=${engines.length}`);
console.log(`  recipes=${recipes.length} runs=${runs.length} benchmarks=${benchmarks.length} changelog=${changelog.length}`);
console.log(`  coverage: ${coverage.join(" ")}`);
