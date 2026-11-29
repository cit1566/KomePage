import assert from "node:assert/strict";
import test from "node:test";
import { hasDiaryAuthorClaim } from "../src/libs/auth/diaryAuthor.ts";

test("grants author access only for the admin-managed boolean claim", () => {
  assert.equal(hasDiaryAuthorClaim({ app_metadata: { diary_author: true } }), true);
  assert.equal(hasDiaryAuthorClaim({ app_metadata: { diary_author: "true" } }), false);
  assert.equal(hasDiaryAuthorClaim({ app_metadata: { diary_author: false } }), false);
});

test("denies access when the user or author claim is missing", () => {
  assert.equal(hasDiaryAuthorClaim(null), false);
  assert.equal(hasDiaryAuthorClaim(undefined), false);
  assert.equal(hasDiaryAuthorClaim({ app_metadata: {} }), false);
});
