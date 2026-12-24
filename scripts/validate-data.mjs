#!/usr/bin/env node
/**
 * Build-time validation: JSON Schema + referential integrity for LLemon data.
 * Versions must resolve to upstream engine/model version entries — never invented.
 */
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");
const dataDir = join(root, "data");
const schemaDir = join(root, "schemas");

const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);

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
validateCollection("changelog", changelog, validators.changelog);

const authorById = new Map(authors.map((a) => [a.id, a]));
const modelById = new Map(models.map((m) => [m.id, m]));
const engineById = new Map(engines.map((e) => [e.id, e]));
const recipeById = new Map(recipes.map((r) => [r.id, r]));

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
    if (run.recipe_version !== recipe.version) {
      // Allow historical runs pinned to prior recipe versions only if they match recipe.version for Phase 1
      // Primary invariant: recipe_version must equal the recipe's declared upstream version for seed data
      if (run.is_primary && run.recipe_version !== recipe.version) {
        errors.push(
          `Run ${run.id}: primary run recipe_version "${run.recipe_version}" != recipe.version "${recipe.version}"`
        );
      }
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
    // tested_by should resolve to an author id when possible
    errors.push(`Run ${run.id}: tested_by "${run.tested_by}" is not a known author id`);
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
  { re: /\b(spark1|spark2|OOMA)\b/, label: "internal hostname" },
];
const dump = JSON.stringify({ authors, models, engines, recipes, runs, changelog });
for (const { re, label } of privacyPatterns) {
  if (re.test(dump)) errors.push(`Privacy violation: found ${label} in data/*.json`);
}

if (errors.length) fail(errors);

console.log("✓ LLemon data validation passed");
console.log(`  authors=${authors.length} models=${models.length} engines=${engines.length}`);
console.log(`  recipes=${recipes.length} runs=${runs.length} changelog=${changelog.length}`);
