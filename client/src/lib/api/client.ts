import { useQuery } from "@tanstack/react-query";
import type { DashboardQuery, SnapshotProvider } from "./contracts";

/** Usa VITE_API_BASE_URL se definida; caso contrário, usa caminho relativo (/api/dashboard) no mesmo domínio (Vercel/localhost). */
const BASE = ((import.meta as any).env?.VITE_API_BASE_URL as string | undefined) ?? "";

export const httpProvider: SnapshotProvider = async (q, signal) => {
  const params = new URLSearchParams({ uf: q.uf, disease: q.disease, measure: q.measure, period: q.period });
  if (q.minValue) params.set("minValue", String(q.minValue));
  q.municipalityCodes?.forEach((c) => params.append("municipio", c));
  const res = await fetch(`${BASE}/api/dashboard?${params}`, { signal });
  if (!res.ok) throw new Error(`API ${res.status}`);
  return res.json();
};

export const provider: SnapshotProvider = httpProvider;
export const isDemoData = false;

export function useDashboard(q: DashboardQuery) {
  return useQuery({
    queryKey: ["dashboard", q],
    queryFn: ({ signal }) => provider(q, signal),
    placeholderData: (prev) => prev,
    staleTime: 5 * 60_000,
  });
}