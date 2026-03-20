# AGENTS

Guidance for humans and coding agents working on this repository.

## What this is

Cloudflare Worker + R2: authenticated JPEG upload, HMPO JWS–protected `GET /{code}`, rate limits, GOV.UK-oriented JPEG checks (size + minimum dimensions).

## Before you finish

- Run **`make check`** (lint, TypeScript, e2e tests, Wrangler dry-run deploy).
- Do **not** commit `.dev.vars`, `.env`, or real secrets. Use `.dev.vars.example` as the template.

## Useful commands

| Command           | Purpose                          |
| ----------------- | -------------------------------- |
| `make lint`       | ESLint                           |
| `make typecheck`  | `tsc --noEmit`                   |
| `make test-e2e`   | Full e2e (starts Wrangler briefly) |
| `make verify-prereqs` | Node 20+ sanity check        |
| `npm run dev`     | Local Wrangler dev               |

Optional: set **`E2E_PORT`** if you need a fixed port for `npm run test:e2e`.

## Code layout

- **`src/`** — Worker (`index.ts` routes; `upload.ts`, `photo.ts`, `auth.ts`, `rate-limit.ts`, `jpeg-dimensions.ts`, `upload-page.html`).
- **`tests/`** — `e2e.mjs` + helpers; not ESLint-targeted like `src/`.
- **`docs/`** — Prerequisites and domain constraints.

## Conventions

- TypeScript: **strict**, explicit types on exported APIs; docstrings on non-trivial functions.
- **Do not run `wrangler deploy`** unless the user explicitly asks to deploy from their machine.

## PRs

Use the repo **pull request template**; confirm CI (GitHub Actions) is green before merge.
