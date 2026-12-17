import type { InsertUser } from "../drizzle/schema.js";
import { ENV } from "./_core/env.js";
import { getSupabase } from "./_core/supabase.js";

export async function getDb() {
  try {
    return getSupabase();
  } catch (error) {
    console.warn("[Database] Supabase não disponível:", error);
    return null;
  }
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }

  const supabase = getSupabase();

  try {
    const payload: Record<string, unknown> = {
      openId: user.openId,
      lastSignedIn: (user.lastSignedIn ?? new Date()).toISOString(),
    };

    if (user.name !== undefined) payload.name = user.name ?? null;
    if (user.email !== undefined) payload.email = user.email ?? null;
    if (user.loginMethod !== undefined) payload.loginMethod = user.loginMethod ?? null;

    if (user.role !== undefined) {
      payload.role = user.role;
    } else if (user.openId === ENV.ownerOpenId) {
      payload.role = "admin";
    }

    const { error } = await supabase
      .from("users")
      .upsert(payload, { onConflict: "openId" });

    if (error) {
      throw error;
    }
  } catch (error) {
    console.error("[Database] Failed to upsert user:", error);
    throw error;
  }
}

export async function getUserByOpenId(openId: string) {
  const supabase = await getDb();
  if (!supabase) {
    console.warn("[Database] Cannot get user: database not available");
    return undefined;
  }

  const { data, error } = await supabase
    .from("users")
    .select("*")
    .eq("openId", openId)
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error("[Database] Failed to get user by openId:", error);
    return undefined;
  }

  return data ?? undefined;
}