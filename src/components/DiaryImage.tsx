import { useQuery } from "@tanstack/react-query";
import { diaryKeys, useCurrentUser } from "@/hooks/useDiarys";
import { fetchDiaryImageUrl } from "@/libs/storage/diaryImage";
import { getExternalDiaryImageUrl, getOwnedDiaryImagePath } from "@/libs/storage/diaryImageRules";
import type { Diary } from "@/libs/supabase/supabase";

interface Props {
  diary: Pick<Diary, "id" | "img" | "user_id" | "status">;
  alt: string;
  className?: string;
  fallback?: string;
}

export default function DiaryImage({ diary, alt, className, fallback }: Props) {
  const { data: user } = useCurrentUser();
  const reference = diary.img ?? "";
  const managed = Boolean(diary.user_id && getOwnedDiaryImagePath(reference, diary.user_id));
  const canSeeManaged = managed && (diary.status === "published" || Boolean(user && user.id === diary.user_id));
  const signed = useQuery({
    queryKey: [...diaryKeys.all, "image", diary.id, reference, diary.status, user?.id ?? null],
    queryFn: ({ signal }) => fetchDiaryImageUrl(diary.id, signal),
    enabled: canSeeManaged,
    staleTime: 30_000,
    gcTime: 0,
    retry: false,
  });
  const url = (canSeeManaged ? signed.data : getExternalDiaryImageUrl(reference)) || fallback;
  return url ? <img src={url} alt={alt} className={className} loading={managed ? "eager" : "lazy"} referrerPolicy="no-referrer" /> : null;
}
