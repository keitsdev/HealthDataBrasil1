export type DiseaseKey = "all" | "mpox" | "yellowFever" | "flu";

export type DiseaseMeta = {
  key: Exclude<DiseaseKey, "all">;
  label: string;
  shortLabel: string;
  color: string;
  softColor: string;
  description: string;
  source: string;
  shape: "circle" | "triangle" | "square";
  ramp: string[];
  /** Rótulos por tipo de dado (filtro específico por doença). */
  measures: { key: string; label: string; share: number }[];
  unit: string;
};

export type MunicipalityDatum = {
  name: string;
  code: string;
  region: string;
  mpox: number;
  yellowFever: number;
  flu: number;
  trend: number;
  attention: "low" | "moderate" | "high";
};

export type DashboardSnapshot = {
  updatedAt: string;
  municipalities: MunicipalityDatum[];
  totals: Record<Exclude<DiseaseKey, "all">, number>;
  trend: Array<{ month: string; mpox: number; yellowFever: number; flu: number }>;
};

export const DISEASES: DiseaseMeta[] = [
  { key: "mpox", label: "Mpox", shortLabel: "Mpox", color: "#8E2C5A", softColor: "#F9E7F0", shape: "circle", ramp: ["#F6E3EC","#E3A9C4","#C96496","#A53A71","#6E1B48"], description: "Notificações e casos monitorados", source: "API Dados Abertos · Vigilância e Meio Ambiente", unit: "casos", measures: [{ key: "all", label: "Todos os casos", share: 1 }, { key: "confirmed", label: "Casos confirmados", share: 0.64 }, { key: "suspected", label: "Casos suspeitos", share: 0.36 }] },
  { key: "yellowFever", label: "Febre amarela", shortLabel: "Febre amarela", color: "#9A5B00", softColor: "#FFF1D8", shape: "triangle", ramp: ["#FDF0D5","#F5CC85","#E3A12F","#B87000","#7A4600"], description: "Epizootias em primatas não humanos", source: "API Dados Abertos · Arboviroses", unit: "epizootias", measures: [{ key: "all", label: "Todas as epizootias", share: 1 }, { key: "confirmed", label: "Epizootias confirmadas", share: 0.58 }, { key: "suspected", label: "Epizootias em investigação", share: 0.42 }] },
  { key: "flu", label: "Síndrome gripal", shortLabel: "Síndrome gripal", color: "#1D6A72", softColor: "#DDF3F1", shape: "square", ramp: ["#DFF1F1","#A6D5D8","#5FAEB5","#2F8189","#14494F"], description: "Notificações de SG no e-SUS Notifica", source: "API OpenSearch · e-SUS Notifica", unit: "notificações", measures: [{ key: "all", label: "Todas as notificações", share: 1 }, { key: "positive", label: "Testes positivos", share: 0.31 }, { key: "closed", label: "Casos encerrados", share: 0.72 }] },
];

// As 12 cidades do sistema original (antes MAIN_CITIES tinha só 10 e excluía Eunápolis e Paulo Afonso do mapa/comparação).
export const MAIN_CITIES = ["Salvador", "Feira de Santana", "Vitória da Conquista", "Camaçari", "Juazeiro", "Itabuna", "Ilhéus", "Barreiras", "Porto Seguro", "Alagoinhas", "Eunápolis", "Paulo Afonso"];

export const MUNICIPALITIES: MunicipalityDatum[] = [
  { name: "Salvador", code: "2927408", region: "Leste", mpox: 126, yellowFever: 4, flu: 8420, trend: 12, attention: "high" },
  { name: "Feira de Santana", code: "2910800", region: "Centro-Leste", mpox: 34, yellowFever: 2, flu: 2910, trend: 8, attention: "moderate" },
  { name: "Vitória da Conquista", code: "2933307", region: "Sudoeste", mpox: 18, yellowFever: 1, flu: 1840, trend: -3, attention: "moderate" },
  { name: "Camaçari", code: "2905701", region: "Leste", mpox: 22, yellowFever: 0, flu: 1670, trend: 4, attention: "moderate" },
  { name: "Juazeiro", code: "2918407", region: "Norte", mpox: 9, yellowFever: 3, flu: 1390, trend: 10, attention: "moderate" },
  { name: "Itabuna", code: "2914802", region: "Sul", mpox: 14, yellowFever: 0, flu: 1120, trend: -1, attention: "low" },
  { name: "Ilhéus", code: "2913606", region: "Sul", mpox: 8, yellowFever: 0, flu: 980, trend: 2, attention: "low" },
  { name: "Barreiras", code: "2903201", region: "Oeste", mpox: 5, yellowFever: 4, flu: 760, trend: 16, attention: "moderate" },
  { name: "Porto Seguro", code: "2925303", region: "Sul", mpox: 11, yellowFever: 1, flu: 730, trend: -2, attention: "low" },
  { name: "Alagoinhas", code: "2900702", region: "Leste", mpox: 7, yellowFever: 0, flu: 620, trend: 5, attention: "low" },
  { name: "Eunápolis", code: "2910727", region: "Sul", mpox: 4, yellowFever: 0, flu: 520, trend: 1, attention: "low" },
  { name: "Paulo Afonso", code: "2924009", region: "Norte", mpox: 3, yellowFever: 1, flu: 460, trend: 6, attention: "low" },
];

export const DASHBOARD_SNAPSHOT: DashboardSnapshot = {
  updatedAt: "07 dez 2026 · 08:30",
  municipalities: MUNICIPALITIES,
  totals: { mpox: 284, yellowFever: 19, flu: 22480 },
  trend: [
    { month: "jul", mpox: 38, yellowFever: 2, flu: 2800 },
    { month: "ago", mpox: 45, yellowFever: 4, flu: 3210 },
    { month: "set", mpox: 51, yellowFever: 3, flu: 3680 },
    { month: "out", mpox: 43, yellowFever: 5, flu: 4140 },
    { month: "nov", mpox: 57, yellowFever: 3, flu: 4280 },
    { month: "dez", mpox: 50, yellowFever: 2, flu: 4370 },
  ],
};

export const REGIONS = Array.from(new Set(MUNICIPALITIES.map((c) => c.region)));
export const unitFor = (d: DiseaseKey) => (d === "all" ? "índice" : DISEASES.find((x) => x.key === d)!.unit);

/**
 * A API já devolve os valores da medida solicitada. Para a visão consolidada,
 * normaliza cada doença usando o máximo do conjunto recebido (não do snapshot demo).
 */
export function metricValue(c: MunicipalityDatum, d: DiseaseKey, _measure = "all", municipalities: MunicipalityDatum[] = MUNICIPALITIES): number {
  if (d !== "all") return Math.round(c[d]);
  const keys = ["mpox", "yellowFever", "flu"] as const;
  return Math.round((keys.reduce((sum, key) => {
    const max = Math.max(...municipalities.map((municipality) => municipality[key]), 1);
    return sum + c[key] / max;
  }, 0) / keys.length) * 100);
}
export const attentionLabel = { low: "Atenção baixa", moderate: "Atenção moderada", high: "Atenção alta" } as const;
