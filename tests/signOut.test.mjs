import assert from "node:assert/strict";
import test from "node:test";
import { signOutWithCleanup } from "../src/libs/auth/signOut.ts";

test("clears session caches only after Supabase sign-out succeeds", async () => {
  const calls = [];
  await signOutWithCleanup(
    async () => {
      calls.push("sign-out");
      return { error: null };
    },
    () => calls.push("clear-cache"),
  );
  assert.deepEqual(calls, ["sign-out", "clear-cache"]);
});

test("keeps cached session data when Supabase sign-out reports an error", async () => {
  const calls = [];
  const failure = new Error("network error");
  await assert.rejects(
    signOutWithCleanup(
      async () => {
        calls.push("sign-out");
        return { error: failure };
      },
      () => calls.push("clear-cache"),
    ),
    failure,
  );
  assert.deepEqual(calls, ["sign-out"]);
});
