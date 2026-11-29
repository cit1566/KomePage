import assert from "node:assert/strict";
import test from "node:test";
import { createEmailOtpSignInOptions } from "../src/libs/auth/loginOptions.ts";

test("email login never automatically creates a new account", () => {
  assert.deepEqual(createEmailOtpSignInOptions("https://example.test/diary"), {
    emailRedirectTo: "https://example.test/diary",
    shouldCreateUser: false,
  });
});
