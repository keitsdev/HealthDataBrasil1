import { useQuery } from "@tanstack/react-query";
import { DASHBOARD_SNAPSHOT } from "@/lib/healthData";
import type { DashboardQuery, SnapshotProvider } from "./contracts";

/** Defina VITE_API_BASE_URL quando o back-end estiver no ar. Sem ela, usa o snapshot local (demonstrativo). */
const BASE = (import.meta as any).env?.VITE_API_BASE_URL as string | undefined;

export const mockProvider: SnapshotProvider = async () => DASHBOARD_SNAPSHOT;

export const httpProvider: SnapshotProvider = async (q, signal) => {
  const params = new URLSearchParams({ uf: q.uf, disease: q.disease, measure: q.measure, period: q.period });
  if (q.minValue) params.set("minValue", String(q.minValue));
  q.municipalityCodes?.forEach((c) => params.append("municipio", c));
  const res = await fetch(`${BASE}/api/dashboard?${params}`, { signal });
  if (!res.ok) throw new Error(`API ${res.status}`);
  return res.json();
};

export const provider: SnapshotProvider = BASE ? httpProvider : mockProvider;
export const isDemoData = !BASE;

export function useDashboard(q: DashboardQuery) {
  return useQuery({ queryKey: ["dashboard", q], queryFn: ({ signal }) => provider(q, signal), placeholderData: (prev) => prev, staleTime: 5 * 60_000 });
}
