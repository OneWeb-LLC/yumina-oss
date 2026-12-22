import assert from "node:assert/strict";
import test from "node:test";
import { isOwnPageRequest } from "./local-auth.js";

test("single-user requests trust only this install, plus a protected Vercel host when asked", () => {
  const previous = process.env.YUMINA_TRUST_VERCEL_HOST;
  delete process.env.YUMINA_TRUST_VERCEL_HOST;
  try {
    assert.equal(isOwnPageRequest("localhost:3000", undefined), true);
    assert.equal(isOwnPageRequest("yumina-pilot-oweb.vercel.app", "https://yumina-pilot-oweb.vercel.app"), false);
    process.env.YUMINA_TRUST_VERCEL_HOST = "1";
    assert.equal(isOwnPageRequest("yumina-pilot-oweb.vercel.app", "https://yumina-pilot-oweb.vercel.app"), true);
    assert.equal(isOwnPageRequest("yumina-pilot-oweb.vercel.app", "https://evil.example"), false);
    assert.equal(isOwnPageRequest("vercel.app", undefined), false);
    assert.equal(isOwnPageRequest("notvercel.app", undefined), false);
  } finally {
    if (previous === undefined) delete process.env.YUMINA_TRUST_VERCEL_HOST;
    else process.env.YUMINA_TRUST_VERCEL_HOST = previous;
  }
});
