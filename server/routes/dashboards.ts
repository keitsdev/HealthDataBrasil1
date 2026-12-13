import { Router } from "express";
import {
  MUNICIPIOS_BA,
  getCachedHealthData,
  runMemoryEtlSync,
} from "../services/etlServices";

export const dashboardRouter = Router();

const MONTH_NAMES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

function getCompetenciasForPeriod(period: string): string[] {
  const monthsBack = period === "30d" ? 1 : period === "year" ? 12 : 6;
  const result: string[] = [];
  const now = new Date();

  for (let i = monthsBack - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    result.push(`${yyyy}-${mm}`);
  }
  return result;
}

// GET /api/dashboard?uf=BA&disease=...&measure=...&period=...&minValue=...&municipio=...
dashboardRouter.get("/dashboard", async (req, res) => {
  try {
    let { records, updatedAt } = getCachedHealthData();

    // Se o cache ainda estiver vazio na primeira requisição, dispara a coleta inicial
    if (!updatedAt) {
      await runMemoryEtlSync();
      ({ records, updatedAt } = getCachedHealthData());
    }

    const disease = String(req.query.disease || "all");
    const measure = String(req.query.measure || "all");
    const period = String(req.query.period || "6m");
    const minValue = Number(req.query.minValue || 0);

    const rawMunicipios = req.query.municipio;
    const municipioFilter = Array.isArray(rawMunicipios)
      ? rawMunicipios.map(String)
      : rawMunicipios
      ? [String(rawMunicipios)]
      : [];

    const competencias = getCompetenciasForPeriod(period);
    const filteredRecords = records.filter((r) => competencias.includes(r.competencia));

    // Série temporal dos últimos 6 meses
    const trendCompetencias = getCompetenciasForPeriod("6m");
    const trend = trendCompetencias.map((comp) => {
      const monthIdx = Number(comp.split("-")[1]) - 1;
      const sumDisease = (d: "mpox" | "yellowFever" | "flu") =>
        records
          .filter((r) => r.competencia === comp && r.doenca === d && r.medida === "all")
          .reduce((acc, r) => acc + r.quantidade, 0);

      return {
        month: MONTH_NAMES[monthIdx] || comp,
        mpox: sumDisease("mpox"),
        yellowFever: sumDisease("yellowFever"),
        flu: sumDisease("flu"),
      };
    });

    const lastComp = competencias[competencias.length - 1];
    const prevComp = competencias.length > 1 ? competencias[competencias.length - 2] : lastComp;

    const municipalities = MUNICIPIOS_BA.filter(
      (m) => municipioFilter.length === 0 || municipioFilter.includes(m.codigo_ibge_7)
    )
      .map((m) => {
        const getVal = (d: "mpox" | "yellowFever" | "flu") => {
          const targetMeasure = disease === d ? measure : "all";
          return filteredRecords
            .filter(
              (r) =>
                r.codigo_ibge_7 === m.codigo_ibge_7 &&
                r.doenca === d &&
                r.medida === targetMeasure
            )
            .reduce((acc, r) => acc + r.quantidade, 0);
        };

        const mpox = getVal("mpox");
        const yellowFever = getVal("yellowFever");
        const flu = getVal("flu");

        // Variação percentual mês atual vs mês anterior
        const sumMonth = (comp: string) =>
          records
            .filter(
              (r) =>
                r.codigo_ibge_7 === m.codigo_ibge_7 &&
                r.competencia === comp &&
                r.medida === "all"
            )
            .reduce((acc, r) => acc + r.quantidade, 0);

        const currTotal = sumMonth(lastComp);
        const prevTotal = sumMonth(prevComp);
        const trendPct =
          prevTotal > 0
            ? Math.round(((currTotal - prevTotal) / prevTotal) * 100)
            : currTotal > 0
            ? 10
            : 0;

        // Nível de atenção epidemiológica
        const attention: "low" | "moderate" | "high" =
          yellowFever >= 3 || mpox >= 50 || flu >= 4000
            ? "high"
            : yellowFever >= 1 || mpox >= 15 || flu >= 1200
            ? "moderate"
            : "low";

        return {
          name: m.nome,
          code: m.codigo_ibge_7,
          region: m.regiao,
          mpox,
          yellowFever,
          flu,
          trend: trendPct,
          attention,
        };
      })
      .filter((m) => {
        if (!minValue) return true;
        if (disease === "mpox") return m.mpox >= minValue;
        if (disease === "yellowFever") return m.yellowFever >= minValue;
        if (disease === "flu") return m.flu >= minValue;
        return m.mpox + m.yellowFever + m.flu >= minValue;
      });

    const totals = {
      mpox: municipalities.reduce((acc, m) => acc + m.mpox, 0),
      yellowFever: municipalities.reduce((acc, m) => acc + m.yellowFever, 0),
      flu: municipalities.reduce((acc, m) => acc + m.flu, 0),
    };

    const formattedDate = (updatedAt || new Date()).toLocaleString("pt-BR", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });

    return res.json({
      updatedAt: formattedDate,
      municipalities,
      totals,
      trend,
    });
  } catch (err: any) {
    console.error("[GET /api/dashboard]", err);
    return res.status(500).json({ error: err?.message || "Erro ao montar dashboard." });
  }
});

// POST /api/etl/sync -> Força atualização manual do cache em memória
dashboardRouter.post("/etl/sync", async (_req, res) => {
  const summary = await runMemoryEtlSync();
  return res.json({ status: "completed", summary });
});