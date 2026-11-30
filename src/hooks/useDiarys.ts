import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import type { User } from "@supabase/supabase-js";
import { createDiary, deleteDiary, fetchDiaries, fetchDiary, fetchRecentPublicDiaries, updateDiary } from "@/libs/api/diary";
import { ensureSupabaseConfigured, supabase, type Diary, type DiaryUpdate } from "@/libs/supabase/supabase";

export const diaryKeys = {
  all: ["diaries"] as const,
  list: (viewer: string | null) => [...diaryKeys.all, "list", viewer] as const,
  detail: (id: string | undefined) => [...diaryKeys.all, "detail", id] as const,
};

export const authKeys = { user: ["auth", "user"] as const };

export function useDiaryAuthLifecycle() {
  const client = useQueryClient();
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "INITIAL_SESSION") return;
      const next = session?.user ?? null;
      const previous = client.getQueryData<User | null>(authKeys.user);
      if (previous === undefined || previous?.id !== next?.id) {
        void client.cancelQueries({ queryKey: authKeys.user });
        const sessionQueries = { queryKey: diaryKeys.all, predicate: (query: { queryKey: readonly unknown[] }) => query.queryKey[1] !== "recent-public" };
        void client.cancelQueries(sessionQueries);
        client.removeQueries(sessionQueries);
      }
      client.setQueryData(authKeys.user, next);
    });
    return () => subscription.unsubscribe();
  }, [client]);
}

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
  const auth = useCurrentUser();
  const viewer = auth.data?.id ?? null;
  const query = useQuery({
    queryKey: [...diaryKeys.detail(id), viewer],
    queryFn: ({ signal }) => fetchDiary(id!, viewer, signal),
    enabled: Boolean(id) && !auth.isPending,
  });
  return { ...query, isLoading: Boolean(id) && (auth.isPending || query.isLoading) };
}

export const DIARY_PAGE_SIZE = 24;

export function useDiaries(page?: number) {
  const auth = useCurrentUser();
  const viewer = auth.data?.id ?? null;
  const query = useQuery({
    queryKey: [...diaryKeys.list(viewer), page ?? null],
    queryFn: ({ signal }) => fetchDiaries(viewer, signal, page === undefined ? undefined : {
      start: (page - 1) * DIARY_PAGE_SIZE, end: page * DIARY_PAGE_SIZE,
    }),
    enabled: !auth.isPending,
  });
  return { ...query, isLoading: auth.isPending || query.isLoading };
}

export function useRecentPublicDiaries() {
  return useQuery({ queryKey: [...diaryKeys.all, "recent-public"], queryFn: ({ signal }) => fetchRecentPublicDiaries(signal) });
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
