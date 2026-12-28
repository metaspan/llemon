export type AuthorLinks = {
  x?: string | null;
  github?: string | null;
  huggingface?: string | null;
  web?: string | null;
};

export type Author = {
  id: string;
  name: string;
  handle: string;
  bio?: string | null;
  links: AuthorLinks;
};

export type ModelVersion = {
  version: string;
  checkpoint: string;
  precision_note?: string | null;
  hf_url?: string | null;
};

export type BaseModel = {
  id: string;
  name: string;
  family: string;
  architecture: string;
  params_total_b: number | null;
  params_active_b: number | null;
  hf_url: string | null;
  license: string | null;
  versions: ModelVersion[];
};

export type EngineVersion = {
  version: string;
  tag: string;
  commit_sha?: string | null;
  release_url?: string | null;
  released_at?: string | null;
  notes?: string | null;
};

export type Engine = {
  id: string;
  name: string;
  repo_url?: string | null;
  license: string;
  sm121_support: "native" | "patched" | "unknown" | "partial";
  versions: EngineVersion[];
};

export type Recipe = {
  id: string;
  title: string;
  version: string;
  /** Earlier recipe versions that preserved non-primary runs were tested at. */
  historical_versions?: string[];
  author_id: string;
  base_model_id: string;
  model_version: string;
  engine_id: string;
  engine_version: string;
  /** Concise quantization label from the real stack (e.g. EXL3 5.89 bpw (+ 4.00 bpw draft)). */
  quant_label: string;
  source: {
    post_url?: string | null;
    repo_url?: string | null;
    hf_checkpoint_url?: string | null;
    audit_source_url?: string | null;
    published_at: string;
  };
  stack: {
    precision: {
      experts?: string | null;
      dense?: string | null;
      kv?: string | null;
      lm_head?: string | null;
      ngram?: string | null;
    };
    drafter: {
      type: string;
      checkpoint?: string | null;
      notes?: string | null;
    };
    launch_flags?: string | null;
    patches: string[];
  };
  editorial: {
    tier: 1 | 2 | 3;
    status: "resident" | "recommended" | "evaluated" | "watchlist" | "skipped" | "retired";
    verdict_summary: string;
    commentary: string;
    /** 1–2 sentence engineering explanation for DGX Spark GB10. */
    how_it_works: string;
    /** Concrete techniques / novel tricks. */
    tricks: string[];
    /** Concrete trade-offs (quality, memory, modality, concurrency, …). */
    compromises: string[];
    quality_risks: string[];
    x_draft: string;
    /** 0–5 in 0.5 steps; null = unrated (watchlist / unmeasured) */
    rating_lemons: number | null;
  };
  claimed_metrics: Array<{
    by: "author";
    metric: string;
    value: string | number;
    note?: string | null;
  }>;
};

export type BenchmarkCategory =
  | "quality_gate"
  | "math"
  | "reasoning"
  | "coding"
  | "instruction"
  | "agentic"
  | "general"
  | "throughput";

export type BenchmarkUnit = "%" | "/10" | "/12" | "score" | "tok/s";

export type MeasurementProvenance = "validated" | "claimed";

export type BenchmarkSuite = {
  id: string;
  name: string;
  category: BenchmarkCategory;
  harness: string;
  unit: BenchmarkUnit;
  scale_min: number;
  /** Null when the harness reports an open-ended score with no recorded ceiling. */
  scale_max: number | null;
  higher_is_better: boolean;
  url: string | null;
  description: string;
};

export type BenchmarkMeasurement = {
  benchmark_id: string;
  score: number;
  max_score?: number | null;
  unit?: BenchmarkUnit | null;
  provenance: MeasurementProvenance;
  source_url?: string | null;
  subset?: string | null;
  harness_version?: string | null;
  notes?: string | null;
};

export type RunMediaProvenance = "validated" | "claimed" | "upstream";

/** An original image published with a run (e.g. a harness chart). Never a regenerated substitute. */
export type RunMedia = {
  /** Repo-relative source path, e.g. public/realmark/muse-glimmer-c1.png */
  path: string;
  alt: string;
  caption?: string | null;
  provenance?: RunMediaProvenance | null;
};

export type BenchmarkRun = {
  id: string;
  recipe_id: string;
  recipe_version: string;
  base_model_id: string;
  model_version: string;
  engine_id: string;
  engine_version: string;
  config_label: string;
  date: string;
  hardware_profile: "dgx-spark-gb10-128gb" | "remote" | "gb300-tp4" | "unknown";
  tested_by: string;
  is_primary: boolean;
  quality: {
    pass: boolean;
    reasoning_10: number | null;
    code_10: number | null;
    cot_10: number | null;
    gsm8k_pct?: number | null;
    notes?: string | null;
  };
  /** Pluggable suite scores — only verified numbers; never invent unmeasured suites. */
  measurements: BenchmarkMeasurement[];
  throughput: {
    prose_1_tps?: number | null;
    code_1_tps?: number | null;
    prose_4_tps?: number | null;
    code_4_tps?: number | null;
    conc8_agg_tps?: number | null;
    max_slots?: number | null;
  };
  latency: {
    ttft_8k_s?: number | null;
    ttft_32k_s?: number | null;
  };
  memory: {
    peak_gib: number | null;
    headroom_128g_gib: number | null;
  };
  speculation: {
    accept_rate?: number | null;
    mean_accepted_len?: number | null;
    tok_per_step?: number | null;
  };
  /** Run-level caveats and telemetry that don't fit the structured fields. */
  notes?: string | null;
  /** Original images published with the run (harness charts, screenshots). */
  media?: RunMedia[] | null;
};

export type ChangelogEntry = {
  date: string;
  headline: string;
  verdict: "adopted" | "watchlist" | "skipped" | "no_change";
  recipe_ids: string[];
  summary: string;
  source_links: string[];
};

export type LeaderboardRow = {
  recipe: Recipe;
  author: Author;
  engine: Engine;
  model: BaseModel;
  primaryRun: BenchmarkRun | null;
  verified: boolean;
  qualityPass: boolean;
};
