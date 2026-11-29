import type { DiaryInsert, DiaryUpdate } from "@/libs/supabase/supabase";

const DIARY_UPDATE_FIELDS = [
  "alt", "content", "date", "excerpt", "img", "mood", "status", "tag", "title", "weather",
] as const satisfies readonly (keyof DiaryUpdate)[];

export function sanitizeDiaryUpdate(input: object): Omit<DiaryUpdate, "id" | "user_id"> {
  const candidate = input as Record<string, unknown>;
  return Object.fromEntries(
    DIARY_UPDATE_FIELDS
      .filter((field) => Object.hasOwn(candidate, field))
      .map((field) => [field, candidate[field]]),
  ) as Omit<DiaryUpdate, "id" | "user_id">;
}

export function firstSentenceFromContent(content: unknown): string | null {
  const body = typeof content === "string"
    ? content
    : Array.isArray(content)
      ? content.filter((part): part is string => typeof part === "string").join(" ")
      : "";
  const normalized = body.replace(/\s+/gu, " ").trim();
  if (!normalized) return null;

  const sentence = normalized.match(/^.*?[.!?。！？．…]+(?:["'”’」』）)\]】》〉]*)?(?=\s|$)/u)?.[0];
  return sentence?.trim() || normalized;
}

export interface DiaryFormValues {
  title: string;
  content: string;
  date: string;
  excerpt: string;
  tag: string;
  imageUrl: string;
  alt: string;
  mood: string;
  weather: string;
}

export function validateDiary(values: DiaryFormValues): string | null {
  if (!values.title.trim()) return "제목을 입력해 주세요.";
  if (!values.content.trim()) return "본문을 입력해 주세요.";
  if (!values.date) return "작성일을 입력해 주세요.";
  if (values.imageUrl) {
    try {
      const imageUrl = new URL(values.imageUrl);
      if (imageUrl.protocol !== "http:" && imageUrl.protocol !== "https:") {
        return "이미지 주소는 http 또는 https URL이어야 합니다.";
      }
    } catch {
      return "올바른 이미지 URL을 입력해 주세요.";
    }
  }
  return null;
}

export function toDiaryPayload(
  values: DiaryFormValues,
  userId: string,
  status: "published" | "draft",
): DiaryInsert {
  const paragraphs = values.content
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

  return {
    title: values.title.trim(),
    content: paragraphs,
    date: values.date,
    excerpt: values.excerpt.trim() ? values.excerpt : values.content.trim().slice(0, 180),
    tag: values.tag.trim() || null,
    img: values.imageUrl.trim() || null,
    alt: values.alt.trim() || values.title.trim(),
    mood: values.mood || null,
    weather: values.weather || null,
    user_id: userId,
    status,
  };
}
