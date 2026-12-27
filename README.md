# isidore.work

Personal portfolio for Isidore LaRocco.

Built with **Astro 5** + `@astrojs/cloudflare` and deployed as the Cloudflare Worker `isidore-work`. Public pages are prerendered static assets at the edge; `/admin/*` proxies to an Express admin backend on `izzyserver` (`127.0.0.1:8099`) backed by SQLite (`/home/izzy/isidore-content/content.db`).

## Source of Truth & Docs

- **Live checkout:** `izzyserver` (`/home/izzy/projects/isidore-work`) — this GitHub repository is the published backup.
- See [AGENTS.md](./AGENTS.md) for architecture, conventions, and backup-protection rules.
- See [admin/README.md](./admin/README.md) for admin backend setup, state paths, and security details.
- See [BACKUP.md](./BACKUP.md) for backup rules (never force-push, rewrite history, or delete branches).

## Common Commands

Run from `/home/izzy/projects/isidore-work` on `izzyserver`:

```bash
npm run dev                             # local dev server
npm run build                           # build static site to ./dist/
node admin/generate.mjs                 # export content.db -> src/data/* + public/projects/**
node admin/publish.mjs --no-deploy --no-push  # dry-run generate + build
node admin/publish.mjs                  # generate -> build -> wrangler deploy -> commit -> push
```

## Editing Content

Edit site content and media through `/admin`, then publish with `node admin/publish.mjs`. Generated files (`src/data/*` except `professional.ts`, and `public/projects/**`) are overwritten on publish.
