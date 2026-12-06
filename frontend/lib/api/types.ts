/**
 * Shared TypeScript Contracts for NeuroRoute AI Frontend APIs
 */

export interface RedactionTelemetry {
  active: boolean;
  redacted_count: number;
  secret_count: number;
  pii_count: number;
  categories: Record<string, number>;
  sources: string[];
  blocked: boolean;
  samples?: Array<{
    category: string;
    source: string;
    masked_preview: string;
  }>;
}

export interface ExecutionResponse {
  request_id: string;
  execution_id: string;
  status: string;
  task_type: string;
  complexity_level: number;
  complexity_score: number;
  selected_components: string[];
  total_latency: number;
  total_tokens: number;
  estimated_cost: number;
  confidence_score: number;
  final_answer: string | null;
  termination_reason: string | null;
  provider_mode?: string;
  auth_notice?: string;
  fallback_triggered?: boolean;
  intended_model?: string | null;
  fallback_reason?: string | null;
  session_id?: string | null;
  memory_turn_count?: number;
  memory_compacted?: boolean;
  cache_hit?: boolean;
  cache_type?: string | null;
  cache_similarity?: number | null;
  cost_saved_usd?: number;
  consensus_result?: {
    active: boolean;
    agreement_score: number;
    contradictions: string[];
    candidates: Array<{
      agent: string;
      provider: string;
      model_name: string;
      latency_ms: number;
      cost_usd: number;
      preview: string;
    }>;
  } | null;
  redaction_telemetry?: RedactionTelemetry | null;
  persisted?: boolean;
  persistence_error?: string | null;
  execution_graph: {
    nodes: any[];
    edges: any[];
  };
}

export interface ExecutionTrace15 {
  request_id: string;
  execution_id: string;
  prompt?: string;
  model_name?: string;
  provider?: string;
  provider_mode?: string;
  complexity_classification: {
    level: number;
    score: number;
    task_type: string;
  };
  routing_decision: {
    strategy: string;
    explanation: string;
  };
  selected_components: string[];
  model_calls: any[];
  tool_calls: any[];
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  component_latency: Record<string, number>;
  total_latency_ms: number;
  estimated_cost_usd: number;
  confidence: {
    score: number;
    details: any;
  };
  verification: any;
  escalation: any;
  final_result: string | null;
  termination_reason: string;
  redaction_telemetry?: RedactionTelemetry | null;
  fallback_triggered?: boolean;
  intended_model?: string | null;
  fallback_reason?: string | null;
  status: string;
  completed_at: string | null;
}

export interface ExecutionListItem {
  execution_id: string;
  request_id: string;
  status: string;
  prompt_snippet: string;
  task_type: string;
  complexity_level: number;
  strategy: string;
  latency_ms: number;
  cost_usd: number;
  tokens: number;
  confidence: number;
  started_at: string | null;
  completed_at: string | null;
}

export interface ExecutionGraphData {
  execution_id: string;
  execution?: {
    request_id: string;
    prompt: string;
    task_type: string;
    complexity_level: number;
    strategy: string;
    status: string;
    total_latency_ms: number;
    total_cost_usd: number;
    confidence_score: number;
    total_tokens: number;
    started_at: string;
    final_answer?: string;
  };
  nodes: any[];
  edges: any[];
  count: number;
}

export interface TelemetryPoint {
  time: string;
  timestamp: string;
  latency: number;
  cost: number;
  tokens: number;
  confidence: number;
  strategy?: string;
  execution_id?: string;
}

export interface RoutingTierSlice {
  name: string;
  tier: string;
  count: number;
  value: number;
}

export interface ToolEcosystemItem {
  id: string;
  name: string;
  sub: string;
  tag: string;
  color: string;
  avg_latency_ms: number;
  call_count: number;
  status: "active" | "standby";
}

export interface KpiMetrics {
  p50_latency_ms: number;
  cost_savings_pct: number;
  speedup_pct: number;
  sparkline_latencies: number[];
  sparkline_costs: number[];
}

export interface LatencyBucket {
  bucket: string;
  count: number;
  percentage: number;
}

export interface PathwayEfficiencyItem {
  strategy: string;
  raw_strategy?: string;
  category: string;
  cost: number;
  avg_latency_ms: number;
  invocations: number;
  savings_pct: number;
  tokens_avg: number;
}

export interface AnalyticsSummary {
  total_executions: number;
  total_cost_usd: number;
  avg_latency_ms: number;
  total_tokens: number;
  avg_confidence: number;
  success_rate_pct?: number;
  status_distribution: Record<string, number>;
  timeline?: TelemetryPoint[];
  routing_distribution?: RoutingTierSlice[];
  tools_ecosystem?: ToolEcosystemItem[];
  latency_percentiles?: {
    p50_ms: number;
    p90_ms: number;
    p99_ms: number;
    buckets: LatencyBucket[];
  };
  pathway_efficiency?: PathwayEfficiencyItem[];
  kpi_metrics?: KpiMetrics;
  cache_stats?: {
    entries: number;
    cache_hits: number;
    cache_hit_rate_pct: number;
    total_cost_saved_usd: number;
    backend?: string;
  };
}

export interface BaselineTierOption {
  tier_value: string;
  provider_tier: string;
  model_id: string;
  display_name: string;
  label: string;
  input_cost_per_million: number;
  output_cost_per_million: number;
}

export interface BenchmarkTestCase {
  id: string;
  category: string;
  prompt: string;
  expected_type: string;
  ground_truth: any;
  tolerance: number;
  has_attachments: boolean;
  rubric: any;
}

export interface DetailedTestComparison {
  test_id: string;
  category: string;
  prompt: string;
  fixed_baseline: {
    model_name: string;
    quality_score: number;
    passed: boolean;
    eval_details: string;
    cost_usd: number;
    latency_ms: number;
    tokens: number;
    output_preview: string;
    output_full?: string;
  };
  adaptive_neuroroute: {
    execution_id?: string | null;
    model_name: string;
    model_tier_used: string;
    routing_strategy?: string;
    tools_used: string[];
    quality_score: number;
    passed: boolean;
    eval_details: string;
    cost_usd: number;
    latency_ms: number;
    tokens: number;
    confidence_score: number;
    escalated: boolean;
    output_preview: string;
    output_full?: string;
  };
}

export interface CategoryBreakdownEntry {
  count: number;
  baseline_quality: number;
  adaptive_quality: number;
  baseline_pass_count?: number;
  adaptive_pass_count?: number;
  baseline_cost_usd: number;
  adaptive_cost_usd: number;
  cost_savings_pct: number;
  baseline_latency_ms?: number;
  adaptive_latency_ms?: number;
  speedup_pct?: number;
}

export interface BenchmarkComparison {
  run_id: string;
  status: string;
  sample_size: number;
  started_at: string;
  completed_at: string;
  baseline_model_tier?: string;
  baseline_model_name?: string;
  trade_offs: {
    sample_size: number;
    baseline_model_tier: string;
    baseline_model_name?: string;
    aggregate_metrics: {
      quality: {
        baseline_avg: number;
        adaptive_avg: number;
        quality_parity_pct: number;
      };
      cost: {
        baseline_avg_usd: number;
        adaptive_avg_usd: number;
        total_baseline_usd: number;
        total_adaptive_usd: number;
        cost_savings_pct: number;
      };
      latency: {
        baseline_avg_ms: number;
        adaptive_avg_ms: number;
        speedup_pct: number;
      };
      tokens: {
        baseline_avg_tokens: number;
        adaptive_avg_tokens: number;
        token_savings_pct: number;
      };
      reliability: {
        baseline_success_rate: number;
        adaptive_success_rate: number;
        baseline_pass_count?: number;
        adaptive_pass_count?: number;
        escalation_rate: number;
        efficiency_ratio: number;
      };
    };
    category_breakdown: Record<string, CategoryBreakdownEntry>;
    disclosure: string;
  };
  detailed_results?: DetailedTestComparison[];
}

export interface BenchmarkRunSummary {
  id: string;
  run_id: string;
  dataset_name: string;
  sample_size: number;
  baseline_tier: string;
  baseline_model_name: string;
  quality_parity_pct?: number | null;
  cost_savings_pct?: number | null;
  speedup_pct?: number | null;
  status: string;
  started_at: string | null;
  completed_at: string | null;
}

export interface HealthCheckData {
  status: "healthy" | "degraded" | "error";
  timestamp: string;
  app_name: string;
  version: string;
  environment: string;
  database: {
    status: string;
    engine: string;
    message?: string | null;
  };
  providers: {
    gemini: string;
    groq: string;
    openrouter: string;
  };
}

export interface StreamInferenceHandlers {
  signal?: AbortSignal;
  onEvent?: (eventType: string, payload: any, fullEvent?: any) => void;
  onToken?: (delta: string) => void;
}

export interface ModelRegistryItem {
  model_id: string;
  provider: "google" | "groq" | "openrouter" | string;
  display_name: string;
  tier: string;
  capabilities: string[];
  context_window: number;
  input_cost_per_million: number;
  output_cost_per_million: number;
  availability: string;
  enabled: boolean;
  description: string;
  live_status?: string;
  total_calls?: number;
  avg_latency_ms?: number;
  tokens_processed?: number;
  circuit_state?: "CLOSED" | "OPEN" | "HALF_OPEN" | string;
  cooldown_remaining_s?: number;
  p95_latency_ms?: number | null;
  rpm_1m?: number;
  rpd_count?: number;
  open_reason?: string | null;
}

export interface ToolRegistryItem {
  tool_id: string;
  id?: string;
  name: string;
  component_type: string;
  type?: string;
  description: string;
  capabilities: string[];
  input_schema?: Record<string, any>;
  output_schema?: Record<string, any>;
  estimated_latency_ms: number;
  cost_per_call_usd: number;
  availability: string;
  enabled: boolean;
  safety_rules?: string;
  avg_latency_ms?: number;
  call_count?: number;
  status?: string;
}

export interface SystemTableStatus {
  name: string;
  count: number;
}

export interface SystemProviderConfig {
  provider_name: string;
  status: string;
  key_masked: string;
  key_format: string;
  models_configured: string[];
  p50_latency_estimate: string;
  notice?: string | null;
}

export interface SystemGuardrailsConfig {
  max_escalations: number;
  execution_timeout_sec: number;
  python_sandbox_timeout_sec: number;
  token_ceiling: number;
  max_cost_per_request_usd: number;
  max_model_calls: number;
  max_tool_calls: number;
}

export interface PricingTierRates {
  input_usd_per_million: number;
  output_usd_per_million: number;
}

export interface SystemStatusData {
  app_name: string;
  version: string;
  environment: string;
  debug: boolean;
  server_time: string;
  database: {
    status: string;
    engine: string;
    host_type: string;
    tables: SystemTableStatus[];
    total_records: number;
  };
  providers: Record<string, SystemProviderConfig>;
  guardrails: SystemGuardrailsConfig;
  pricing: Record<string, Record<string, PricingTierRates>>;
  security_boundaries: Array<{ name: string; rule: string }>;
  circuit_breakers?: Record<string, any>;
  governance_toggles?: {
    pii_firewall_enabled: boolean;
    pii_mask_emails: boolean;
    pii_mask_phones: boolean;
    pii_strict_block: boolean;
    allow_auto_escalation: boolean;
    enable_semantic_cache: boolean;
    enable_bandit_routing: boolean;
  };
}

export interface GovernanceSettingsData {
  max_escalations: number;
  execution_timeout_sec: number;
  python_sandbox_timeout_sec: number;
  token_ceiling: number;
  max_cost_per_request_usd: number;
  max_model_calls: number;
  max_tool_calls: number;
  pii_firewall_enabled: boolean;
  pii_mask_emails: boolean;
  pii_mask_phones: boolean;
  pii_strict_block: boolean;
  allow_auto_escalation: boolean;
  enable_semantic_cache: boolean;
  enable_bandit_routing: boolean;
  updated_at?: string | null;
}

export interface PingResponseData {
  database_status: string;
  database_ping_ms: number;
  gemini_status: string;
  gemini_ping_ms: number;
  groq_status: string;
  groq_ping_ms: number;
  timestamp: string;
}

export interface BanditArmStat {
  context_bucket: string;
  model_id: string;
  alpha: number;
  beta: number;
  pulls: number;
  positive_count: number;
  negative_count: number;
  win_rate_pct: number;
  avg_reward: number;
}

export interface BanditRewardPoint {
  step: string;
  timestamp: string;
  reward: number;
  cumulative_avg_reward: number;
  model_id: string;
  context_bucket: string;
  rating: number;
}

export interface BanditAnalyticsData {
  total_feedback: number;
  positive_count: number;
  negative_count: number;
  positive_rate_pct: number;
  avg_reward: number;
  arm_stats: BanditArmStat[];
  reward_timeline: BanditRewardPoint[];
}

export interface ExecutionFeedbackResponse {
  execution_id: string;
  rating: number;
  reward: number;
  context_bucket: string;
  updated_arm: BanditArmStat;
}

export interface WorkspaceDocumentItem {
  id: string;
  filename: string;
  file_type: string;
  char_count: number;
  page_count: number;
  chunk_count: number;
  enabled: boolean;
  created_at?: string | null;
}
