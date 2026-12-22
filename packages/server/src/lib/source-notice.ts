/**
 * AGPL-3.0 §13 notice for this network service. The page offers the
 * corresponding source of the program that is actually running.
 */
const FORK_SOURCE = "https://github.com/OneWeb-LLC/yumina-oss";
const UPSTREAM_SOURCE = "https://github.com/lovetimo0421/yumina-oss";

export function sourceNoticeHtml(): string {
  const release = process.env.VERCEL_GIT_COMMIT_SHA || process.env.APP_RELEASE || "";
  const releaseLine = release
    ? `<p>Running revision <code>${escapeHtml(release)}</code>.</p>`
    : "<p>The running revision is the default branch of the source repository.</p>";
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Yumina source</title>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 42rem; margin: 2rem auto; padding: 0 1rem; line-height: 1.5; color: #1a1a1a; }
    code { font-size: 0.9em; }
  </style>
</head>
<body>
  <h1>Source code for this Yumina service</h1>
  <p>This is a network service. Its corresponding source is available here:</p>
  <p><a href="${FORK_SOURCE}">${FORK_SOURCE}</a></p>
  ${releaseLine}
  <p>The upstream project is <a href="${UPSTREAM_SOURCE}">${UPSTREAM_SOURCE}</a>.</p>
  <ul>
    <li><code>packages/engine</code> is Apache-2.0.</li>
    <li><code>packages/app</code>, <code>packages/server</code>, and the editor are AGPL-3.0-only.</li>
    <li>Documentation under <code>docs/</code> is CC BY 4.0.</li>
  </ul>
  <p>License texts ship in the repository as <code>LICENSE</code> and <code>packages/engine/LICENSE</code>. This deployment adds no fictional worlds of its own.</p>
</body>
</html>`;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;",
  }[char] ?? char));
}
