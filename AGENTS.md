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
- Get the values with `neon env pull --profile pasabuy`.

### Drizzle workflow

1. Edit `src/db/schema.ts`. That file is the source of truth.
2. Run `npm run db:generate`. Read the new SQL file in `drizzle/`.
3. Run `npm run db:migrate` to apply it to the linked branch.
4. Never edit files in `drizzle/` by hand. They are the migration history.

Files: `drizzle.config.ts` (reads `.env.local`), `src/db/schema.ts` (tables), `src/db/index.ts` (pooled client, `db` and `schema` exports).

The `users` table in `src/db/schema.ts` is a **placeholder**. Replace it with the real schema (users, buyers, products, orders, payments) and delete the first migration before you apply it, or keep it if it fits.

## Neon CLI and agent tooling

- The global `neon` CLI is installed (v9.10.0). It is signed in under the `pasabuy` profile, which holds the account for this project. Pass `--profile pasabuy` to every `neon` command. The `DEFAULT` profile holds a different account, so do not use it here.
- `neon skills` needs Node 22.20.0 or newer. This machine runs 22.14.0, so the skills are installed by hand from `https://neon.com/.well-known/agent-skills/<skill>/SKILL.md`.
- Skills live in `.claude/skills/` (`neon`, `neon-postgres`). claude-code and opencode both read that folder. Other Neon skills are not installed yet.
- `.mcp.json` holds the Neon MCP server URL with OAuth. No key is in a file.
- Prettier ignores `.claude`, `.mcp.json` and `drizzle`. Do not reformat them.

## CI

`.github/workflows/ci.yml` runs on push and pull request to `main`: install, lint, format check, typecheck, build.

The working branch is `rydev`, so CI does not run on pushes to it. Fix the branch list in the workflow, or move the work to `main`.

## Open items

- No `dev` branch exists yet. Free allows 3 root branches per project.
- The `users` table and its migration are a placeholder. The database still has 0 tables.
- No ORM features are used yet: no queries in the app, no auth, no seed data.
