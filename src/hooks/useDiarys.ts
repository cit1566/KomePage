import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createDiary, deleteDiary, fetchDiaries, fetchDiary, updateDiary } from "@/libs/api/diary";
import { ensureSupabaseConfigured, supabase, type Diary, type DiaryUpdate } from "@/libs/supabase/supabase";

export const diaryKeys = {
  all: ["diaries"] as const,
  list: () => [...diaryKeys.all, "list"] as const,
  detail: (id: string | undefined) => [...diaryKeys.all, "detail", id] as const,
};

export const authKeys = { user: ["auth", "user"] as const };

export function useCurrentUser() {
  return useQuery({
    queryKey: authKeys.user,
    queryFn: async () => {
      ensureSupabaseConfigured();
      const { data, error } = await supabase.auth.getUser();
      if (error && error.name !== "AuthSessionMissingError") throw error;
      return data.user ?? null;
    },
    staleTime: 30_000,
  });
}

export function useDiary(id: string | undefined) {
  return useQuery({
    queryKey: diaryKeys.detail(id),
    queryFn: () => fetchDiary(id!),
    enabled: Boolean(id),
  });
}

export function useDiaries() {
  return useQuery({ queryKey: diaryKeys.list(), queryFn: fetchDiaries });
}

function useRefreshDiaries() {
  const queryClient = useQueryClient();
  return async (id?: string) => {
    await queryClient.invalidateQueries({ queryKey: diaryKeys.all });
    if (id) await queryClient.invalidateQueries({ queryKey: diaryKeys.detail(id) });
  };
}

export function useCreateDiary() {
  const refresh = useRefreshDiaries();
  return useMutation({
    mutationFn: createDiary,
    onSuccess: (diary) => refresh(diary.id),
  });
}

export function useUpdateDiary() {
  const refresh = useRefreshDiaries();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: Omit<DiaryUpdate, "id" | "user_id"> }) => updateDiary(id, input),
    onSuccess: (diary) => refresh(diary.id),
  });
}

export function useDeleteDiary() {
  const refresh = useRefreshDiaries();
  return useMutation({
    mutationFn: (id: Diary["id"]) => deleteDiary(id),
    onSuccess: () => refresh(),
  });
}
