# figma-github-sync

A Claude Code plugin that turns Figma comments into GitHub issues and closes the loop when the fix ships.

1. You comment on a frame in Figma.
2. Ask Claude to "sync Figma". It drafts issues from new comments and waits for your OK.
3. It files them (label `figma`) and replies in each thread: `🔗 Tracked in #12`.
4. When a PR that says `Closes #12` merges, the next sync replies `✅ Shipped in PR #15`.

## Install

```
/plugin marketplace add PlanWithCoCo/figma-github-sync
/plugin install figma-github-sync@figma-github-sync
```

Needs `node` 20+ and the GitHub CLI (`gh`), signed in.

## Setup

**Figma token.** Create a personal access token in Figma (Settings > Security) with `file_comments:read`, `file_comments:write` and `file_content:read`, and add it to your project's env file (make sure it's gitignored):

```
FIGMA_TOKEN=figd_...
```

The script checks the shell environment first, then `.env.local`, then `.env`. To use a different file, set `"envFile"` in `.claude/figma-sync.json`. The plugin itself never stores a token.

**Project files.** Each repo lists its Figma files in `.claude/figma-sync.json` (Claude creates it the first time if you give it the URL):

```json
{ "files": [{ "name": "Design guide", "key": "<fileKey from the Figma URL>" }], "envFile": ".env" }
```

## Tags

Start a comment with `#bug`, `#feature`, `#copy` or `#skip` to steer it. Resolving a comment in Figma drops it from the sync.
