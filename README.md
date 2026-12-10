# design-eng

Claude Code skills for design engineering: UI/UX work that moves between your code, Figma and GitHub.

| Skill | What it does |
|---|---|
| `/design-eng:sync-comments` | Turns Figma comments into GitHub issues, and replies in each Figma thread when the fix ships. |
| `/design-eng:sync-pages` | Copies every page of your website into Figma, one Figma page per route. |

Together they make a loop. `sync-pages` puts the real site in Figma, designers comment on it, `sync-comments` files the issues, and the next `sync-pages` shows the fixes.

## Install

```
/plugin marketplace add dincohen92/design-eng
/plugin install design-eng@design-eng
```

If you installed the earlier `figma-github-sync` plugin, uninstall it first (`/plugin uninstall figma-github-sync@figma-github-sync`).

## Setup

Each project keeps its settings in `.claude/design-eng.json`. Claude creates the file the first time if you give it a Figma file URL:

```json
{
  "files": [{ "name": "Design guide", "key": "<fileKey from the Figma URL>" }],
  "pages": { "file": "<fileKey>", "baseUrl": "http://localhost:3000" },
  "envFile": ".env"
}
```

Projects set up with `figma-github-sync` can keep `.claude/figma-sync.json`; it's still read if `.claude/design-eng.json` is missing.

## sync-comments

1. You comment on a frame in Figma.
2. Ask Claude to "sync Figma comments". It drafts issues from new comments and waits for your OK.
3. It files them (label `figma`) and replies in each thread: `🔗 Tracked in #12`.
4. When a PR that says `Closes #12` merges, the next sync replies `✅ Shipped in PR #15`.

Needs `node` 20+ and the GitHub CLI (`gh`), signed in, plus a Figma token. Create a personal access token in Figma (Settings > Security) with `file_comments:read`, `file_comments:write` and `file_content:read`, and add it to your project's env file (make sure it's gitignored):

```
FIGMA_TOKEN=figd_...
```

The script checks the shell environment first, then `.env.local`, then `.env`. To use a different file, set `"envFile"` in `.claude/design-eng.json`. The plugin itself never stores a token.

Start a comment with `#bug`, `#feature`, `#copy` or `#skip` to steer it. Resolving a comment in Figma drops it from the sync.

## sync-pages

Ask Claude to "sync pages to Figma". It finds your site's routes, asks you to confirm the list, then captures each page from the running site into the Figma file in `pages.file`. Each route gets its own Figma page, and earlier captures move to an `Archive` page, so comments on them aren't lost.

Needs the [Figma MCP server](https://help.figma.com/hc/en-us/articles/32132100833559) connected, and the site running (a local dev server is best). Pages behind a login are captured from your signed-in browser.
