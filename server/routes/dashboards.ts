import { timingSafeEqual } from "node:crypto";
import { Router } from "express";
import { getSupabase } from "../_core/supabase.js";
import { runSupabaseEtlSync } from "../services/etlServices.js";

export const dashboardRouter = Router();

const MONTH_NAMES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const DISEASES = ["mpox", "yellowFever", "flu"] as const;
type Disease = (typeof DISEASES)[number];
type DashboardRow = {
  codigo_ibge_7: string;
  doenca: Disease;
  medida: string;
  competencia: string;
  quantidade: number | string;
};

type MunicipalityRow = { codigo_ibge_7: string; nome: string; regiao: string };

function getCompetenciasForPeriod(period: string, now = new Date()): string[] {
  const monthsBack = period === "30d" ? 1 : period === "year" ? 12 : 6;
  const result: string[] = [];
  for (let i = monthsBack - 1; i >= 0; i -= 1) {
    const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
    result.push(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`);
  }
  return result;
}

function asString(value: unknown, fallback: string): string {
  if (Array.isArray(value)) return String(value[0] ?? fallback);
  return value == null ? fallback : String(value);
}

function asArray(value: unknown): string[] {
  if (value == null) return [];
  return (Array.isArray(value) ? value : [value]).map(String).filter(Boolean);
}

function sumRecords(records: DashboardRow[], predicate: (record: DashboardRow) => boolean): number {
  return records.reduce((sum, record) => predicate(record) ? sum + Number(record.quantidade || 0) : sum, 0);
}

function isDisease(value: string): value is Disease {
  return (DISEASES as readonly string[]).includes(value);
}

function isValidSyncToken(authorization: string | undefined, expected: string): boolean {
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return false;
  const received = Buffer.from(token);
  const configured = Buffer.from(expected);
  return received.length === configured.length && timingSafeEqual(received, configured);
}

// GET /api/dashboard?uf=BA&disease=...&measure=...&period=...&minValue=...&municipio=...
dashboardRouter.get("/dashboard", async (req, res) => {
  try {
    const diseaseParam = asString(req.query.disease, "all");
    const disease = diseaseParam === "all" || isDisease(diseaseParam) ? diseaseParam : null;
    if (!disease) return res.status(400).json({ error: "Doença inválida." });

    const requestedPeriod = asString(req.query.period, "6m");
    const period = ["30d", "6m", "year"].includes(requestedPeriod) ? requestedPeriod : "6m";
    const measure = asString(req.query.measure, "all");
    const minValue = Number(asString(req.query.minValue, "0"));
    if (!Number.isFinite(minValue) || minValue < 0) {
      return res.status(400).json({ error: "minValue deve ser um número maior ou igual a zero." });
    }

    const municipalityFilter = asArray(req.query.municipio);
    const periodCompetencies = getCompetenciasForPeriod(period);
    const trendCompetencies = getCompetenciasForPeriod("6m");
    const competencies = Array.from(new Set([...periodCompetencies, ...trendCompetencies]));
    const supabase = getSupabase();

    let municipalitiesQuery = supabase
      .from("municipalities")
      .select("codigo_ibge_7,nome,regiao")
      .order("nome", { ascending: true });
    if (municipalityFilter.length) {
      municipalitiesQuery = municipalitiesQuery.in("codigo_ibge_7", municipalityFilter);
    }

    const [municipalityResult, recordsResult, updatedResult] = await Promise.all([
      municipalitiesQuery,
      supabase
        .from("dashboard_monthly_records")
        .select("codigo_ibge_7,doenca,medida,competencia,quantidade")
        .in("competencia", competencies),
      supabase
        .from("health_records")
        .select("coletado_em")
        .order("coletado_em", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    if (municipalityResult.error) throw new Error(`Falha ao consultar municípios: ${municipalityResult.error.message}`);
    if (recordsResult.error) throw new Error(`Falha ao consultar dados de saúde: ${recordsResult.error.message}`);
    if (updatedResult.error) throw new Error(`Falha ao consultar atualização: ${updatedResult.error.message}`);

    const municipalitiesInDb = (municipalityResult.data ?? []) as MunicipalityRow[];
    const records = (recordsResult.data ?? []) as DashboardRow[];
    const periodSet = new Set(periodCompetencies);
    const filteredRecords = records.filter((record) => periodSet.has(record.competencia));

    const trend = trendCompetencies.map((competence) => {
      const monthIndex = Number(competence.slice(5, 7)) - 1;
      const valueFor = (d: Disease) => sumRecords(records, (record) =>
        record.competencia === competence && record.doenca === d && record.medida === "all"
      );
      return {
        month: MONTH_NAMES[monthIndex] ?? competence,
        mpox: valueFor("mpox"),
        yellowFever: valueFor("yellowFever"),
        flu: valueFor("flu"),
      };
    });

    const currentTrendMonth = trendCompetencies[trendCompetencies.length - 1];
    const previousTrendMonth = trendCompetencies[trendCompetencies.length - 2] ?? currentTrendMonth;

    let resultMunicipalities = municipalitiesInDb.map((municipality) => {
      const valueForDisease = (targetDisease: Disease) => {
        const targetMeasure = disease === targetDisease ? measure : "all";
        return sumRecords(filteredRecords, (record) =>
          record.codigo_ibge_7 === municipality.codigo_ibge_7 &&
          record.doenca === targetDisease &&
          record.medida === targetMeasure
        );
      };
      const mpox = valueForDisease("mpox");
      const yellowFever = valueForDisease("yellowFever");
      const flu = valueForDisease("flu");
      const monthTotal = (competence: string) => sumRecords(records, (record) =>
        record.codigo_ibge_7 === municipality.codigo_ibge_7 &&
        record.competencia === competence &&
        record.medida === "all"
      );
      const currentTotal = monthTotal(currentTrendMonth);
      const previousTotal = monthTotal(previousTrendMonth);
      const trendPct = previousTotal > 0
        ? Math.round(((currentTotal - previousTotal) / previousTotal) * 100)
        : currentTotal > 0 ? 10 : 0;
      const attention: "low" | "moderate" | "high" =
        yellowFever >= 3 || mpox >= 50 || flu >= 4000
          ? "high"
          : yellowFever >= 1 || mpox >= 15 || flu >= 1200
            ? "moderate"
            : "low";

      return {
        name: municipality.nome,
        code: municipality.codigo_ibge_7,
        region: municipality.regiao,
        mpox,
        yellowFever,
        flu,
        trend: trendPct,
        attention,
      };
    });

    resultMunicipalities = resultMunicipalities.filter((municipality) => {
      if (minValue === 0) return true;
      if (disease === "mpox") return municipality.mpox >= minValue;
      if (disease === "yellowFever") return municipality.yellowFever >= minValue;
      if (disease === "flu") return municipality.flu >= minValue;
      return municipality.mpox + municipality.yellowFever + municipality.flu >= minValue;
    });

    const totals = {
      mpox: resultMunicipalities.reduce((total, municipality) => total + municipality.mpox, 0),
      yellowFever: resultMunicipalities.reduce((total, municipality) => total + municipality.yellowFever, 0),
      flu: resultMunicipalities.reduce((total, municipality) => total + municipality.flu, 0),
    };

    const rawUpdatedAt = (updatedResult.data as { coletado_em?: string } | null)?.coletado_em;
    const updatedAt = rawUpdatedAt
      ? new Date(rawUpdatedAt).toLocaleString("pt-BR", {
          day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "America/Bahia",
        })
      : "Sem dados coletados";

    return res.json({ updatedAt, municipalities: resultMunicipalities, totals, trend });
  } catch (error) {
    console.error("[GET /api/dashboard]", error);
    return res.status(500).json({
      error: error instanceof Error ? error.message : "Erro ao consultar o dashboard no Supabase.",
    });
  }
});

// POST /api/etl/sync — protegido para não deixar qualquer visitante iniciar coletas custosas.
dashboardRouter.post("/etl/sync", async (req, res) => {
  const expectedToken = process.env.ETL_SYNC_SECRET;
  if (!expectedToken) {
    return res.status(503).json({ error: "ETL desabilitado: configure ETL_SYNC_SECRET no servidor." });
  }
  if (!isValidSyncToken(req.header("authorization"), expectedToken)) {
    return res.status(401).json({ error: "Não autorizado." });
  }

  try {
    const summary = await runSupabaseEtlSync();
    const allOk = Object.values(summary).every((source) => source.ok);
    return res.status(allOk ? 200 : 207).json({ status: allOk ? "completed" : "partial", summary });
  } catch (error) {
    console.error("[POST /api/etl/sync]", error);
    return res.status(500).json({
      error: error instanceof Error ? error.message : "Erro ao sincronizar dados.",
    });
  }
});

// Endpoint simples para verificar a conectividade da função com Supabase sem expor segredos.
dashboardRouter.get("/health/db", async (_req, res) => {
  try {
    const { count, error } = await getSupabase()
      .from("municipalities")
      .select("codigo_ibge_7", { count: "exact", head: true });
    if (error) throw error;
    return res.json({ status: "ok", database: "supabase", municipalities: count ?? 0 });
  } catch (error) {
    console.error("[GET /api/health/db]", error);
    return res.status(500).json({
      status: "error",
      error: error instanceof Error ? error.message : "Falha na conexão Supabase.",
    });
  }
});
