/**
 * Contrato entre o front-end e o back-end (equipe externa).
 * O front só consome `DashboardQuery -> DashboardSnapshot`; ETL, cache e banco ficam no back.
 * Detalhes de endpoints e campos: docs/INTEGRACAO.md
 */
import type { DashboardSnapshot, DiseaseKey } from "@/lib/healthData";

export type DashboardQuery = {
  uf: "BA";
  disease: DiseaseKey;
  measure: string;
  period: "30d" | "6m" | "year";
  municipalityCodes?: string[]; // IBGE 7 dígitos
  minValue?: number;
};

/** Fontes oficiais. Os caminhos publicados no Swagger do DEMAS ficam na RAIZ do host (sem /v1). */
export const SOURCES = {
  mpox: { base: "https://apidadosabertos.saude.gov.br", path: "/vigilancia-e-meio-ambiente/mpox", pagination: "limit/offset", geoField: "UF/município de residência" },
  yellowFever: { base: "https://apidadosabertos.saude.gov.br", path: "/arboviroses/febre-amarela-epzootias", pagination: "limit/offset", geoField: "UF/município de ocorrência (código IBGE)" },
  flu: { base: "https://elasticsearch-saps.saude.gov.br", path: "(OpenSearch e-SUS Notifica — ver manual DATASUS)", pagination: "scroll/search_after", geoField: "estado / município de residência" },
} as const;

export type SnapshotProvider = (q: DashboardQuery, signal?: AbortSignal) => Promise<DashboardSnapshot>;
