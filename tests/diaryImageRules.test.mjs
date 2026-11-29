import assert from "node:assert/strict";
import test from "node:test";
import {
  DIARY_IMAGE_BUCKET,
  MAX_DIARY_IMAGE_BYTES,
  diaryImageExtension,
  getOwnedDiaryImagePath,
  getExternalDiaryImageUrl,
  validateDiaryImageFile,
} from "../src/libs/storage/diaryImageRules.ts";

test("accepts supported raster images up to the configured size limit", () => {
  for (const [type, extension] of [
    ["image/jpeg", "jpg"],
    ["image/png", "png"],
    ["image/webp", "webp"],
    ["image/avif", "avif"],
  ]) {
    assert.equal(validateDiaryImageFile({ type, size: MAX_DIARY_IMAGE_BYTES }), null);
    assert.equal(diaryImageExtension(type), extension);
  }
});

test("rejects unsupported, empty, and oversized files", () => {
  assert.match(validateDiaryImageFile({ type: "image/svg+xml", size: 100 }) ?? "", /JPEG|PNG|WebP|AVIF/);
  assert.match(validateDiaryImageFile({ type: "image/png", size: 0 }) ?? "", /비어/);
  assert.match(validateDiaryImageFile({ type: "image/png", size: MAX_DIARY_IMAGE_BYTES + 1 }) ?? "", /5MB/);
  assert.equal(diaryImageExtension("image/svg+xml"), null);
});

test("accepts an exact managed reference only for the owning UID", () => {
  const uid = "12345678-1234-1234-1234-123456789abc";
  const path = `${uid}/abcdefab-1234-1234-1234-123456789abc.webp`;
  const ref = `storage://${DIARY_IMAGE_BUCKET}/${path}`;
  assert.equal(getOwnedDiaryImagePath(ref, uid), path);
  assert.equal(getOwnedDiaryImagePath(ref, "00000000-0000-0000-0000-000000000000"), null);
  for (const bad of [`${ref}?x=y`, ref.replace(DIARY_IMAGE_BUCKET, "other"), ref.replace(".webp", "%2f.webp"), ref.replace(".webp", ".svg"), ref.replace("/abcdef", "/../abcdef")]) {
    assert.equal(getOwnedDiaryImagePath(bad, uid), null);
    assert.equal(getExternalDiaryImageUrl(bad), null);
  }
});

test("preserves legacy web URLs without accepting executable or inline schemes", () => {
  for (const url of ["https://example.org/a.jpg", "http://example.org/a.png"]) assert.equal(getExternalDiaryImageUrl(url), url);
  for (const url of ["javascript:alert(1)", "data:image/png;base64,abc", "//example.org/a.png"]) assert.equal(getExternalDiaryImageUrl(url), null);
  assert.equal(diaryImageExtension("constructor"), null);
});
