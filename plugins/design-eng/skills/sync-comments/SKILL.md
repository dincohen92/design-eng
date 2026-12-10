---
name: sync-comments
description: Turn Figma comments into tracked GitHub issues and close the loop when fixes ship. Pulls unresolved comments from the project's Figma files, groups them into bug and feature issues for the user to approve, files them with label `figma`, and replies in each Figma thread with the issue link, then later with the PR that shipped it. Use when asked to sync Figma comments, check Figma comments or feedback, or file issues from Figma.
---

# Sync comments

The user comments on a Figma frame (point and click). This skill makes each comment a tracked change:

```
Figma comment ──► GitHub issue (label: figma) ──► PR "Closes #N" ──► merged
      ▲                  │                                              │
      └── 🔗 Tracked in #N ┘                       ✅ Shipped in PR #M ◄──┘
```

The Figma thread shows where each comment stands, and the issue links back to the exact frame.

`SCRIPT` below means `scripts/figma-comments.mjs` inside this skill's base directory. Run it from the project root with `node "<base dir>/scripts/figma-comments.mjs" ...`.

## Setup (once per machine, once per project)

**Token.** The script needs `FIGMA_TOKEN`: a Figma personal access token with `file_comments:read`, `file_comments:write` and `file_content:read` (Figma > Settings > Security). It looks in the shell environment, then the project's env file (`envFile` in `.claude/design-eng.json` if set, otherwise `.env.local`, then `.env`). If it isn't found, ask the user to add `FIGMA_TOKEN=...` to their env file themselves, and check that file is gitignored.

Token rules: never print, echo or log the token, and never put it in a command line, issue, comment, commit, or any file other than the user's env file. Don't open the env file to read it; the script loads it.

**Project files.** Tracked Figma files live in `.claude/design-eng.json` at the project root:

```json
{ "files": [{ "name": "Design guide", "key": "<fileKey>" }], "envFile": ".env" }
```

`envFile` is optional. Projects set up before the rename may still have `.claude/figma-sync.json`; the script reads it if `.claude/design-eng.json` is missing. The `sync-pages` skill keeps its settings in the same file, under `pages`. If the config is missing, ask the user for the Figma file URL(s) and create it. The key is the part after `/design/` in the URL (after `/branch/` for a branch). Add a file when the user points at a new one.

**Label.** `gh label create figma --color F24E1E --description "From a Figma comment" 2>/dev/null || true`

## Comment tags (optional)

Comments can start with a tag. Untagged comments get classified by you.

- `#bug`: label `bug`
- `#feature`: label `enhancement`
- `#copy`: title starts "Copy:"
- `#skip`: reply `⏭️ Not tracking` and leave it

Use labels the repo already has (`gh label list`); don't invent new ones beyond `figma` without asking.

## Steps

### 1. Pull comments

```bash
node "<base dir>/scripts/figma-comments.mjs" list > "<scratch dir>/figma.json"
```

With no arguments it reads `.claude/design-eng.json`; file keys or URLs can also be passed directly. Every unresolved top-level thread has a `status`:
- `new`: not triaged yet
- `tracked`: has an issue; check whether it's closed (step 5)
- `shipped` / `skipped`: done; ignore

Comments resolved in Figma are left out, so resolving one in Figma means "drop it".

### 2. Understand each new comment

Read the message, the replies, and `nodeName`. If a comment is unclear without seeing the frame and the Figma MCP server is connected, use its `get_screenshot` on the comment's `fileKey` and `nodeId`. Find the code that renders the frame (component, route) so the issue points at real files.

### 3. Draft issues and get approval

Group comments that ask for the same change into one issue. Comments on different frames can share an issue when the fix is the same. Show the user one table and **wait for approval before filing anything**:

| # | Title | Label | Comments | Files |
|---|---|---|---|---|

The user may merge, split, re-label, or mark rows `skip`.

### 4. File and reply

For each approved issue:

```bash
gh issue create --label figma --label <label> --title "<title>" --body-file <body.md>
```

Body:

```markdown
**From Figma:** [<nodeName>](<link>) in _<fileName>_

> <comment message> (<author>, <date>)
> <relevant replies>

**Change:** <what to do, plain words>
**Where in code:** `src/...` (best guess)

<!-- figma-comment: <fileKey>:<commentId> -->
```

Put one `figma-comment` marker line per source comment.

Then reply in **each** source thread:

```bash
node "<base dir>/scripts/figma-comments.mjs" reply <fileKey> <commentId> "🔗 Tracked in <issue url>"
```

For rows the user skipped: `"⏭️ Not tracking"`, plus the reason if they gave one.

### 5. Close the loop on shipped work

For each `tracked` thread, check its issue:

```bash
gh issue view <n> --json state,closedByPullRequestsReferences
```

If the issue is closed by a merged PR, reply `"✅ Shipped in <pr url>"` in the thread, then tell the user it can be resolved in Figma (the API can't resolve comments, so that click stays manual). If the issue was closed without a PR, reply `"⏭️ Not tracking"` with the reason (`wontfix`, `duplicate`).

### 6. Report

Finish with a short summary: issues filed (with links), threads marked shipped, comments skipped, and anything still waiting on a decision.

## When fixing these issues

PRs for `figma` issues use `Closes #N` so step 5 can find them. Batch related Figma issues into one PR. Follow the project's own rules (CLAUDE.md) on merging and previews.
