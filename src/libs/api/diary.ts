import { canWriteDiary } from "@/libs/auth/diaryAuthor";
import { sanitizeDiaryUpdate } from "@/libs/api/diaryValidation";
import { removeDiaryImageIfOwned } from "@/libs/storage/diaryImage";
import { supabase, ensureSupabaseConfigured, type Diary, type DiaryInsert, type DiaryUpdate } from "@/libs/supabase/supabase";

async function requireSignedInUser() {
  ensureSupabaseConfigured();
  const { data, error } = await supabase.auth.getUser();
  if (error) throw error;
  if (!data.user) throw new Error("일기를 작성하거나 수정하려면 먼저 로그인해 주세요.");
  if (!canWriteDiary(data.user)) throw new Error("로그인 상태를 확인할 수 없습니다. 다시 로그인해 주세요.");
  return data.user;
}

export async function fetchDiaries(viewer: string | null, signal: AbortSignal, range?: { start: number; end: number }): Promise<Diary[]> {
  ensureSupabaseConfigured();
  let query = supabase.from("diaries").select("*");
  if (viewer) {
    query = query.or(`status.eq.published,user_id.eq.${viewer}`);
  } else {
    query = query.eq("status", "published");
  }
  query = query.order("date", { ascending: false }).order("created_at", { ascending: false }).order("id", { ascending: false });
  if (range) query = query.range(range.start, range.end);
  const { data, error } = await query.abortSignal(signal);
  if (error) throw error;
  return data.filter((entry) => entry.status === "published" || Boolean(viewer && entry.user_id === viewer));
}

export async function fetchRecentPublicDiaries(signal: AbortSignal): Promise<Diary[]> {
  ensureSupabaseConfigured();
  const { data, error } = await supabase.from("diaries").select("*").eq("status", "published")
    .order("date", { ascending: false }).order("created_at", { ascending: false }).order("id", { ascending: false })
    .limit(3).abortSignal(signal);
  if (error) throw error;
  return data.filter((entry) => entry.status === "published").slice(0, 3);
}

export async function fetchDiary(id: string, viewer: string | null, signal: AbortSignal): Promise<Diary | null> {
  ensureSupabaseConfigured();
  let query = supabase.from("diaries").select("*").eq("id", id);
  query = viewer
    ? query.or(`status.eq.published,user_id.eq.${viewer}`)
    : query.eq("status", "published");
  const { data, error } = await query.abortSignal(signal).maybeSingle();
  if (error) throw error;
  return data && (data.status === "published" || Boolean(viewer && data.user_id === viewer)) ? data : null;
}

export async function createDiary(input: Omit<DiaryInsert, "user_id">): Promise<Diary> {
  const user = await requireSignedInUser();
  const { data, error } = await supabase
    .from("diaries")
    .insert({ ...input, user_id: user.id })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function updateDiary(
  id: string,
  input: Omit<DiaryUpdate, "user_id" | "id">,
): Promise<Diary> {
  const user = await requireSignedInUser();
  const { data, error } = await supabase
    .from("diaries")
    .update(sanitizeDiaryUpdate(input))
    .eq("id", id)
    .eq("user_id", user.id)
    .select("*")
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("일기를 찾을 수 없거나 수정 권한이 없습니다.");
  return data;
}

export async function deleteDiary(id: string): Promise<void> {
  const user = await requireSignedInUser();
  const { data, error } = await supabase
    .from("diaries")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id, img")
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("일기를 찾을 수 없거나 삭제 권한이 없습니다.");
  if (data.img) {
    try {
      await removeDiaryImageIfOwned(data.img, user.id);
    } catch {
      // The diary row is already deleted; cleanup failure leaves only an orphaned object.
      console.warn("Deleted diary image cleanup failed.");
    }
  }
}
