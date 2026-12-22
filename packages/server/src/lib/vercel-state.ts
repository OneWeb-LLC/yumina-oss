/**
 * Durable copy of the local edition's on-disk data for a Vercel container.
 *
 * Vercel does not mount a persistent volume. When YUMINA_VERCEL_STATE=1 and
 * a private Blob token is present, the data directory is restored before
 * PGlite opens and written back after a successful mutation. The token stays
 * in the deployment environment and is never logged.
 */
import { get, put } from "@vercel/blob";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { extract, pack } from "tar-stream";
import { gunzipSync, gzipSync } from "node:zlib";

const BLOB_PATH = "yumina-pilot/state.tar.gz";
const MARKER = ".yumina-vercel-state-ready";
const MAX_GZIP_BYTES = 180 * 1024 * 1024;

type Checkpoint = () => Promise<void>;
let checkpoint: Checkpoint | null = null;
let tail: Promise<void> = Promise.resolve();

export function registerVercelStateCheckpoint(fn: Checkpoint): void {
  checkpoint = fn;
}

export function vercelStateEnabled(): boolean {
  return process.env.YUMINA_VERCEL_STATE === "1" && blobAuth() !== null;
}

function blobAuth(): { token?: string; oidcToken?: string; storeId?: string } | null {
  if (process.env.BLOB_READ_WRITE_TOKEN) return {};
  if (process.env.VERCEL_OIDC_TOKEN && process.env.BLOB_STORE_ID) {
    return { oidcToken: process.env.VERCEL_OIDC_TOKEN, storeId: process.env.BLOB_STORE_ID };
  }
  return null;
}

/** Boolean only. Never include the token. */
export function vercelStateStatus(): { flag: boolean; token: boolean; oidc: boolean; store: boolean } {
  return {
    flag: process.env.YUMINA_VERCEL_STATE === "1",
    token: Boolean(process.env.BLOB_READ_WRITE_TOKEN),
    oidc: Boolean(process.env.VERCEL_OIDC_TOKEN),
    store: Boolean(process.env.BLOB_STORE_ID),
  };
}

export function dataRoot(): string {
  return path.resolve(process.env.YUMINA_DATA_DIR || "/data");
}

export function safeArchiveName(name: string): string | null {
  if (!name || name.length > 1024 || /[\\\x00-\x1f]/.test(name) || name.startsWith("/")) return null;
  const parts = name.split("/").filter((part) => part !== "" && part !== ".");
  if (!parts.length || parts.some((part) => part === "..")) return null;
  return parts.join("/");
}

export async function archiveDirectory(root: string): Promise<Buffer> {
  const archive = pack();
  const chunks: Buffer[] = [];
  const reading = (async () => {
    for await (const chunk of archive) {
      if (!(chunk instanceof Uint8Array)) throw new Error("Expected binary archive data");
      chunks.push(Buffer.from(chunk));
    }
  })();
  writeEntries(root, root, archive);
  archive.finalize();
  await reading;
  const gzipped = gzipSync(Buffer.concat(chunks));
  if (gzipped.length > MAX_GZIP_BYTES) throw new Error(`state archive is ${gzipped.length} bytes`);
  return gzipped;
}

function writeEntries(root: string, dir: string, archive: ReturnType<typeof pack>): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      writeEntries(root, abs, archive);
      continue;
    }
    if (!entry.isFile()) continue;
    const name = path.relative(root, abs).split(path.sep).join("/");
    archive.entry({ name }, readFileSync(abs));
  }
}

export async function extractArchive(root: string, gzipped: Buffer): Promise<void> {
  const raw = gunzipSync(gzipped);
  const extractor = extract();
  await new Promise<void>((resolve, reject) => {
    extractor.on("entry", (header, stream, next) => {
      const name = header.type === "directory" ? null : safeArchiveName(header.name);
      if (!name) {
        stream.resume();
        stream.on("end", next);
        return;
      }
      const dest = path.join(root, name);
      const chunks: Buffer[] = [];
      stream.on("data", (chunk: unknown) => {
        if (!(chunk instanceof Uint8Array)) throw new Error("Expected binary archive data");
        chunks.push(Buffer.from(chunk));
      });
      stream.on("end", () => {
        mkdirSync(path.dirname(dest), { recursive: true });
        writeFileSync(dest, Buffer.concat(chunks));
        next();
      });
      stream.on("error", reject);
    });
    extractor.on("finish", () => resolve());
    extractor.on("error", reject);
    extractor.end(raw);
  });
}

function markerPath(): string {
  return path.join(dataRoot(), MARKER);
}

function markReady(): void {
  mkdirSync(dataRoot(), { recursive: true });
  writeFileSync(markerPath(), "ok\n");
}

/** Download the private snapshot before the database opens. Missing snapshot means a new install. */
export async function restoreVercelState(): Promise<void> {
  if (!vercelStateEnabled()) return;
  const root = dataRoot();
  mkdirSync(root, { recursive: true });
  const auth = blobAuth();
  if (!auth) return;
  let downloaded: Awaited<ReturnType<typeof get>>;
  try {
    downloaded = await get(BLOB_PATH, { access: "private", useCache: false, ...auth });
  } catch (error) {
    if (isMissing(error)) downloaded = null;
    else throw new Error(safeError(error));
  }
  if (!downloaded || downloaded.statusCode !== 200 || !downloaded.stream) {
    mkdirSync(root, { recursive: true });
  } else {
    const bytes = Buffer.from(await new Response(downloaded.stream).arrayBuffer());
    if (bytes.length > MAX_GZIP_BYTES) throw new Error("saved state is too large");
    // Replace the on-disk database. Extracting over a crashed directory leaves
    // its pid file and half-written pages in place.
    rmSync(path.join(root, "pglite"), { recursive: true, force: true });
    await extractArchive(root, bytes);
    const databaseDir = path.join(root, "pglite");
    rmSync(path.join(databaseDir, "postmaster.pid"), { force: true });
    if (existsSync(path.join(databaseDir, "PG_VERSION"))) writeFileSync(path.join(databaseDir, ".ready"), "ok\n");
    console.log(`[vercel-state] restored ${bytes.length} bytes`);
  }
  markReady();
}

export function flushVercelState(): Promise<void> {
  if (!vercelStateEnabled()) return Promise.resolve();
  const run = tail.then(() => flushOnce(), () => flushOnce());
  tail = run.then(() => undefined, () => undefined);
  return run;
}

async function flushOnce(): Promise<void> {
  const root = dataRoot();
  try {
    readFileSync(markerPath());
  } catch {
    throw new Error("refusing to upload state before a successful restore");
  }
  if (checkpoint) await checkpoint();
  const auth = blobAuth();
  if (!auth) throw new Error("snapshot flag is on and no Blob credential is available");
  const gzipped = await archiveDirectory(root);
  await put(BLOB_PATH, gzipped, {
    access: "private",
    contentType: "application/gzip",
    addRandomSuffix: false,
    allowOverwrite: true,
    cacheControlMaxAge: 60,
    ...auth,
  });
  console.log(`[vercel-state] saved ${gzipped.length} bytes`);
}

function isMissing(error: unknown): boolean {
  const message = error instanceof Error ? error.message : "";
  return /not found|404|BlobNotFound/i.test(message);
}

function safeError(error: unknown): string {
  const message = error instanceof Error ? error.message : "state sync failed";
  return message.replace(/vercel_blob_rw_[\w-]+/g, "[redacted]").slice(0, 300);
}
