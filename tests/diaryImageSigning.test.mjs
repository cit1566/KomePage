import assert from "node:assert/strict";
import test from "node:test";

const diaryId = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const user_id = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const outsider = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const path = `${user_id}/dddddddd-dddd-dddd-dddd-dddddddddddd.webp`;
const img = `storage://diary-images/${path}`;
const anonKey = "legacy-anon-key";
const signedPath = `/storage/v1/object/sign/diary-images/${path}?token=fixture%2Bvalue`;
const signedUrl = `http://internal-gateway:8000${signedPath}`;

async function setup({ row = { status: "published", user_id, img }, verifiedUser = null } = {}) {
  const { createDiaryImageHandler } = await import("../supabase/functions/diary-image/handler.ts");
  const calls = [];
  const handler = createDiaryImageHandler({
    legacyAnonKey: anonKey,
    async findImage(id, viewer) {
      calls.push(["find", id, viewer]);
      return row;
    },
    async getVerifiedUserId(token) {
      calls.push(["verify", token]);
      return verifiedUser;
    },
    async sign(path, expiresIn) {
      calls.push(["sign", path, expiresIn]);
      return signedUrl;
    },
  });
  return { calls, handler };
}

function request(body = { diaryId }, bearer, method = "POST") {
  return new Request("https://functions.example/diary-image", {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(bearer === undefined ? {} : { Authorization: `Bearer ${bearer}` }),
    },
    ...(method === "POST" ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {}),
  });
}

test("signs a published image for an anonymous reader for exactly 60 seconds", async () => {
  const { handler, calls } = await setup();
  const response = await handler(request());
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { signedUrl: signedPath });
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(calls, [["find", diaryId, null], ["sign", path, 60]]);
});

test("rejects signing responses that do not identify the exact requested Storage object", async () => {
  const { createDiaryImageHandler } = await import("../supabase/functions/diary-image/handler.ts");
  for (const badUrl of [signedUrl.replace(".webp", ".png"), signedUrl.split("?")[0], `${signedUrl}#fragment`]) {
    const handler = createDiaryImageHandler({
      async findImage() { return { status: "published", user_id, img }; },
      async getVerifiedUserId() { return null; },
      async sign() { return badUrl; },
    });
    assert.equal((await handler(request())).status, 500);
  }
});

test("accepts a legacy anon bearer on the published path without verifying it as a user", async () => {
  const { handler, calls } = await setup();
  assert.equal((await handler(request({ diaryId }, anonKey))).status, 200);
  assert.deepEqual(calls, [["find", diaryId, null], ["sign", path, 60]]);
});

test("signs a draft only for the Auth-verified exact diary owner", async () => {
  const row = { status: "draft", user_id, img };
  const author = await setup({ row, verifiedUser: user_id });
  assert.equal((await author.handler(request({ diaryId }, "session-jwt"))).status, 200);
  assert.deepEqual(author.calls, [["verify", "session-jwt"], ["find", diaryId, user_id], ["sign", path, 60]]);
});

test("draft and missing IDs follow the same Auth path for callers with a bearer", async () => {
  const missing = await setup({ row: null, verifiedUser: outsider });
  const draft = await setup({ row: { status: "draft", user_id, img }, verifiedUser: outsider });
  for (const fixture of [missing, draft]) {
    assert.equal((await fixture.handler(request({ diaryId }, "session-jwt"))).status, 404);
    assert.deepEqual(fixture.calls, [["verify", "session-jwt"], ["find", diaryId, outsider]]);
  }
});

test("draft and missing IDs return identical HTTP errors to unauthorized callers", async () => {
  const row = { status: "draft", user_id, img };
  const absent = await (await setup({ row: null })).handler(request());
  const absentBody = await absent.text();
  for (const [token, verifiedUser, expectsVerification] of [
    [undefined, null, false], [anonKey, user_id, false], ["invalid-jwt", null, true], ["session-jwt", outsider, true],
  ]) {
    const { handler, calls } = await setup({ row, verifiedUser });
    const response = await handler(request({ diaryId }, token));
    assert.equal(response.status, 404);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.equal(await response.text(), absentBody);
    assert.deepEqual(calls, [...(expectsVerification ? [["verify", token]] : []), ["find", diaryId, expectsVerification ? verifiedUser : null]]);
  }
});

test("does not sign references outside the exact validated owner and object path", async () => {
  for (const badImage of [
    null, "https://example.org/legacy.png", `storage://diary-images/${outsider}/${path.split("/")[1]}`,
    `${img}?x=y`, `${img}\n`, `${img}/extra`, img.replace(".webp", ".gif"),
    `storage://diary-images/${user_id}/../${path.split("/")[1]}`, img.replace("/dddd", "/not-a-uuid-dddd"),
  ]) {
    const { handler, calls } = await setup({ row: { status: "published", user_id, img: badImage } });
    assert.equal((await handler(request())).status, 404, String(badImage));
    assert.deepEqual(calls, [["find", diaryId, null]]);
  }
});

test("rejects arbitrary paths, malformed JSON and invalid IDs before querying", async () => {
  const { handler, calls } = await setup();
  for (const body of ["{", "null", [], {}, { diaryId: `${diaryId}\n` }, { diaryId: img }, { path }, { diaryId, path }]) {
    assert.equal((await handler(request(body))).status, 400);
  }
  assert.deepEqual(calls, []);
});

test("allows Supabase invoke CORS preflight and rejects non-POST methods", async () => {
  const { handler, calls } = await setup();
  const response = await handler(request(undefined, undefined, "OPTIONS"));
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "*");
  assert.equal(response.headers.get("Access-Control-Allow-Methods"), "POST, OPTIONS");
  assert.deepEqual(response.headers.get("Access-Control-Allow-Headers").split(/,\s*/), [
    "apikey", "authorization", "content-type", "x-client-info",
  ]);
  assert.equal((await handler(request(undefined, undefined, "GET"))).status, 405);
  assert.deepEqual(calls, []);
});

test("does not leak backend errors", async () => {
  const { createDiaryImageHandler } = await import("../supabase/functions/diary-image/handler.ts");
  for (const operation of ["findImage", "getVerifiedUserId", "sign"]) {
    const handler = createDiaryImageHandler({
      async findImage() { return { status: "draft", user_id, img }; },
      async getVerifiedUserId() { return user_id; },
      async sign() { return signedUrl; },
      async [operation]() { throw new Error("sensitive backend detail"); },
    });
    const response = await handler(request({ diaryId }, "session-jwt"));
    assert.equal(response.status, 500);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.doesNotMatch(await response.text(), /sensitive|backend/);
  }
});