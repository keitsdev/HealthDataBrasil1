export interface HealthRecord {
  codigo_ibge_7: string;
  doenca: "mpox" | "yellowFever" | "flu";
  medida: "all" | "confirmed" | "suspected" | "positive" | "closed";
  competencia: string; // Ex: '2026-12'
  quantidade: number;
}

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
];

const IBGE_6_TO_7: Record<string, string> = Object.fromEntries(
  MUNICIPIOS_BA.map((m) => [m.codigo_ibge_6, m.codigo_ibge_7])
);
const VALID_IBGE_7 = new Set(MUNICIPIOS_BA.map((m) => m.codigo_ibge_7));

// Cache em memória do servidor
let memoryCache: HealthRecord[] = [];
let lastUpdatedAt: Date | null = null;

export function getCachedHealthData() {
  return { records: memoryCache, updatedAt: lastUpdatedAt };
}

function normalizeIbge7(rawCode: unknown): string | null {
  const digits = String(rawCode ?? "").replace(/\D/g, "");
  if (digits.length === 7 && VALID_IBGE_7.has(digits)) return digits;
  if (digits.length === 6 && IBGE_6_TO_7[digits]) return IBGE_6_TO_7[digits];
  return null;
}

function extractCompetencia(rawDate: unknown): string {
  const str = String(rawDate ?? "");
  const isoMatch = str.match(/^(\d{4})-(\d{2})/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}`;
  const brMatch = str.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (brMatch) return `${brMatch[3]}-${brMatch[2]}`;
  return new Date().toISOString().slice(0, 7);
}

/** 1. Coleta Mpox (API Dados Abertos - raiz do host) */
async function fetchMpox(buckets: Map<string, number>): Promise<number> {
  const url = "https://apidadosabertos.saude.gov.br/vigilancia-e-meio-ambiente/mpox?limit=1000&offset=0";
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Mpox API HTTP ${res.status}`);

  const json = await res.json();
  const records: any[] = json.mpox || json.data || json.registros || (Array.isArray(json) ? json : []);
  let count = 0;

  for (const row of records) {
    const uf = String(row.sg_uf || row.uf || row.uf_residencia || "").toUpperCase();
    if (uf && uf !== "BA") continue;

    const ibge7 = normalizeIbge7(row.co_mun_res || row.codigo_ibge || row.municipio_ibge);
    if (!ibge7) continue;

    const comp = extractCompetencia(row.dt_notific || row.data_notificacao || row.dt_sin_pri);
    const classificacao = String(row.classi_fin || row.classificacao || "").toLowerCase();

    const add = (medida: HealthRecord["medida"]) => {
      const key = `${ibge7}|mpox|${medida}|${comp}`;
      buckets.set(key, (buckets.get(key) ?? 0) + 1);
    };

    add("all");
    if (classificacao.includes("confirmado") || classificacao === "1") {
      add("confirmed");
    } else {
      add("suspected");
    }
    count++;
  }
  return count;
}

/** 2. Coleta Febre Amarela - Epizootias (API Dados Abertos - raiz do host) */
async function fetchYellowFever(buckets: Map<string, number>): Promise<number> {
  const url = "https://apidadosabertos.saude.gov.br/arboviroses/febre-amarela-epzootias?limit=1000&offset=0";
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Febre Amarela API HTTP ${res.status}`);

  const json = await res.json();
  const records: any[] =
    json.febre_amarela_epzootias || json.epizootias || json.data || (Array.isArray(json) ? json : []);
  let count = 0;

  for (const row of records) {
    const uf = String(row.sg_uf || row.uf_ocorrencia || row.uf || "").toUpperCase();
    if (uf && uf !== "BA") continue;

    const ibge7 = normalizeIbge7(row.co_mun_ocor || row.codigo_ibge || row.municipio_ocorrencia);
    if (!ibge7) continue;

    const ano = row.ano_ocor || row.ano;
    const mes = row.mes_ocor || row.mes;
    const comp =
      ano && mes
        ? `${String(ano).padStart(4, "0")}-${String(mes).padStart(2, "0")}`
        : extractCompetencia(row.dt_ocor || row.data_ocorrencia);

    const status = String(row.classificacao || row.situacao || "").toLowerCase();
    const add = (medida: HealthRecord["medida"]) => {
      const key = `${ibge7}|yellowFever|${medida}|${comp}`;
      buckets.set(key, (buckets.get(key) ?? 0) + 1);
    };

    add("all");
    if (status.includes("confirmad")) {
      add("confirmed");
    } else {
      add("suspected");
    }
    count++;
  }
  return count;
}

/** 3. Coleta Síndrome Gripal (OpenSearch e-SUS Notifica) */
async function fetchFlu(buckets: Map<string, number>): Promise<number> {
  const esusUrl = process.env.ESUS_OPENSEARCH_URL;
  const user = process.env.ESUS_OPENSEARCH_USER;
  const pass = process.env.ESUS_OPENSEARCH_PASS;

  if (!esusUrl || !user || !pass) return 0;

  const auth = Buffer.from(`${user}:${pass}`).toString("base64");
  const res = await fetch(esusUrl, {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/json",
    },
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

  if (!res.ok) throw new Error(`e-SUS OpenSearch HTTP ${res.status}`);
  const data = await res.json();
  const munBuckets = data?.aggregations?.por_municipio?.buckets ?? [];
  let total = 0;

  for (const mun of munBuckets) {
    const ibge7 = normalizeIbge7(mun.key);
    if (!ibge7) continue;

    for (const mes of mun.por_mes?.buckets ?? []) {
      const comp = String(mes.key_as_string);
      const count = Number(mes.doc_count ?? 0);
      buckets.set(`${ibge7}|flu|all|${comp}`, count);
      total += count;
    }
  }
  return total;
}

export async function runMemoryEtlSync() {
  const buckets = new Map<string, number>();
  const status: Record<string, { ok: boolean; count: number; error?: string }> = {};

  for (const [name, fn] of [
    ["mpox", fetchMpox],
    ["yellowFever", fetchYellowFever],
    ["flu", fetchFlu],
  ] as const) {
    try {
      const count = await fn(buckets);
      status[name] = { ok: true, count };
    } catch (err: any) {
      status[name] = { ok: false, count: 0, error: err?.message };
    }
  }

  // Atualiza cache em memória se houver novos registros coletados
  if (buckets.size > 0) {
    memoryCache = Array.from(buckets.entries()).map(([key, quantidade]) => {
      const [codigo_ibge_7, doenca, medida, competencia] = key.split("|") as [
        string,
        HealthRecord["doenca"],
        HealthRecord["medida"],
        string
      ];
      return { codigo_ibge_7, doenca, medida, competencia, quantidade };
    });
  }

  lastUpdatedAt = new Date();
  return status;
}