# Integração Front-end ↔ Back-end / Banco (Bahia Alerta)

O front consome **uma única chamada**: `GET {VITE_API_BASE_URL}/api/dashboard?uf=BA&disease=&measure=&period=&minValue=&municipio=` → `DashboardSnapshot` (ver `client/src/lib/healthData.ts` e `client/src/lib/api/contracts.ts`). Sem `VITE_API_BASE_URL`, o front usa o snapshot local (demonstrativo).

## Fontes oficiais (responsabilidade do back-end)
| Doença | Endpoint | Observações |
|---|---|---|
| Mpox | `https://apidadosabertos.saude.gov.br/vigilancia-e-meio-ambiente/mpox` | Paginação `limit/offset`; filtrar UF=BA e município no back-end. |
| Febre amarela (epizootias) | `https://apidadosabertos.saude.gov.br/arboviroses/febre-amarela-epzootias` | Campos: UF e município de **ocorrência** (cód. IBGE), data, SE, mês, ano. |
| Síndrome gripal | API OpenSearch e-SUS Notifica (manual DATASUS) | Filtrar estado/município de residência = BA. |

**Atenção:** as URLs enviadas continham `/v1//`. Segundo o Swagger público (`/static/swagger.json`), os recursos ficam na **raiz do host**, sem `/v1` (relatos de 404 ao usar `/v1`). Valide cada endpoint com o back-end antes de ir a produção; os nomes exatos dos campos devem ser confirmados no JSON real.

## Municípios (IBGE 7 dígitos)
Salvador 2927408 · Feira de Santana 2910800 · Vitória da Conquista 2933307 · Camaçari 2905701 · Juazeiro 2918407 · Itabuna 2914802 · Ilhéus 2913606 · Barreiras 2903201 · Porto Seguro 2925303 · Alagoinhas 2900702 · Eunápolis 2910727 · Paulo Afonso 2924009. Algumas APIs usam 6 dígitos: normalizar no back-end.

## Dados esperados por município
`mpox`, `yellowFever`, `flu` (totais) já filtrados por `measure`/`period`; `trend`; `attention`. Hoje o filtro "tipo de dado" aplica proporções demonstrativas (`DISEASES[].measures[].share`) — substituir por valores reais vindos da API.
