import authorsJson from "../../data/authors.json";
import modelsJson from "../../data/models.json";
import enginesJson from "../../data/engines.json";
import recipesJson from "../../data/recipes.json";
import runsJson from "../../data/runs.json";
import changelogJson from "../../data/changelog.json";
import type {
  Author,
  BaseModel,
  BenchmarkRun,
  ChangelogEntry,
  Engine,
  EngineVersion,
  LeaderboardRow,
  Recipe,
} from "./types";

export const authors = authorsJson as Author[];
export const models = modelsJson as BaseModel[];
export const engines = enginesJson as Engine[];
export const recipes = recipesJson as Recipe[];
export const runs = runsJson as BenchmarkRun[];
export const changelog = changelogJson as ChangelogEntry[];

export const authorById = new Map(authors.map((a) => [a.id, a]));
export const modelById = new Map(models.map((m) => [m.id, m]));
export const engineById = new Map(engines.map((e) => [e.id, e]));
export const recipeById = new Map(recipes.map((r) => [r.id, r]));

export function runsForRecipe(recipeId: string): BenchmarkRun[] {
  return runs
    .filter((r) => r.recipe_id === recipeId)
    .sort((a, b) => {
      if (a.is_primary !== b.is_primary) return a.is_primary ? -1 : 1;
      return b.date.localeCompare(a.date);
    });
}

export function primaryRun(recipeId: string): BenchmarkRun | null {
  return runs.find((r) => r.recipe_id === recipeId && r.is_primary) ?? null;
}

export function engineVersionMeta(engineId: string, version: string): EngineVersion | null {
  const engine = engineById.get(engineId);
  return engine?.versions.find((v) => v.version === version) ?? null;
}

export function formatEngineVersion(engineId: string, version: string): string {
  const meta = engineVersionMeta(engineId, version);
  if (meta?.commit_sha) return `${version} (${meta.commit_sha})`;
  return version;
}

export function preferredAuthorHref(author: Author): string | null {
  return author.links.x || author.links.github || author.links.web || author.links.huggingface || null;
}

export function buildLeaderboard(): LeaderboardRow[] {
  return recipes.map((recipe) => {
    const author = authorById.get(recipe.author_id)!;
    const engine = engineById.get(recipe.engine_id)!;
    const model = modelById.get(recipe.base_model_id)!;
    const primary = primaryRun(recipe.id);
    const verified = primary != null;
    const qualityPass = primary?.quality.pass === true;
    return {
      recipe,
      author,
      engine,
      model,
      primaryRun: primary,
      verified,
      qualityPass,
    };
  });
}

/** Tier 1: measured + quality pass, ranked. Tier 2: measured fail/untested. Tier 3: claims/watchlist unranked. */
export function tierBuckets(rows: LeaderboardRow[]) {
  const t1: LeaderboardRow[] = [];
  const t2: LeaderboardRow[] = [];
  const t3: LeaderboardRow[] = [];

  for (const row of rows) {
    const { recipe, verified, qualityPass } = row;
    if (recipe.editorial.tier === 3 || recipe.editorial.status === "watchlist") {
      t3.push(row);
      continue;
    }
    if (verified && qualityPass && recipe.editorial.tier === 1) {
      t1.push(row);
      continue;
    }
    if (verified && !qualityPass) {
      t2.push(row);
      continue;
    }
    if (!verified && recipe.editorial.tier <= 2) {
      t2.push(row);
      continue;
    }
    t3.push(row);
  }

  const speed = (r: LeaderboardRow) => r.primaryRun?.throughput.code_1_tps ?? 0;
  const quality = (r: LeaderboardRow) => r.primaryRun?.quality.reasoning_10 ?? 0;

  t1.sort((a, b) => {
    // Resident first, then quality, then code 1-stream speed
    const aRes = a.recipe.editorial.status === "resident" ? 1 : 0;
    const bRes = b.recipe.editorial.status === "resident" ? 1 : 0;
    if (aRes !== bRes) return bRes - aRes;
    if (quality(a) !== quality(b)) return quality(b) - quality(a);
    return speed(b) - speed(a);
  });

  return { tier1: t1, tier2: t2, tier3: t3 };
}

export function latestChangelog(n = 3): ChangelogEntry[] {
  return [...changelog].sort((a, b) => b.date.localeCompare(a.date)).slice(0, n);
}

export function qualityScoreLabel(run: BenchmarkRun | null): string {
  if (!run) return "—";
  const { reasoning_10: r, code_10: c, cot_10: t } = run.quality;
  return `${r ?? "—"}/${c ?? "—"}/${t ?? "—"}`;
}
