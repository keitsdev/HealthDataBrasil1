import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;

/**
 * Cliente exclusivo do servidor. A chave secreta/service_role ignora RLS e
 * nunca deve ser importada por módulos do client/ nem enviada ao navegador.
 * É lazy para que testes/builds sem as variáveis de produção possam carregar
 * os módulos do servidor sem falhar antes de atender uma rota.
 */
export function getSupabase(): SupabaseClient {
  if (client) return client;

  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").trim();
  const key = (
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    ""
  ).trim();

  if (!url || !key) {
    throw new Error(
      "Supabase não configurado: defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY (ou SUPABASE_SECRET_KEY) no ambiente do servidor."
    );
  }

  client = createClient(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });

  return client;
}