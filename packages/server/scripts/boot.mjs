// Container entrypoint. Restores the private state snapshot before the server
// module opens PGlite. Without YUMINA_VERCEL_STATE this only loads the server.
const enabled = process.env.YUMINA_VERCEL_STATE === "1";
if (enabled) {
  try {
    const { restoreVercelState } = await import("../dist/vercel-state.js");
    await restoreVercelState();
  } catch (error) {
    const message = error instanceof Error ? error.message : "state restore failed";
    console.error(`[vercel-state] restore failed; not starting: ${message.replace(/vercel_blob_rw_[\w-]+/g, "[redacted]").slice(0, 300)}`);
    process.exit(1);
  }
}
await import("../dist/index.js");
