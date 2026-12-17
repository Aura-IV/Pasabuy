<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# Pasabuy

Pasabuy is a pasabuy ecommerce platform: a customer asks a buyer to buy an item abroad, and the buyer ships it.

## Stack

| Part      | Choice                                                  |
| --------- | ------------------------------------------------------- |
| Framework | Next.js 16.5.1, App Router, `src/` folder, alias `@/*`  |
| Language  | TypeScript (strict)                                     |
| Styles    | Tailwind CSS v4 (no `tailwind.config`, config is CSS)   |
| UI        | shadcn/ui, style `base-nova`, base color `neutral`      |
| Lint      | ESLint flat config, `eslint-config-next`, plus Prettier |
| Format    | Prettier with `prettier-plugin-tailwindcss`             |
| Database  | Neon Postgres 18 + Drizzle ORM and Drizzle Kit          |
| CI        | GitHub Actions, `.github/workflows/ci.yml`              |

## Commands

| Command                | What it does                                      |
| ---------------------- | ------------------------------------------------- |
| `npm run dev`          | Start the dev server                              |
| `npm run build`        | Production build                                  |
| `npm run lint`         | ESLint                                            |
| `npm run lint:fix`     | ESLint with `--fix`                               |
| `npm run typecheck`    | `next typegen`, then `tsc --noEmit`               |
| `npm run format`       | Prettier, write                                   |
| `npm run format:check` | Prettier, check only (this is what CI runs)       |
| `npm run db:generate`  | Build a new SQL migration from `src/db/schema.ts` |
| `npm run db:migrate`   | Apply pending migrations to the linked branch     |
| `npm run db:push`      | Push the schema without a migration file          |
| `npm run db:check`     | Check the migration files for problems            |
| `npm run db:studio`    | Open Drizzle Studio                               |

`typecheck` runs `next typegen` first. The layout uses the generated `LayoutProps` type, so plain `tsc` fails on a fresh checkout.

## Database

| Item     | Value                                                      |
| -------- | ---------------------------------------------------------- |
| Provider | Neon, org `aura` (`org-floral-firefly-41245170`)           |
| Project  | `pasabuy-ecom` (`steep-field-38681899`)                    |
| Region   | `aws-ap-southeast-1` (Singapore)                           |
| Database | `neondb`, owner `neondb_owner`                             |
| Branch   | `production` (`br-shiny-bar-bi88xfe3`), the default branch |
| Plan     | Free: 100 CU-hours, 1 GB storage, autosuspend after 5 min  |

`.neon` holds the linked org, project and branch. It is gitignored. To move to another branch, run `neon checkout <branch> --profile pasabuy`, which also pulls that branch's env.

### Env vars

- `.env.local` holds the real values and is gitignored. Never commit it.
- `.env.example` lists the names and is committed. Keep it in sync.
- `DATABASE_URL` is the pooled string. Use it in the app.
- `DATABASE_URL_UNPOOLED` is the direct string. Use it for migrations.
- `pg` warns about `sslmode=require`. For `node-postgres`, Neon suggests adding `uselibpqcompat=true&sslmode=require`.
- Obtain credentials through the approved team workflow and verify the target before any database operation.

### Drizzle workflow

1. Edit `src/db/schema.ts`. That file is the source of truth.
2. Run `npm run db:generate`. Read the new SQL file in `drizzle/`.
3. Validate forward migrations on disposable PostgreSQL. Obtain explicit approval before applying migrations to shared Neon.
4. Preserve committed SQL migrations, snapshots, and journal entries, including migration 0000. Coordinate shared schema changes and migration ordering with PB-03.

Files: `drizzle.config.ts` (reads `.env.local`), `src/db/schema.ts` (tables), `src/db/index.ts` (pooled client, `db` and `schema` exports).

PB-06 uses the UUID-based `users` table with Better Auth. Application profiles and delivery addresses require additive migrations that reference the existing user identity.

## Neon CLI and agent tooling

- Verify the installed Neon CLI and selected account and branch before authorized use. Keep local tooling aligned with the repository CI runtime.
- Skills live in `.claude/skills/` (`neon`, `neon-postgres`). claude-code and opencode both read that folder. Other Neon skills are not installed yet.
- `.mcp.json` holds the Neon MCP server URL with OAuth. No key is in a file.
- Prettier ignores `.claude`, `.mcp.json` and `drizzle`. Do not reformat them.

## Git workflow

Use the permanent personal branch `r1xcz`. Target pull requests at `staging`. Reserve `main` for production. Name each commit `[PB-XX] Task description` and keep each commit scoped to its task. A pull request may contain multiple task commits. Obtain independent review before merging.

## CI

`.github/workflows/ci.yml` runs on pushes to `main` and pull requests targeting `main` or `staging`. It uses Node 22 and runs install, lint, formatting, typecheck, the Vitest suite with disposable PostgreSQL 18, production build, and a Chromium smoke test. Preserve npm 10 lockfile compatibility.
