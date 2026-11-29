export const DIARY_IMAGE_BUCKET = "diary-images";
export const DIARY_IMAGE_PREFIX = `storage://${DIARY_IMAGE_BUCKET}/`;
export const MAX_DIARY_IMAGE_BYTES = 5 * 1024 * 1024;
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const PATH = new RegExp(`^(${UUID})/${UUID}\\.(jpg|png|webp|avif)$`);

const IMAGE_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
};

export function diaryImageExtension(mimeType: string): string | null {
  return Object.hasOwn(IMAGE_EXTENSIONS, mimeType) ? IMAGE_EXTENSIONS[mimeType] : null;
}

export function validateDiaryImageFile(file: Pick<File, "size" | "type">): string | null {
  if (!diaryImageExtension(file.type)) return "JPEG, PNG, WebP, AVIF 이미지만 첨부할 수 있습니다.";
  if (file.size <= 0) return "비어 있는 이미지는 첨부할 수 없습니다.";
  if (file.size > MAX_DIARY_IMAGE_BYTES) return "이미지는 5MB 이하로 첨부해 주세요.";
  return null;
}

export function getDiaryImagePath(reference: string): string | null {
  if (!reference.startsWith(DIARY_IMAGE_PREFIX)) return null;
  const path = reference.slice(DIARY_IMAGE_PREFIX.length);
  return PATH.exec(path)?.[0] === path ? path : null;
}

export function getOwnedDiaryImagePath(reference: string, userId: string): string | null {
  const path = getDiaryImagePath(reference);
  return path?.split('/')[0] === userId ? path : null;
}

export function getExternalDiaryImageUrl(reference: string): string | null {
  try {
    const url = new URL(reference);
    return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password ? reference.trim() : null;
  } catch {
    return null;
  }
}
