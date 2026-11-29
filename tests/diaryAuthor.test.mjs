import assert from "node:assert/strict";
import test from "node:test";
import { canWriteDiary } from "../src/libs/auth/diaryAuthor.ts";

test("allows the only existing authenticated account without a custom metadata claim", () => {
  assert.equal(canWriteDiary({ id: "existing-user" }), true);
});

test("denies write access when there is no authenticated user id", () => {
  assert.equal(canWriteDiary(null), false);
  assert.equal(canWriteDiary(undefined), false);
  assert.equal(canWriteDiary({}), false);
  assert.equal(canWriteDiary({ id: "" }), false);
});
