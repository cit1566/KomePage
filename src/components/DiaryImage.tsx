import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { diaryKeys, useCurrentUser } from "@/hooks/useDiarys";
import { fetchDiaryImageUrl } from "@/libs/storage/diaryImage";
import { getExternalDiaryImageUrl, getOwnedDiaryImagePath } from "@/libs/storage/diaryImageRules";
import type { Diary } from "@/libs/supabase/supabase";

interface Props {
  diary: Pick<Diary, "id" | "img" | "user_id" | "status">;
  alt: string;
  className?: string;
  fallback?: string;
  fallbackClassName?: string;
}

export default function DiaryImage({ diary, alt, className, fallback, fallbackClassName }: Props) {
  const { data: user } = useCurrentUser();
  const imageRef = useRef<HTMLImageElement>(null);
  const [nearViewport, setNearViewport] = useState(false);
  const reference = diary.img ?? "";
  const managed = Boolean(diary.user_id && getOwnedDiaryImagePath(reference, diary.user_id));
  const canSeeManaged = managed && (diary.status === "published" || Boolean(user && user.id === diary.user_id));
  const needsObservation = managed && Boolean(fallback) && typeof IntersectionObserver !== "undefined";
  useEffect(() => {
    if (!needsObservation || nearViewport || !imageRef.current) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setNearViewport(true);
        observer.disconnect();
      }
    }, { rootMargin: "160px 0px" });
    observer.observe(imageRef.current);
    return () => observer.disconnect();
  }, [needsObservation, nearViewport]);
  const signed = useQuery({
    queryKey: [...diaryKeys.all, "image", diary.id, reference, diary.status, diary.status === "published" ? null : user?.id ?? null],
    queryFn: ({ signal }) => fetchDiaryImageUrl(diary.id, signal),
    enabled: canSeeManaged && (!needsObservation || nearViewport),
    staleTime: 30_000,
    gcTime: 0,
    retry: false,
  });
  const resolved = canSeeManaged ? signed.data : getExternalDiaryImageUrl(reference);
  const url = resolved || fallback;
  const imageClass = [className, !resolved && fallbackClassName].filter(Boolean).join(' ') || undefined;
  return url ? <img ref={imageRef} src={url} alt={alt} className={imageClass} loading={managed && !needsObservation ? "eager" : "lazy"} referrerPolicy="no-referrer" /> : null;
}
