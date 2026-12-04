import { handleFetch } from "./client";
import type {
  BaselineTierOption,
  BenchmarkComparison,
  BenchmarkRunSummary,
  BenchmarkTestCase,
} from "./types";

export async function fetchBenchmarkDataset(): Promise<{
  dataset_name: string;
  total_test_cases: number;
  categories: string[];
  baseline_options?: BaselineTierOption[];
  test_cases: BenchmarkTestCase[];
}> {
  return handleFetch("/api/v1/benchmarks/dataset");
}

export async function runBenchmarkSuite(payload: {
  test_ids?: string[];
  fixed_tier?: string;
  bypass_cache?: boolean;
  persist_to_db?: boolean;
}): Promise<BenchmarkComparison> {
  return handleFetch<BenchmarkComparison>("/api/v1/benchmarks/run", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchLatestBenchmarkRun(): Promise<BenchmarkComparison | null> {
  try {
    const res = await handleFetch<{ run: BenchmarkComparison | null }>("/api/v1/benchmarks/latest");
    return res.run;
  } catch (err) {
    console.error("Error fetching latest benchmark run:", err);
    return null;
  }
}

export async function fetchBenchmarkRuns(limit = 10): Promise<{
  count: number;
  runs: BenchmarkRunSummary[];
}> {
  return handleFetch(`/api/v1/benchmarks/runs?limit=${limit}`);
}

export async function fetchBenchmarkRunDetails(runId: string): Promise<BenchmarkComparison> {
  return handleFetch<BenchmarkComparison>(`/api/v1/benchmarks/runs/${runId}`);
}
