import assert from "node:assert/strict";
import test from "node:test";
import { firstSentenceFromContent } from "../src/libs/api/diaryValidation.ts";

test("returns only the first punctuated sentence from diary paragraph arrays", () => {
  assert.equal(
    firstSentenceFromContent(["하루하루를 살아간다는 건, 사실 소중함을 배우는 과정이다. 다음 문장이다.", "둘째 문단입니다."]),
    "하루하루를 살아간다는 건, 사실 소중함을 배우는 과정이다.",
  );
});

test("returns the whole normalized body when no sentence-ending punctuation exists", () => {
  assert.equal(
    firstSentenceFromContent("첫 문장에 마침표가 없음\n\n둘째 문단"),
    "첫 문장에 마침표가 없음 둘째 문단",
  );
});

test("normalizes line breaks and repeated whitespace before extracting a sentence", () => {
  assert.equal(
    firstSentenceFromContent("하루하루를 살아간다는 건,\n  사실 소중함을 배우는 과정이다.\n\n둘째 문장입니다."),
    "하루하루를 살아간다는 건, 사실 소중함을 배우는 과정이다.",
  );
});

test("recognizes Korean punctuation and includes the closing quotation mark", () => {
  assert.equal(
    firstSentenceFromContent("“첫 문장입니다！”\n둘째 문장입니다？ 마지막입니다。"),
    "“첫 문장입니다！”",
  );
});

test("returns null when diary content is empty or not text", () => {
  assert.equal(firstSentenceFromContent(["", 42, null]), null);
  assert.equal(firstSentenceFromContent(null), null);
});
