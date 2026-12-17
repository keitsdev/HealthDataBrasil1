import "dotenv/config";
import express, { type NextFunction, type Request, type Response } from "express";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { dashboardRouter } from "../server/routes/dashboards";
import { registerOAuthRoutes } from "../server/_core/oauth";
import { publicPlatformScript } from "../server/_core/publicConfig";
import { appRouter } from "../server/routers";
import { createContext } from "../server/_core/context";

// Handler serverless sem importar o servidor local/Vite.
const app = express();
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ limit: "1mb", extended: true }));

app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
app.use("/api", dashboardRouter);
app.get("/api/platform/config.js", (_req, res) => {
  res.set("Cache-Control", "no-store").type("application/javascript").send(publicPlatformScript());
});
registerOAuthRoutes(app);
app.use(
  "/api/trpc",
  createExpressMiddleware({
    router: appRouter,
    createContext,
  }),
);

app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error("[Vercel API handler]", error);
  res.status(500).json({
    error: error instanceof Error ? error.message : "Erro interno na função da API.",
  });
});

export default function handler(req: Request, res: Response) {
  return app(req, res);
}
