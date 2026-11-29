import assert from "node:assert/strict";
import test from "node:test";
import { validateDiary, toDiaryPayload, sanitizeDiaryUpdate } from "../src/libs/api/diaryValidation.ts";

test("rejects a blank title and body", () => {
  assert.equal(validateDiary({
    title: " ", content: "", date: "2026-11-29", excerpt: "", tag: "",
    imageUrl: "", alt: "", mood: "", weather: "",
  }), "제목을 입력해 주세요.");
});

test("persists paragraphs and preserves an existing excerpt", () => {
  const payload = toDiaryPayload({
    title: "  오늘의 기록 ",
    content: "첫 문장입니다. 둘째 문장입니다.\n\n셋째 문단입니다.",
    date: "2026-11-29",
    excerpt: "기존 요약은 그대로 보존",
    tag: " 일상 ",
    imageUrl: "",
    alt: "",
    mood: "평온해요",
    weather: "맑음",
  }, "user-1", "published");
  assert.deepEqual(payload.content, ["첫 문장입니다. 둘째 문장입니다.", "셋째 문단입니다."]);
  assert.equal(payload.title, "오늘의 기록");
  assert.equal(payload.user_id, "user-1");
  assert.equal(payload.status, "published");
  assert.equal(payload.excerpt, "기존 요약은 그대로 보존");
});

test("leaves the optional diary introduction empty when cleared", () => {
  const payload = toDiaryPayload({
    title: "제목", content: "본문 첫 문장입니다. 다음 문장입니다.", date: "2026-11-29",
    excerpt: " ", tag: "", imageUrl: "", alt: "", mood: "", weather: "",
  }, "user-1", "draft");
  assert.equal(payload.excerpt, null);
});

test("strips owner and identifier fields from update payloads", () => {
  assert.deepEqual(
    sanitizeDiaryUpdate({ title: "updated", id: "other-row", user_id: "other-user", created_at: "old" }),
    { title: "updated" },
  );
});

test("rejects malformed image URLs", () => {
  assert.equal(validateDiary({
    title: "제목", content: "본문", date: "2026-11-29", excerpt: "", tag: "",
    imageUrl: "https://", alt: "", mood: "", weather: "",
  }), "올바른 이미지 URL을 입력해 주세요.");
});
