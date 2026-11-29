import type { DiaryFormValues } from "./diaryValidation.ts";

export interface DiaryFormRecord {
  title?: unknown;
  content?: unknown;
  date?: unknown;
  excerpt?: unknown;
  tag?: unknown;
  img?: unknown;
  alt?: unknown;
  mood?: unknown;
  weather?: unknown;
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function dateInputValue(value: unknown): string {
  const date = text(value).slice(0, 10);
  const match = date.match(/^(\d{4})[.-](\d{1,2})[.-](\d{1,2})$/);
  return match
    ? `${match[1]}-${match[2].padStart(2, "0")}-${match[3].padStart(2, "0")}`
    : date.replaceAll(".", "-");
}

function contentText(value: unknown): string {
  if (typeof value === "string") return value;
  if (!Array.isArray(value)) return "";
  return value.filter((paragraph): paragraph is string => typeof paragraph === "string").join("\n\n");
}

export function diaryFormValuesFromDiary(diary: DiaryFormRecord): DiaryFormValues {
  return {
    title: text(diary.title),
    content: contentText(diary.content),
    date: dateInputValue(diary.date),
    excerpt: text(diary.excerpt),
    tag: text(diary.tag),
    imageUrl: text(diary.img),
    alt: text(diary.alt),
    mood: text(diary.mood),
    weather: text(diary.weather),
  };
}

export function applyDiaryFormChange(
  currentValues: DiaryFormValues,
  initialValues: DiaryFormValues | null,
  isEditing: boolean,
  isDirty: boolean,
  field: keyof DiaryFormValues,
  value: string,
): DiaryFormValues {
  const baseValues = isEditing && initialValues && !isDirty ? initialValues : currentValues;
  return { ...baseValues, [field]: value };
}
