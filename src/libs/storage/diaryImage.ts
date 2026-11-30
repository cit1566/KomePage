import { createDiaryImageStorageClient } from "./diaryImageClient";
import { ensureSupabaseConfigured, supabase } from "@/libs/supabase/supabase";

const diaryImageStorage = createDiaryImageStorageClient(supabase.storage);

export const diaryImageUploadsEnabled = import.meta.env.VITE_DIARY_IMAGE_UPLOADS === "true";

export async function fetchDiaryImageUrl(diaryId: string, signal: AbortSignal): Promise<string> {
  ensureSupabaseConfigured();
  const { data, error } = await supabase.functions.invoke<{ signedUrl: string }>("diary-image", {
    body: { diaryId },
    signal,
  });
  if (error || !data?.signedUrl) throw new Error("이미지를 불러오지 못했습니다.");
  const base = new URL(import.meta.env.VITE_SUPABASE_URL);
  const url = new URL(data.signedUrl, base.origin);
  if (url.origin !== base.origin || url.username || url.password || url.hash ||
      !url.pathname.startsWith("/storage/v1/object/sign/diary-images/") || !url.searchParams.get("token")) {
    throw new Error("이미지 주소를 확인할 수 없습니다.");
  }
  return url.href;
}

export async function uploadDiaryImage(file: File, userId: string) {
  if (!diaryImageUploadsEnabled) throw new Error("이미지 파일 첨부가 아직 활성화되지 않았습니다.");
  ensureSupabaseConfigured();
  return diaryImageStorage.upload(file, userId);
}

export async function removeDiaryImageIfOwned(imageUrl: string, userId: string) {
  ensureSupabaseConfigured();
  return diaryImageStorage.removeIfOwned(imageUrl, userId);
}
