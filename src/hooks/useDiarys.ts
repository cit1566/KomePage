import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { featchDiaries, featchDiary } from "../libs/api/fetchDiary";
import type { Diary, DiaryListList } from "@/libs/supabase/supabase";

export const diaryKeys = {
  all: ["diaries"] as const,
  list: () => [...diaryKeys.all, "list"] as const,
  detail: (id: Diary["id"]) => [...diaryKeys.all, "list", id] as const,
};

export function useDiary(diaryId: Diary["id"] | undefined) {
  return useQuery({
    queryKey: diaryKeys.detail(diaryId ?? ""),
    queryFn: () => featchDiary(diaryId!),
    enabled: !!diaryId,
  });
}

export function useDiaries(): UseQueryResult<DiaryListList, Error> {
  return useQuery({
    queryKey: diaryKeys.list(),
    queryFn: featchDiaries,
  });
}
