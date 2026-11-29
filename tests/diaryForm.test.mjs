import assert from "node:assert/strict";
import test from "node:test";
import { applyDiaryFormChange, diaryFormValuesFromDiary } from "../src/libs/api/diaryForm.ts";

test("loads all persisted diary fields into the editor without losing metadata", () => {
  assert.deepEqual(diaryFormValuesFromDiary({
    title: "기록 제목",
    content: ["첫 문단", "둘째 문단"],
    date: "2026-11-29",
    excerpt: "요약",
    tag: "일상",
    img: "https://example.com/cover.jpg",
    alt: "저녁 하늘",
    mood: "평온해요",
    weather: "맑음",
  }), {
    title: "기록 제목",
    content: "첫 문단\n\n둘째 문단",
    date: "2026-11-29",
    excerpt: "요약",
    tag: "일상",
    imageUrl: "https://example.com/cover.jpg",
    alt: "저녁 하늘",
    mood: "평온해요",
    weather: "맑음",
  });
});

test("first edit change keeps every untouched persisted field", () => {
  const initialValues = diaryFormValuesFromDiary({
    title: "기존 제목",
    content: ["본문"],
    date: "2026-11-29",
    excerpt: "요약",
    tag: "일상",
    img: "https://example.com/cover.jpg",
    alt: "표지 설명",
    mood: "평온해요",
    weather: "맑음",
  });
  const emptyValues = {
    title: "", content: "", date: "2026-11-29", excerpt: "", tag: "",
    imageUrl: "", alt: "", mood: "", weather: "",
  };

  assert.deepEqual(
    applyDiaryFormChange(emptyValues, initialValues, true, false, "title", "수정한 제목"),
    { ...initialValues, title: "수정한 제목" },
  );
});

test("normalizes legacy dotted dates and tolerates empty optional fields", () => {
  assert.deepEqual(diaryFormValuesFromDiary({
    title: "",
    content: null,
    date: "2026.3.9",
    excerpt: null,
    tag: null,
    img: null,
    alt: null,
    mood: null,
    weather: null,
  }), {
    title: "",
    content: "",
    date: "2026-03-09",
    excerpt: "",
    tag: "",
    imageUrl: "",
    alt: "",
    mood: "",
    weather: "",
  });
});
