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
  params_total_b: number;
  params_active_b: number;
  hf_url: string;
  license: string;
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
  author_id: string;
  base_model_id: string;
  model_version: string;
  engine_id: string;
  engine_version: string;
  source: {
    post_url?: string | null;
    repo_url?: string | null;
    hf_checkpoint_url?: string | null;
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
  hardware_profile: "dgx-spark-gb10-128gb";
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
