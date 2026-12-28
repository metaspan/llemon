import authorsJson from "../../data/authors.json";
import modelsJson from "../../data/models.json";
import enginesJson from "../../data/engines.json";
import recipesJson from "../../data/recipes.json";
import runsJson from "../../data/runs.json";
import benchmarksJson from "../../data/benchmarks.json";
import changelogJson from "../../data/changelog.json";
import type {
  Author,
  BaseModel,
  BenchmarkMeasurement,
  BenchmarkRun,
  BenchmarkSuite,
  ChangelogEntry,
  Engine,
  EngineVersion,
  LeaderboardRow,
  MeasurementProvenance,
  Recipe,
} from "./types";

export const authors = authorsJson as Author[];
export const models = modelsJson as BaseModel[];
export const engines = enginesJson as Engine[];
export const recipes = recipesJson as Recipe[];
export const runs = runsJson as BenchmarkRun[];
export const benchmarks = benchmarksJson as BenchmarkSuite[];
export const changelog = changelogJson as ChangelogEntry[];

export const DEFAULT_QUALITY_METRIC = "reasoning-10";
export const DEFAULT_COMPARE_METRIC = "tps-1-stream";

/**
 * Recognized suites that can stand in for the 10-item reasoning/code/CoT gate
 * when a run's gate scores were never measured but a validated measurement on
 * one of these suites establishes a quality bar (e.g. MMLU 5-shot on DGX Spark).
 */
export const GATE_FALLBACK_SUITES = ["mmlu-5shot"];

/** Validated gate-fallback measurement for a run with no 10-item scores (full suite preferred over subsets). */
export function gateFallbackMeasurement(
  run: BenchmarkRun | null | undefined
): BenchmarkMeasurement | null {
  if (!run?.measurements?.length) return null;
  const { reasoning_10: r, code_10: c, cot_10: t } = run.quality;
  if (r != null || c != null || t != null) return null;
  for (const id of GATE_FALLBACK_SUITES) {
    const list = run.measurements.filter(
      (m) => m.benchmark_id === id && m.provenance === "validated"
    );
    const m = list.find((m) => m.subset == null || m.subset === "") ?? list[0];
    if (m) return m;
  }
  return null;
}

/** Display label for a gate-fallback measurement, e.g. "MMLU (5-shot): 82.55%" or with a subset caveat. */
export function gateFallbackLabel(measurement: BenchmarkMeasurement | null): string | null {
  if (!measurement) return null;
  const suite = benchmarkById.get(measurement.benchmark_id) ?? null;
  const axis = suite ? suiteAxisLabel(suite) : measurement.benchmark_id;
  const score = formatMeasurementScore(measurement, suite);
  return measurement.subset ? `${axis}: ${score} · ${measurement.subset} subset` : `${axis}: ${score}`;
}

export const authorById = new Map(authors.map((a) => [a.id, a]));
export const modelById = new Map(models.map((m) => [m.id, m]));
export const engineById = new Map(engines.map((e) => [e.id, e]));
export const recipeById = new Map(recipes.map((r) => [r.id, r]));
export const benchmarkById = new Map(benchmarks.map((b) => [b.id, b]));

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

function pickMeasurement(
  list: BenchmarkMeasurement[],
  benchmarkId: string,
  provenance?: MeasurementProvenance
): BenchmarkMeasurement | null {
  const filtered = list.filter(
    (m) => m.benchmark_id === benchmarkId && (provenance == null || m.provenance === provenance)
  );
  if (!filtered.length) return null;
  // Prefer code / null subset over prose / named variants for paired charts
  const prefer = filtered.find((m) => !m.subset || m.subset === "code" || m.subset === "standard");
  return prefer ?? filtered[0];
}

export function measurementFor(
  run: BenchmarkRun | null | undefined,
  benchmarkId: string,
  provenance: MeasurementProvenance = "validated"
): BenchmarkMeasurement | null {
  if (!run?.measurements?.length) return null;
  return pickMeasurement(run.measurements, benchmarkId, provenance);
}

/** Recipe-level claimed/validated pair for a suite (primary preferred for validated). */
export function recipeMeasurementPair(recipeId: string, benchmarkId: string) {
  const recipeRuns = runsForRecipe(recipeId);
  const primary = recipeRuns.find((r) => r.is_primary) ?? null;
  const validated =
    (primary && measurementFor(primary, benchmarkId, "validated")) ||
    recipeRuns.map((r) => measurementFor(r, benchmarkId, "validated")).find(Boolean) ||
    null;

  let claimed: BenchmarkMeasurement | null = null;
  if (primary) claimed = measurementFor(primary, benchmarkId, "claimed");
  if (!claimed) {
    for (const r of recipeRuns) {
      claimed = measurementFor(r, benchmarkId, "claimed");
      if (claimed) break;
    }
  }

  return { validated, claimed };
}

export function formatMeasurementScore(
  measurement: BenchmarkMeasurement | null,
  suite?: BenchmarkSuite | null
): string {
  if (!measurement) return "Not measured";
  const unit = measurement.unit ?? suite?.unit ?? "";
  if (unit === "%") return `${measurement.score}%`;
  if (unit === "tok/s") return `${measurement.score} tok/s`;
  if (unit === "/10" || unit === "/12") {
    const max = measurement.max_score ?? suite?.scale_max ?? (unit === "/10" ? 10 : 12);
    return `${measurement.score}/${max}`;
  }
  if (measurement.max_score != null) return `${measurement.score}/${measurement.max_score}`;
  return String(measurement.score);
}

/** Compact selector / axis label, e.g. "Reasoning /10", "GSM8K %", "1-Stream tok/s". */
export function suiteAxisLabel(suite: BenchmarkSuite): string {
  if (suite.id === "tps-1-stream") return "1-Stream Throughput (tok/s)";
  if (suite.id === "tps-4-stream") return "4-Stream Throughput (tok/s)";
  if (suite.id === "mmlu-5shot") return "MMLU (5-shot)";
  if (suite.unit === "%") return `${shortSuiteName(suite)} %`;
  if (suite.unit === "/10") return `${shortSuiteName(suite)} /10`;
  if (suite.unit === "/12") return `${shortSuiteName(suite)} /12`;
  if (suite.unit === "tok/s") return `${suite.name} (tok/s)`;
  return suite.name;
}

function shortSuiteName(suite: BenchmarkSuite): string {
  if (suite.id === "reasoning-10") return "Reasoning";
  if (suite.id === "code-10") return "Code";
  if (suite.id === "cot-10") return "CoT";
  if (suite.id === "mmlu-5shot") return "MMLU (5-shot)";
  return suite.name;
}

export function suiteCoverageCount(
  benchmarkId: string,
  provenance?: MeasurementProvenance
): number {
  return runs.filter((r) =>
    r.measurements?.some(
      (m) =>
        m.benchmark_id === benchmarkId && (provenance == null || m.provenance === provenance)
    )
  ).length;
}

export function suitePrimaryCoverageCount(benchmarkId: string): number {
  return runs.filter(
    (r) =>
      r.is_primary &&
      r.measurements?.some((m) => m.benchmark_id === benchmarkId && m.provenance === "validated")
  ).length;
}

export type QualityMetricOption = {
  id: string;
  label: string;
  coverage: number;
  ready: boolean;
  suite: BenchmarkSuite;
};

/** Quality suites for the Home Pareto / leaderboard selector (excludes throughput). */
export function qualityMetricOptions(): QualityMetricOption[] {
  return benchmarks
    .filter((s) => s.category !== "throughput")
    .map((suite) => {
      const coverage = suiteCoverageCount(suite.id, "validated");
      return {
        id: suite.id,
        label: suiteAxisLabel(suite),
        coverage,
        ready: coverage === 0,
        suite,
      };
    });
}

/** Suites available in the Claimed vs Validated chart (any with claimed or validated data, plus catalog). */
export function compareMetricOptions(): QualityMetricOption[] {
  const preferred = [
    "tps-1-stream",
    "tps-4-stream",
    "reasoning-10",
    "gsm8k",
    "realmark",
    "lm-bench",
    "sparkmodelbench",
    "chronos",
    "tool-eval-hard",
    "code-10",
    "cot-10",
  ];
  const ordered = [
    ...preferred.map((id) => benchmarks.find((b) => b.id === id)).filter(Boolean),
    ...benchmarks.filter((b) => !preferred.includes(b.id)),
  ] as BenchmarkSuite[];

  return ordered.map((suite) => {
    const coverage =
      suiteCoverageCount(suite.id, "validated") + suiteCoverageCount(suite.id, "claimed");
    return {
      id: suite.id,
      label: suiteAxisLabel(suite),
      coverage,
      ready: coverage === 0,
      suite,
    };
  });
}

export type CompareRow = {
  recipeId: string;
  title: string;
  short: string;
  quant: string;
  href: string;
  claimed: number | null;
  validated: number | null;
  claimedNotes: string | null;
  validatedNotes: string | null;
  sourceUrl: string | null;
  status: "both" | "claimed_only" | "validated_only";
};

export function buildCompareRows(benchmarkId: string): CompareRow[] {
  const rows: CompareRow[] = [];
  for (const recipe of recipes) {
    const { claimed, validated } = recipeMeasurementPair(recipe.id, benchmarkId);
    if (!claimed && !validated) continue;
    const engine = engineById.get(recipe.engine_id);
    const short =
      recipe.editorial.status === "resident"
        ? "REXL3"
        : engine?.name === "ALDRISE"
          ? recipe.id.includes("v8-3")
            ? "ALDRISE v8.3"
            : "ALDRISE"
          : engine?.name === "TensorFold"
            ? "TensorFold"
            : engine?.name ?? recipe.id;
    rows.push({
      recipeId: recipe.id,
      title: recipe.title,
      short,
      quant: recipe.quant_label,
      href: `recipes/${recipe.id}/`,
      claimed: claimed?.score ?? null,
      validated: validated?.score ?? null,
      claimedNotes: claimed?.notes ?? null,
      validatedNotes: validated?.notes ?? null,
      sourceUrl: claimed?.source_url ?? null,
      status: claimed && validated ? "both" : claimed ? "claimed_only" : "validated_only",
    });
  }
  return rows;
}

export function recipeHasClaimedAndValidated(recipeId: string): boolean {
  const recipeRuns = runsForRecipe(recipeId);
  const claimedIds = new Set<string>();
  const validatedIds = new Set<string>();
  for (const run of recipeRuns) {
    for (const m of run.measurements ?? []) {
      if (m.provenance === "claimed") claimedIds.add(m.benchmark_id);
      if (m.provenance === "validated") validatedIds.add(m.benchmark_id);
    }
  }
  for (const id of claimedIds) {
    if (validatedIds.has(id)) return true;
  }
  return claimedIds.size > 0 && validatedIds.size > 0;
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
  const quality = (r: LeaderboardRow) =>
    measurementFor(r.primaryRun, DEFAULT_QUALITY_METRIC, "validated")?.score ??
    r.primaryRun?.quality.reasoning_10 ??
    0;

  t1.sort((a, b) => {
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
  if (r == null && c == null && t == null) {
    const fallbackLabel = gateFallbackLabel(gateFallbackMeasurement(run));
    if (fallbackLabel) return fallbackLabel;
  }
  return `${r ?? "—"}/${c ?? "—"}/${t ?? "—"}`;
}

const HARDWARE_PROFILE_LABELS: Record<BenchmarkRun["hardware_profile"], string> = {
  "dgx-spark-gb10-128gb": "DGX Spark GB10 · 128 GB",
  remote: "Remote endpoint · hardware not stated",
  "gb300-tp4": "GB300 TP4",
  unknown: "Hardware not stated",
};

export function hardwareProfileLabel(profile: BenchmarkRun["hardware_profile"]): string {
  return HARDWARE_PROFILE_LABELS[profile];
}

export function enrichedMeasurements(run: BenchmarkRun) {
  return (run.measurements ?? []).map((m) => ({
    measurement: m,
    suite: benchmarkById.get(m.benchmark_id) ?? null,
    label: formatMeasurementScore(m, benchmarkById.get(m.benchmark_id)),
  }));
}
