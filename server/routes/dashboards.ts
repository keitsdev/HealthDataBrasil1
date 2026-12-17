import { Router } from "express";
import { fetchLiveHealthRecords, MUNICIPIOS_BA, type HealthRecord } from "../services/etlServices";

export const dashboardRouter = Router();

const MONTH_NAMES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const DISEASES = ["mpox", "yellowFever", "flu"] as const;
type Disease = (typeof DISEASES)[number];
type DashboardRow = HealthRecord;
type Municipality = (typeof MUNICIPIOS_BA)[number];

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

    const municipalityFilter = new Set(asArray(req.query.municipio));
    const municipalities: Municipality[] = MUNICIPIOS_BA
      .filter((municipality) => municipalityFilter.size === 0 || municipalityFilter.has(municipality.codigo_ibge_7))
      .slice()
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

    // A função do serviço chama as APIs externas e usa cache em memória de 5 min.
    const live = await fetchLiveHealthRecords();
    const records = live.rows;
    const periodCompetencies = getCompetenciasForPeriod(period);
    const trendCompetencies = getCompetenciasForPeriod("6m");
    const periodSet = new Set(periodCompetencies);
    const filteredRecords = records.filter((record) => periodSet.has(record.competencia));

    const trend = trendCompetencies.map((competence) => {
      const monthIndex = Number(competence.slice(5, 7)) - 1;
      const valueFor = (targetDisease: Disease) => sumRecords(records, (record) =>
        record.competencia === competence && record.doenca === targetDisease && record.medida === "all"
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

    let resultMunicipalities = municipalities.map((municipality) => {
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
    const updatedAt = new Date(live.fetchedAt).toLocaleString("pt-BR", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "America/Bahia",
    });

    // Dados são agregados e públicos; permite cache curto no CDN do Vercel.
    res.set("Cache-Control", "public, s-maxage=300, stale-while-revalidate=900");
    return res.json({ updatedAt, municipalities: resultMunicipalities, totals, trend, warnings: live.warnings });
  } catch (error) {
    console.error("[GET /api/dashboard]", error);
    return res.status(502).json({
      error: error instanceof Error ? error.message : "Não foi possível carregar dados das APIs externas.",
    });
  }
});
