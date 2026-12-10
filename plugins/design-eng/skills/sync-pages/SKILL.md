---
name: sync-pages
description: Copy every page of the project's website into Figma, one Figma page per route, so designers can review and comment on what is actually live. Finds the site's routes, captures each one from the running site with the Figma MCP server's generate_figma_design, and moves earlier captures to an Archive page so comments on them keep their place. Use when asked to sync pages to Figma, copy or capture the site into Figma, or refresh the Figma copy of the website.
---

# Sync pages

Copies the website into Figma so the design file shows what is really shipped:

```
running site ──► capture each route ──► Figma page per route ──► comments ──► sync-comments
```

Designers comment on the copies, and `sync-comments` turns those comments into GitHub issues.

## Needs

- The Figma MCP server, connected. Captures use its `generate_figma_design` tool. Moving and renaming captures uses `use_figma`: load the `figma-use` skill before the first `use_figma` call.
- A browser that can open the site. A capture runs in the browser, so pages behind a login need a signed-in session.

## Setup (once per project)

Settings live in `.claude/design-eng.json` at the project root, under `pages`, next to the `files` list that `sync-comments` uses:

```json
{
  "files": [{ "name": "Design guide", "key": "<fileKey>" }],
  "pages": {
    "file": "<fileKey of the Figma file that holds the copies>",
    "baseUrl": "http://localhost:3000",
    "routes": ["/", "/pricing", "/blog"],
    "exclude": ["/admin"]
  }
}
```

- `file`: the Figma design file the pages go into. If it's missing, ask the user for a Figma file URL (the key is the part after `/design/`), or offer to create a new file with `create_new_file` (load the `figma-create-new-file` skill first if it's available). Add that file to `files` too, so `sync-comments` picks up its comments.
- `baseUrl`: where the site runs. Prefer the local dev server. Follow the project's CLAUDE.md about which environments you may open; if it forbids production, never point this at production.
- `routes`: optional. If it's missing, find the routes (below) and save the list the user approves.
- `exclude`: optional route prefixes to skip, such as admin or API pages.

## Steps

### 1. Find the routes

Use `routes` from the config if it's there. Otherwise build the list from the code and the site:

- Framework route folders: Next.js `app/**/page.*` and `pages/**`, SvelteKit `src/routes/**/+page.*`, Remix `app/routes/*`, Astro `src/pages/**`, and so on.
- `<baseUrl>/sitemap.xml`, if the site serves one.
- Links in the home page's navigation and footer.

Leave out API routes, redirects, and anything in `exclude`. A dynamic route (`/blog/[slug]`) needs a real example value: pick one from the data or the sitemap, or ask the user.

Show the user the list, marking pages that need a login, and **wait for approval**. Save the approved list to `routes`.

### 2. Make sure the site is running

Open `baseUrl`. If the dev server isn't running, start it with the project's usual command (check `package.json` scripts or the README) and wait until the first page loads. Dev servers compile each page the first time it's opened, so allow a few seconds per page. For pages behind a login, ask the user to sign in, or use the project's test account if its docs name one. Never type a real person's password.

### 3. Capture each route

Generate one fresh UUID as the `promptId` for this whole sync and pass it to every `generate_figma_design` call in it.

For each route:

1. Find the Figma page named after the route (for example `/pricing`) with `get_metadata` on `file` and no `nodeId`. If there isn't one, create it with `use_figma`.
2. Call `generate_figma_design` with `fileKey` = `file` and `nodeId` = that page's id. It returns a capture script and a `captureId`. Follow its instructions to run the capture on `<baseUrl><route>`.
3. Poll with the `captureId` every 5 seconds, up to 10 times, until the status is `completed`. Each `captureId` captures one page only.
4. Rename the new top-level frame `<route> · <YYYY-MM-DD>` with `use_figma`.

If a capture fails or times out, note it and move on to the next route. Don't retry a route more than once.

To also capture a mobile layout, resize the browser to a phone width (390 px wide) and capture the route again, naming the frame `<route> · mobile · <YYYY-MM-DD>`. Only do this if the user asks for it.

### 4. Archive the earlier captures

On each route's page, move every frame except the new ones to a page named `Archive`, keeping their names so the dates show which sync they came from. Don't delete them: comments are pinned to frames, so deleting a frame would lose its comments and break the `sync-comments` links. Delete archived frames only when the user asks to.

### 5. Report

Finish with a short summary:
- the Figma file link
- which routes were captured
- which failed, and why
- which were skipped because they need a login

Suggest the designer comments on the new frames, then runs `sync-comments`.
