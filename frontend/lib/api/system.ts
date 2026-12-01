import { handleFetch } from "./client";
import type {
  AnalyticsSummary,
  BanditAnalyticsData,
  GovernanceSettingsData,
  HealthCheckData,
  PingResponseData,
  SystemStatusData,
} from "./types";

export async function fetchHealth(): Promise<HealthCheckData> {
  return handleFetch<HealthCheckData>("/api/v1/health");
}

export async function fetchAnalyticsSummary(): Promise<AnalyticsSummary> {
  return handleFetch<AnalyticsSummary>("/api/v1/analytics/summary");
}

export async function fetchCacheStats(): Promise<{
  entries: number;
  total_hits: number;
  total_cost_saved_usd: number;
  backend: string;
}> {
  return handleFetch("/api/v1/cache/stats");
}

export async function clearSemanticCache(): Promise<{ status: string; deleted_entries: number }> {
  return handleFetch("/api/v1/cache/clear", { method: "POST" });
}

export async function fetchGovernanceSettings(): Promise<GovernanceSettingsData> {
  return handleFetch<GovernanceSettingsData>("/api/v1/system/settings");
}

export async function updateGovernanceSettings(
  patch: Partial<GovernanceSettingsData>
): Promise<GovernanceSettingsData> {
  return handleFetch<GovernanceSettingsData>("/api/v1/system/settings", {
    method: "PUT",
    body: JSON.stringify(patch),
  });
}

export async function resetGovernanceSettings(): Promise<GovernanceSettingsData> {
  return handleFetch<GovernanceSettingsData>("/api/v1/system/settings/reset", {
    method: "POST",
  });
}

export async function fetchBanditAnalytics(): Promise<BanditAnalyticsData> {
  return handleFetch<BanditAnalyticsData>("/api/v1/analytics/bandit");
}

export async function fetchSystemStatus(): Promise<SystemStatusData> {
  return handleFetch<SystemStatusData>("/api/v1/system/status");
}

export async function pingSystemConnections(): Promise<PingResponseData> {
  return handleFetch<PingResponseData>("/api/v1/system/ping", {
    method: "POST",
  });
}
