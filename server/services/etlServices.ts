import { getSupabase } from "../_core/supabase.js";

export interface HealthRecord {
  codigo_ibge_7: string;
  doenca: "mpox" | "yellowFever" | "flu";
  medida: "all" | "confirmed" | "suspected" | "positive" | "closed";
  competencia: string; // YYYY-MM
  quantidade: number;
}

type SourceCode = "mpox_api" | "yellow_fever_api" | "esus_opensearch";
type DiseaseKey = HealthRecord["doenca"];
type MeasureKey = HealthRecord["medida"];
type BucketMap = Map<string, number>;
type RawRow = Record<string, unknown>;

export const MUNICIPIOS_BA = [
  { codigo_ibge_7: "2927408", codigo_ibge_6: "292740", nome: "Salvador", regiao: "Leste" },
  { codigo_ibge_7: "2910800", codigo_ibge_6: "291080", nome: "Feira de Santana", regiao: "Centro-Leste" },
  { codigo_ibge_7: "2933307", codigo_ibge_6: "293330", nome: "Vitória da Conquista", regiao: "Sudoeste" },
  { codigo_ibge_7: "2905701", codigo_ibge_6: "290570", nome: "Camaçari", regiao: "Leste" },
  { codigo_ibge_7: "2918407", codigo_ibge_6: "291840", nome: "Juazeiro", regiao: "Norte" },
  { codigo_ibge_7: "2914802", codigo_ibge_6: "291480", nome: "Itabuna", regiao: "Sul" },
  { codigo_ibge_7: "2913606", codigo_ibge_6: "291360", nome: "Ilhéus", regiao: "Sul" },
  { codigo_ibge_7: "2903201", codigo_ibge_6: "290320", nome: "Barreiras", regiao: "Oeste" },
  { codigo_ibge_7: "2925303", codigo_ibge_6: "292530", nome: "Porto Seguro", regiao: "Sul" },
  { codigo_ibge_7: "2900702", codigo_ibge_6: "290070", nome: "Alagoinhas", regiao: "Leste" },
  { codigo_ibge_7: "2910727", codigo_ibge_6: "291072", nome: "Eunápolis", regiao: "Sul" },
  { codigo_ibge_7: "2924009", codigo_ibge_6: "292400", nome: "Paulo Afonso", regiao: "Norte" },
] as const;

const IBGE_6_TO_7: Record<string, string> = Object.fromEntries(
  MUNICIPIOS_BA.map((municipality) => [municipality.codigo_ibge_6, municipality.codigo_ibge_7])
);
const VALID_IBGE_7 = new Set<string>(MUNICIPIOS_BA.map((municipality) => municipality.codigo_ibge_7));
const PAGE_SIZE = 1000;
const DEFAULT_MAX_PAGES = 20;
const UPSERT_CHUNK_SIZE = 500;

function normalizeIbge7(rawCode: unknown): string | null {
  const digits = String(rawCode ?? "").replace(/\D/g, "");
  if (digits.length === 7 && VALID_IBGE_7.has(digits)) return digits;
  if (digits.length === 6 && IBGE_6_TO_7[digits]) return IBGE_6_TO_7[digits];
  return null;
}

function extractCompetencia(rawDate: unknown): string | null {
  const value = String(rawDate ?? "");
  const iso = value.match(/^(\d{4})-(\d{2})/);
  if (iso && Number(iso[2]) >= 1 && Number(iso[2]) <= 12) return `${iso[1]}-${iso[2]}`;
  const brazilian = value.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (brazilian && Number(brazilian[2]) >= 1 && Number(brazilian[2]) <= 12) {
    return `${brazilian[3]}-${brazilian[2]}`;
  }
  return null; // Não atribui um mês inventado a registros sem data.
}

function putBucket(buckets: BucketMap, ibge: string, disease: DiseaseKey, measure: MeasureKey, month: string, amount = 1) {
  const key = `${ibge}|${disease}|${measure}|${month}`;
  buckets.set(key, (buckets.get(key) ?? 0) + amount);
}

function rowsFromPayload(payload: unknown, keys: string[]): RawRow[] {
  if (Array.isArray(payload)) return payload as RawRow[];
  if (!payload || typeof payload !== "object") return [];
  const record = payload as Record<string, unknown>;
  for (const key of keys) {
    if (Array.isArray(record[key])) return record[key] as RawRow[];
  }
  if (Array.isArray(record.data)) return record.data as RawRow[];
  if (Array.isArray(record.registros)) return record.registros as RawRow[];
  return [];
}

function getMaxPages(): number {
  const configured = Number(process.env.HEALTH_API_MAX_PAGES ?? DEFAULT_MAX_PAGES);
  return Number.isInteger(configured) && configured > 0 ? Math.min(configured, 100) : DEFAULT_MAX_PAGES;
}

/** Coleta limit/offset com limite para não exceder o tempo da função serverless. */
async function fetchAllPages(url: string, payloadKeys: string[]) {
  const rows: RawRow[] = [];
  let offset = 0;
  let pages = 0;
  const maxPages = getMaxPages();

  while (pages < maxPages) {
    const pageUrl = new URL(url);
    pageUrl.searchParams.set("limit", String(PAGE_SIZE));
    pageUrl.searchParams.set("offset", String(offset));

    const response = await fetch(pageUrl, { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`API HTTP ${response.status} (${pageUrl.pathname})`);
    const page = rowsFromPayload(await response.json(), payloadKeys);
    rows.push(...page);
    pages += 1;

    if (page.length < PAGE_SIZE) return { rows, pages, truncated: false };
    offset += page.length;
  }

  return { rows, pages, truncated: true };
}

async function collectMpox() {
  const buckets: BucketMap = new Map();
  const result = await fetchAllPages(
    "https://apidadosabertos.saude.gov.br/vigilancia-e-meio-ambiente/mpox",
    ["mpox"]
  );

  for (const row of result.rows) {
    const uf = String(row.sg_uf || row.sg_uf_not || row.uf || row.uf_residencia || "").toUpperCase();
    const coUf = String(row.co_uf_res ?? "");
    if ((uf && uf !== "BA") || (!uf && coUf && coUf !== "29")) continue;

    const ibge = normalizeIbge7(
      row.id_mn_resi || row.id_municip || row.co_mun_res || row.codigo_ibge || row.municipio_ibge
    );
    const month = extractCompetencia(row.dt_notific || row.data_notificacao || row.dt_sin_pri);
    if (!ibge || !month) continue;

    const classification = String(row.classi_fin || row.classificacao || "").toLowerCase();
    putBucket(buckets, ibge, "mpox", "all", month);
    putBucket(
      buckets,
      ibge,
      "mpox",
      classification.includes("confirmado") || classification === "1" ? "confirmed" : "suspected",
      month
    );
  }
  return { buckets, sourceRows: result.rows.length, pages: result.pages, truncated: result.truncated };
}

async function collectYellowFever() {
  const buckets: BucketMap = new Map();
  const result = await fetchAllPages(
    "https://apidadosabertos.saude.gov.br/arboviroses/febre-amarela-epzootias",
    ["febre_amarela_epzootias", "epizootias"]
  );

  for (const row of result.rows) {
    const uf = String(row.uf_ocor || row.sg_uf || row.uf_ocorrencia || row.uf || "").toUpperCase();
    const coUf = String(row.cod_uf_ocor ?? "");
    if ((uf && uf !== "BA") || (!uf && coUf && coUf !== "29")) continue;

    const ibge = normalizeIbge7(
      row.cod_mun_ocor || row.co_mun_ocor || row.codigo_ibge || row.municipio_ocorrencia
    );
    const year = row.ano_ocor || row.ano;
    const monthNumber = row.mes_ocor || row.mes;
    const month = year && monthNumber
      ? `${String(year).padStart(4, "0")}-${String(monthNumber).padStart(2, "0")}`
      : extractCompetencia(row.data_ocor || row.dt_ocor || row.data_ocorrencia);
    if (!ibge || !month || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) continue;

    const classification = String(row.classificacao || row.situacao || "").toLowerCase();
    putBucket(buckets, ibge, "yellowFever", "all", month);
    putBucket(buckets, ibge, "yellowFever", classification.includes("confirmad") ? "confirmed" : "suspected", month);
  }
  return { buckets, sourceRows: result.rows.length, pages: result.pages, truncated: result.truncated };
}

async function collectFlu() {
  const buckets: BucketMap = new Map();
  const endpoint = process.env.ESUS_OPENSEARCH_URL;
  const user = process.env.ESUS_OPENSEARCH_USER;
  const password = process.env.ESUS_OPENSEARCH_PASS;
  if (!endpoint || !user || !password) {
    throw new Error("e-SUS não configurado: defina ESUS_OPENSEARCH_URL, ESUS_OPENSEARCH_USER e ESUS_OPENSEARCH_PASS.");
  }

  const auth = Buffer.from(`${user}:${password}`).toString("base64");
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      size: 0,
      query: { terms: { municipioIBGE: Array.from(VALID_IBGE_7) } },
      aggs: {
        por_municipio: {
          terms: { field: "municipioIBGE", size: 20 },
          aggs: {
            por_mes: {
              date_histogram: { field: "dataNotificacao", calendar_interval: "month", format: "yyyy-MM" },
            },
          },
        },
      },
    }),
  });
  if (!response.ok) throw new Error(`e-SUS OpenSearch HTTP ${response.status}`);

  const data = await response.json() as any;
  const municipalities = data?.aggregations?.por_municipio?.buckets ?? [];
  let sourceRows = 0;
  for (const municipality of municipalities) {
    const ibge = normalizeIbge7(municipality.key);
    if (!ibge) continue;
    for (const monthBucket of municipality.por_mes?.buckets ?? []) {
      const month = String(monthBucket.key_as_string ?? "");
      const quantity = Number(monthBucket.doc_count ?? 0);
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !Number.isFinite(quantity) || quantity < 0) continue;
      putBucket(buckets, ibge, "flu", "all", month, quantity);
      sourceRows += quantity;
    }
  }
  return { buckets, sourceRows, pages: 1, truncated: false };
}

const COLLECTORS: Array<{
  disease: DiseaseKey;
  source: SourceCode;
  collect: () => Promise<{ buckets: BucketMap; sourceRows: number; pages: number; truncated: boolean }>;
}> = [
  { disease: "mpox", source: "mpox_api", collect: collectMpox },
  { disease: "yellowFever", source: "yellow_fever_api", collect: collectYellowFever },
  { disease: "flu", source: "esus_opensearch", collect: collectFlu },
];

function mapToRows(buckets: BucketMap, source: SourceCode) {
  return Array.from(buckets.entries(), ([key, quantity]) => {
    const [codigo_ibge_7, doenca, medida, competencia] = key.split("|");
    return {
      codigo_ibge_7,
      doenca,
      medida,
      competencia,
      quantidade: quantity,
      fonte_codigo: source,
      coletado_em: new Date().toISOString(),
    };
  });
}

async function saveRows(source: SourceCode, rows: ReturnType<typeof mapToRows>) {
  const supabase = getSupabase();
  for (let start = 0; start < rows.length; start += UPSERT_CHUNK_SIZE) {
    const chunk = rows.slice(start, start + UPSERT_CHUNK_SIZE);
    const { error } = await supabase.from("health_records").upsert(chunk, {
      onConflict: "codigo_ibge_7,doenca,medida,competencia,fonte_codigo",
    });
    if (error) throw new Error(`Falha ao gravar ${source} no Supabase: ${error.message}`);
  }
}

/** Coleta cada fonte isoladamente e atualiza as contagens persistentes no Supabase. */
export async function runSupabaseEtlSync() {
  const supabase = getSupabase();
  const summary: Record<string, {
    ok: boolean;
    count: number;
    rowsUpserted?: number;
    pages?: number;
    truncated?: boolean;
    error?: string;
  }> = {};

  for (const item of COLLECTORS) {
    let runId: number | null = null;
    try {
      const { data: run, error: runInsertError } = await supabase
        .from("etl_runs")
        .insert({ fonte_codigo: item.source, status: "running" })
        .select("id")
        .single();
      if (runInsertError) throw new Error(`Não foi possível iniciar o log do ETL: ${runInsertError.message}`);
      runId = Number(run.id);

      const collected = await item.collect();
      if (collected.truncated) {
        const message = `Coleta interrompida no limite de páginas (${getMaxPages()}); nenhum dado parcial foi gravado. Aumente HEALTH_API_MAX_PAGES ou implemente sincronização incremental.`;
        const { error: runUpdateError } = await supabase
          .from("etl_runs")
          .update({ status: "failed", registros_lidos: collected.sourceRows, finalizado_em: new Date().toISOString(), mensagem_erro: message })
          .eq("id", runId);
        if (runUpdateError) throw new Error(`Não foi possível fechar o log ETL: ${runUpdateError.message}`);
        summary[item.disease] = { ok: false, count: collected.sourceRows, rowsUpserted: 0, pages: collected.pages, truncated: true, error: message };
        continue;
      }

      const rows = mapToRows(collected.buckets, item.source);
      await saveRows(item.source, rows);
      const { error: runUpdateError } = await supabase
        .from("etl_runs")
        .update({ status: "completed", registros_lidos: collected.sourceRows, finalizado_em: new Date().toISOString(), mensagem_erro: null })
        .eq("id", runId);
      if (runUpdateError) throw new Error(`Dados gravados, mas não foi possível fechar o log ETL: ${runUpdateError.message}`);

      summary[item.disease] = {
        ok: true,
        count: collected.sourceRows,
        rowsUpserted: rows.length,
        pages: collected.pages,
        truncated: false,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (runId !== null) {
        await supabase
          .from("etl_runs")
          .update({ status: "failed", finalizado_em: new Date().toISOString(), mensagem_erro: message })
          .eq("id", runId);
      }
      summary[item.disease] = { ok: false, count: 0, error: message };
    }
  }

  return summary;
}


//yuriGPT apagar aqui não cometa erros
