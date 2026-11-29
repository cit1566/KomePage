import { createClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseKey);
export function ensureSupabaseConfigured() {
  if (!isSupabaseConfigured) {
    throw new Error("Supabase 설정이 없습니다. .env.local의 VITE_SUPABASE_URL과 VITE_SUPABASE_PUBLISHABLE_KEY를 설정해 주세요.");
  }
}

// Keep the UI renderable when environment variables are missing; every API entry
// point checks configuration before making a request.
export const supabase = createClient<Database>(
  supabaseUrl || "https://missing-project.supabase.co",
  supabaseKey || "missing-publishable-key",
);

// ----------------------
// Types
// ----------------------
export type { Database };
export type Diary = Database["public"]["Tables"]["diaries"]["Row"];
export type DiaryInsert = Database["public"]["Tables"]["diaries"]["Insert"];
export type DiaryUpdate = Database["public"]["Tables"]["diaries"]["Update"];
export type DiaryList = Database["public"]["Tables"]["diaries"]["Row"][];
export type DiaryListInsert =
  Database["public"]["Tables"]["diaries"]["Insert"][];
export type DiaryListUpdate =
  Database["public"]["Tables"]["diaries"]["Update"][];
export type DiaryListList = Database["public"]["Tables"]["diaries"]["Row"][];
export type DiaryListListInsert =
  Database["public"]["Tables"]["diaries"]["Insert"][];
export type DiaryListListUpdate =
  Database["public"]["Tables"]["diaries"]["Update"][];
// ----------------------
