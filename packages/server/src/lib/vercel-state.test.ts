import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { archiveDirectory, extractArchive, flushVercelState, safeArchiveName } from "./vercel-state.js";

test("archive round trip keeps nested files and drops unsafe paths", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "yumina-state-"));
  const copy = mkdtempSync(path.join(tmpdir(), "yumina-state-copy-"));
  try {
    mkdirSync(path.join(root, "pglite"), { recursive: true });
    writeFileSync(path.join(root, "pglite", "PG_VERSION"), "16\n");
    writeFileSync(path.join(root, "note.txt"), "pilot");
    const packed = await archiveDirectory(root);
    await extractArchive(copy, packed);
    assert.equal(readFileSync(path.join(copy, "pglite", "PG_VERSION"), "utf8"), "16\n");
    assert.equal(readFileSync(path.join(copy, "note.txt"), "utf8"), "pilot");
    assert.equal(safeArchiveName("../etc/passwd"), null);
    assert.equal(safeArchiveName("/etc/passwd"), null);
    assert.equal(safeArchiveName("pglite/PG_VERSION"), "pglite/PG_VERSION");
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(copy, { recursive: true, force: true });
  }
});

test("state upload stays off unless the pilot flag and token are both set", async () => {
  const previousFlag = process.env.YUMINA_VERCEL_STATE;
  const previousToken = process.env.BLOB_READ_WRITE_TOKEN;
  delete process.env.YUMINA_VERCEL_STATE;
  delete process.env.BLOB_READ_WRITE_TOKEN;
  try {
    await flushVercelState();
  } finally {
    if (previousFlag === undefined) delete process.env.YUMINA_VERCEL_STATE;
    else process.env.YUMINA_VERCEL_STATE = previousFlag;
    if (previousToken === undefined) delete process.env.BLOB_READ_WRITE_TOKEN;
    else process.env.BLOB_READ_WRITE_TOKEN = previousToken;
  }
});
