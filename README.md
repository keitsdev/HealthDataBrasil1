# Bahia Alerta

Painel de vigilância em saúde do estado da Bahia (mpox, febre amarela — epizootias — e síndrome gripal), com mapa interativo dos municípios, filtros por doença e comparação entre cidades.

## Estrutura
- `client/` — front-end React + Vite (mapa SVG, filtros, comparação, tendência).
- `client/src/lib/api/` — camada de integração (contratos + provider mock/HTTP).
- `server/`, `drizzle/`, `shared/` — base do back-end, a ser evoluída pela equipe responsável.
- `docs/INTEGRACAO.md` — fontes oficiais, contrato de dados e códigos IBGE.

## Rodar localmente
```bash
pnpm install   # ou npm install --legacy-peer-deps
pnpm dev
```
Sem `VITE_API_BASE_URL`, o painel usa dados demonstrativos locais.

## Variáveis de ambiente (back-end)
`APP_ID`, `SESSION_SECRET`, `DATABASE_URL`, `SERVICES_API_URL`, `SERVICES_API_KEY`, `SERVICES_BROWSER_KEY`, `OAUTH_SERVER_URL`, `OAUTH_PORTAL_URL`, `STORAGE_GATEWAY_MODE`.
