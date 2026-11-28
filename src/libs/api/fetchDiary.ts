import { supabase, type DiaryListList } from "../supabase/supabase";
import type { Diary } from "@/libs/supabase/supabase";

export async function featchDiary(diaryId: Diary["id"]): Promise<Diary> {
  const { data, error } = await supabase
    .from("diaries")
    .select("*")
    .eq("id", diaryId)
    .single();

  if (error) throw error;
  return data;
}

export async function featchDiaries(): Promise<DiaryListList> {
  const { data, error } = await supabase
    .from("diaries")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) throw error; // React Query가 에러로 인식하도록 throw
  return data;
}
