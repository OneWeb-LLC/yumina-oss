import assert from "node:assert/strict";
import test from "node:test";
import { sourceNoticeHtml } from "./source-notice.js";

test("the network source notice names this fork, upstream, and both licenses", () => {
  const previous = process.env.APP_RELEASE;
  process.env.APP_RELEASE = "abc123";
  delete process.env.VERCEL_GIT_COMMIT_SHA;
  try {
    const html = sourceNoticeHtml();
    assert.match(html, /https:\/\/github.com\/OneWeb-LLC\/yumina-oss/);
    assert.match(html, /https:\/\/github.com\/lovetimo0421\/yumina-oss/);
    assert.match(html, /AGPL-3\.0-only/);
    assert.match(html, /Apache-2\.0/);
    assert.match(html, /abc123/);
    assert.doesNotMatch(html, /OStory|ostory/i);
  } finally {
    if (previous === undefined) delete process.env.APP_RELEASE;
    else process.env.APP_RELEASE = previous;
  }
});
