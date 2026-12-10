// Figma comments <-> GitHub issues, for the design-eng:sync-comments skill.
//
// A Figma comment thread carries its own tracking state through replies that
// start with a marker:
//   "🔗 Tracked in <issue url>"   -> filed as a GitHub issue
//   "✅ Shipped in <pr url>"       -> the fix merged
//   "⏭️ Not tracking"             -> triaged and skipped on purpose
//
// Needs FIGMA_TOKEN: a Figma personal access token with file_comments:read and
// file_comments:write, plus file_content:read so issues can name the file and
// frame (Figma > Settings > Security > Personal access tokens). Looked up in the
// shell environment, then in the project's env file: "envFile" in
// .claude/design-eng.json if set, otherwise .env.local, then .env.
//
//   node figma-comments.mjs list [<fileKey|url> ...]
//       Prints JSON: every unresolved top-level comment, its replies, the
//       commented node's name and a deep link, and its tracking status.
//       With no keys, reads the files listed in .claude/design-eng.json
//       in the current directory.
//   node figma-comments.mjs reply <fileKey|url> <commentId> <message>
//       Replies in the comment's thread.

import { existsSync, readFileSync } from "node:fs";

const API = "https://api.figma.com/v1";

// Project config: .claude/design-eng.json ->
//   { "files": [{ "name": "...", "key": "..." }], "envFile": ".env" (optional) }
// .claude/figma-sync.json is the name used before the plugin was renamed.
function readConfig() {
  for (const path of [".claude/design-eng.json", ".claude/figma-sync.json"]) {
    if (existsSync(path)) return JSON.parse(readFileSync(path, "utf8"));
  }
  return null;
}
const config = readConfig();

function loadToken() {
  if (process.env.FIGMA_TOKEN) return process.env.FIGMA_TOKEN;
  const files = config?.envFile ? [config.envFile] : [".env.local", ".env"];
  for (const f of files) {
    if (!existsSync(f)) continue;
    process.loadEnvFile(f);
    if (process.env.FIGMA_TOKEN) return process.env.FIGMA_TOKEN;
  }
  return null;
}

const token = loadToken();
if (!token) {
  console.error("FIGMA_TOKEN not found in the environment or the project's env file. Add FIGMA_TOKEN=... to .env (or set envFile in .claude/design-eng.json).");
  process.exit(1);
}

// Figma stores emoji as shortcodes (🔗 comes back as ":link:"), so match the
// words after an optional leading emoji or :shortcode:.
const LEAD = String.raw`^(?:\S*\s+)?`;
const MARKERS = {
  tracked: new RegExp(`${LEAD}Tracked in (\\S+)`, "u"),
  shipped: new RegExp(`${LEAD}Shipped in (\\S+)`, "u"),
  skipped: new RegExp(`${LEAD}Not tracking`, "u"),
};

// Accepts a bare key or any figma.com URL (design, file, proto, board, branch).
function fileKey(arg) {
  const m = arg.match(/figma\.com\/(?:design|file|proto|board|make)\/([A-Za-z0-9]+)(?:\/branch\/([A-Za-z0-9]+))?/);
  if (!m) return arg;
  return m[2] || m[1];
}

function configuredKeys() {
  if (!config) throw new Error("No file keys given and no .claude/design-eng.json in this directory.");
  const keys = (config.files || []).map((f) => f.key).filter(Boolean);
  if (!keys.length) throw new Error(".claude/design-eng.json lists no files.");
  return keys;
}

async function figma(path, init = {}) {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { "X-Figma-Token": token, "Content-Type": "application/json", ...init.headers },
  });
  if (!res.ok) throw new Error(`Figma ${init.method || "GET"} ${path}: ${res.status} ${await res.text()}`);
  return res.json();
}

async function list(key) {
  const { comments } = await figma(`/files/${key}/comments`);
  // File and node names need the file_content:read scope; work without them.
  const file = await figma(`/files/${key}?depth=1`).catch(() => ({ name: null }));

  const replies = new Map();
  for (const c of comments) {
    if (!c.parent_id) continue;
    if (!replies.has(c.parent_id)) replies.set(c.parent_id, []);
    replies.get(c.parent_id).push(c);
  }

  const threads = comments.filter((c) => !c.parent_id && !c.resolved_at);

  // Name the node each comment is pinned to, so issues can say "Signup modal"
  // instead of "a frame".
  const nodeIds = [...new Set(threads.map((c) => c.client_meta?.node_id).filter(Boolean))];
  const names = {};
  for (let i = 0; i < nodeIds.length; i += 50) {
    const ids = nodeIds.slice(i, i + 50).join(",");
    const res = await figma(`/files/${key}/nodes?ids=${encodeURIComponent(ids)}&depth=0`).catch(() => null);
    if (!res) break;
    const { nodes } = res;
    for (const [id, n] of Object.entries(nodes || {})) names[id] = n?.document?.name ?? null;
  }

  return threads.map((c) => {
    const thread = (replies.get(c.id) || []).sort((a, b) => a.created_at.localeCompare(b.created_at));
    let status = "new";
    let issue = null;
    let pr = null;
    for (const r of thread) {
      const t = r.message.trim();
      let m;
      if ((m = t.match(MARKERS.tracked))) { status = "tracked"; issue = m[1]; }
      else if ((m = t.match(MARKERS.shipped))) { status = "shipped"; pr = m[1]; }
      else if (MARKERS.skipped.test(t)) status = "skipped";
    }
    const nodeId = c.client_meta?.node_id ?? null;
    return {
      fileKey: key,
      fileName: file.name,
      id: c.id,
      author: c.user?.handle,
      createdAt: c.created_at,
      message: c.message,
      nodeId,
      nodeName: nodeId ? names[nodeId] ?? null : null,
      link: `https://www.figma.com/design/${key}/${nodeId ? `?node-id=${nodeId.replace(/:/g, "-")}` : ""}`,
      status,
      issue,
      pr,
      replies: thread
        .filter((r) => !Object.values(MARKERS).some((re) => re.test(r.message.trim())))
        .map((r) => ({ author: r.user?.handle, createdAt: r.created_at, message: r.message })),
    };
  });
}

async function reply(key, commentId, message) {
  const c = await figma(`/files/${key}/comments`, {
    method: "POST",
    body: JSON.stringify({ message, comment_id: commentId }),
  });
  return { id: c.id, parent: commentId };
}

const [cmd, ...args] = process.argv.slice(2);
try {
  if (cmd === "list") {
    const keys = args.length ? args.map(fileKey) : configuredKeys();
    const out = [];
    for (const k of keys) out.push(...(await list(k)));
    console.log(JSON.stringify(out, null, 2));
  } else if (cmd === "reply" && args.length >= 3) {
    console.log(JSON.stringify(await reply(fileKey(args[0]), args[1], args.slice(2).join(" "))));
  } else {
    console.error("Usage: figma-comments.mjs list [<fileKey|url> ...] | reply <fileKey|url> <commentId> <message>");
    process.exit(1);
  }
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
