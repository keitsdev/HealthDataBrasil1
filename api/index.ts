import { createApp } from "../server/_core/index.js";

let appPromise: ReturnType<typeof createApp> | null = null;

export default async function handler(req: any, res: any) {
  try {
    if (!appPromise) {
      appPromise = createApp().catch((error) => {
        appPromise = null;
        throw error;
      });
    }
    const app = await appPromise;
    return app(req, res);
  } catch (error) {
    console.error("[api/index] Erro ao inicializar a aplicação:", error);
    appPromise = null;
    if (!res.headersSent) {
      res.status(500).json({
        error: error instanceof Error ? error.message : "Erro interno ao inicializar o servidor.",
      });
    }
  }
}