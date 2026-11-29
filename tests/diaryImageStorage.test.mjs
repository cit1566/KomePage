import assert from "node:assert/strict";
import test from "node:test";
import { DIARY_IMAGE_BUCKET } from "../src/libs/storage/diaryImageRules.ts";
import { createDiaryImageStorageClient } from "../src/libs/storage/diaryImageClient.ts";
const uid = "12345678-1234-1234-1234-123456789abc";
const id = "abcdefab-1234-1234-1234-123456789abc";
const path = `${uid}/${id}.png`;
const reference = `storage://${DIARY_IMAGE_BUCKET}/${path}`;
function setup() {
  const calls = [];
  const client = { from(bucket) {
    assert.equal(bucket, DIARY_IMAGE_BUCKET);
    return {
      async upload(path, file, options) { calls.push({path, file, options}); return {data:{path},error:null}; },
      async remove(paths) { calls.push(paths); return {error:null}; },
    };
  }};
  return {calls, api:createDiaryImageStorageClient(client, () => id)};
}
test("uploads without upsert and returns only a stable managed reference", async () => {
  const {calls, api} = setup();
  const file = {type:"image/png",size:128};
  assert.deepEqual(await api.upload(file, uid), {path, reference});
  assert.deepEqual(calls, [{path, file, options:{cacheControl:"0",contentType:"image/png",upsert:false}}]);
});
test("does not send external or foreign paths to Storage for deletion", async () => {
  const {calls, api} = setup();
  assert.equal(await api.removeIfOwned("https://example.org/a.png", uid), false);
  assert.equal(await api.removeIfOwned(reference, id), false);
  assert.deepEqual(calls, []);
});
test("removes only the exact managed object for the current UID", async () => {
  const {calls, api} = setup();
  assert.equal(await api.removeIfOwned(reference, uid), true);
  assert.deepEqual(calls, [[path]]);
});
