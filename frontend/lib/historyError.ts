import type { HealthCheckData } from "./api/types";

export interface HistoryLoadError {
  title: string;
  message: string;
  status?: number;
  code?: string;
  dbDetail?: string;
}

export function classifyHistoryLoadError(
  err: any,
  health?: HealthCheckData | null
): HistoryLoadError {
  let dbDetail: string | undefined;
  let dbDownFromHealth = false;

  if (health?.database?.status && health.database.status !== "connected") {
    dbDownFromHealth = true;
    dbDetail = health.database.message
      ? `${health.database.engine || "database"}: ${health.database.message}`
      : `Database health status: ${health.database.status}`;
  }

  const httpStatus: number | undefined = typeof err?.status === "number" ? err.status : undefined;
  const errCode: string | undefined = typeof err?.code === "string" ? err.code : undefined;
  const isDbError =
    dbDownFromHealth ||
    errCode === "DATABASE_UNAVAILABLE" ||
    httpStatus === 503 ||
    httpStatus === 500;

  return {
    title: isDbError ? "Execution Database Unavailable" : "Unable to Load Execution History",
    message: isDbError
      ? "The backend could not connect to the execution history database, so runs cannot be saved or listed yet."
      : err?.message || "Network error while contacting the NeuroRoute backend.",
    status: httpStatus,
    code: errCode,
    dbDetail: dbDetail || (err?.message && !dbDownFromHealth ? err.message : undefined),
  };
}
