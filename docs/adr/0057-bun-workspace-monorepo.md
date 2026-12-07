# ADR-0057: Bun and a Workspace Monorepo for the Web App and Future Mini-Program

- Status: Accepted (direction)
- Date: 2026-12-04
- Implementation: POC validated. Phase 1 (Bun packaging/CI/deploy scripts) is committed on `bun-phase1` (`578a9fa`); Phase 2 (workspace split) is committed on `bun-phase2` (`098c627`). Phase 3a (`packages/core`) is committed on `core-extract` (`e42ad84`). Phase 3b (uni-app WeChat scaffold + uview-plus) and Phase 3d (shared `packages/blocks` + mini article detail) are merged in `develop`. Phase 4a (staging Bun runtime: `bun --bun` CI + pm2 cluster 4 with Bun interpreter) is implemented on branch `feature/bun-runtime`; production still runs Node.
- Related: ADR-0033 (CI/CD), ADR-0044 (React admin), ADR-0052/0056 (perf)

## Context

The repository is currently a single package managed by pnpm 11.15, with an
Astro 7 SSR app (`@astrojs/node`) deployed under pm2/Node, a separate React/Vite
admin app, and a WordPress theme. CI and the deploy scripts are built around
`pnpm install` and `pnpm-lock.yaml`.

The next product step is a mini-program. The framework is not chosen yet
(uniapp or Taro), but both options need to share domain logic, GraphQL types,
auth/session helpers and comment data models with the web app. Keeping one
package makes that sharing and the eventual multi-app build harder.

A POC at commit `826612c` validated Bun 1.4.4 for this repo:

- `bun install` + `bun run build` + `bun --bun run build`;
- `bun run test` + `bun --bun run test` (149/149);
- Bun SSR (`bun --bun run start` and `bun dist/server/entry.mjs`);
- Astro dev server under Bun;
- pm2 daemon under Bun, both fork and cluster;
- native `lmdb`/`sharp`/`esbuild` install with `trustedDependencies`.

## Decision

### 1. Bun as the package manager

- Commit a single `bun.lock`; stop committing `pnpm-lock.yaml` after the
  migration branch is green.
- Move pnpm 11 build approvals (`allowBuilds`) to Bun
  `trustedDependencies`: `lmdb`, `sharp`, `esbuild`, `msgpackr-extract`,
  `vue-demi`. Leave `@parcel/watcher` untrusted (same effective policy as
  today).
- Set `packageManager` to the Bun version used in CI; update `.gitignore` so
  `bun.lock` is tracked.
- Keep Node installed: `bun run` honours the `astro` bin shebang and runs Astro
  on Node unless `--bun` is explicit.

### 2. Bun runtime where validated

- Bun is the default build/test/dev runtime for the web app; CI uses
  `bun --bun run test` / `bun --bun run build`.
- Staging runs the SSR entry under Bun: pm2 cluster 4 with `interpreter: bun`
  (absolute path exported by `deploy.sh`). Production stays on Node cluster 2
  until staging soak completes; rollback is a revert + redeploy.
- pm2 runs in **fork** mode for the Astro Node adapter by default. Cluster is
  supported only when the pm2 daemon itself is started under Bun
  (`bun ./node_modules/.bin/pm2 ...`); this remains an option, not a default
  until staging proves stable.
- Node remains the rollback runtime. The built `dist/` output is identical.

### 3. Bun workspaces monorepo

Target layout (names can still change during the split):

```text
apps/web              Astro SSR site
apps/admin            React/Vite WordPress admin
apps/mini-program     TBD: uniapp or Taro
packages/core         framework-agnostic domain: types, GraphQL, auth, comments
packages/ui-web       React/DOM UI shared by web + admin where sensible
packages/config       shared TS/lint/format config
wordpress-theme/      PHP theme (kept outside JS workspaces)
```

- Root `package.json` owns `workspaces` and scripts; use `bun --filter` for
  per-app tasks. Root keeps only repo-wide tooling (prettier, php-parser,
  typescript); each app/package declares its own dependencies. Astro's
  `vitefu` crawl reads the app-root `package.json` only, so `apps/web` must
  declare `astro` and the `@astrojs/*` integrations or SSR renderer entrypoints
  get externalized and fail at runtime on `virtual:` imports.
- `packages/core` must not import Astro, React DOM or `window`; it should be
  consumable by a Taro React app or a uniapp/Vue app through an adapter.
  Phase 3a moves the comment model/grouping + GraphQL comment documents,
  time/UA/site-config/search models into `@maltose/core`; a boundary test
  fails on Astro/React/`node:` imports or browser globals. The web-only
  `/api/graphql-proxy` transport stays in `apps/web`.
- Shared UI is platform-specific: web/adm can share React components; a
  mini-program gets its own UI layer.
- Do not split until the current app is migrated to Bun and CI/deploy are
  green; a monorepo split during a runtime migration makes regressions hard to
  attribute.

### 4. Mini-program framework (decided in ADR-0058)

> ADR-0058 selects uni-app Vue 3 with WeChat first; the criteria below are kept as the original evaluation record.

uniapp and Taro are both candidates. Selection criteria:

- fit with the existing React/TypeScript code and team skills;
- mini-program platform coverage and build stability;
- ability to consume `packages/core` without DOM assumptions;
- long-term maintenance and vendor lock-in.

The monorepo must not hard-code either framework until this decision is made.

## Performance evidence (POC)

Local macOS, Node 26.5, pnpm 11.15, Bun 1.4.4, Astro 7.3.1, same commit and
`.env`; warm package caches, single-machine, shared WordPress upstream.

### Install

| | pnpm | Bun |
|---|---:|---:|
| Command | `pnpm install --frozen-lockfile` | `bun install --frozen-lockfile` |
| Time | 6.5s (real 7.11s) | **1.89s** |
| `node_modules` | 798MB | 914MB (+15%) |

### Build

| Mode | First | Warm |
|---|---:|---:|
| `pnpm build` (Node) | 6.20s | 2.72–2.89s |
| `bun run build` (Node) | 5.65s | **2.46–2.48s** |
| `bun --bun run build` | 2.75s | **2.08–2.13s** |

### Tests (149)

| Mode | First | Warm |
|---|---:|---:|
| `pnpm test` | 2.74s | 0.93s |
| `bun run test` (Node) | 0.88s | 0.65–0.67s |
| `bun --bun run test` | 0.52s | **0.50–0.51s** |

### SSR (warm, 5 runs)

| Metric | Node | Bun |
|---|---:|---:|
| First 200 (includes warmCache) | 4.55s | 4.07s |
| `/` | 10–22ms | **2–5ms** |
| Article (after first request) | 16–35ms (first 1.22s) | **12–21ms** (first 1.00s) |
| `/分页测试` (after first request) | 30–74ms (first 0.85s) | **12–16ms** (first 1.20s) |
| RSS warm | 400MB | 424MB |

### pm2

- Bun daemon + `interpreter: "bun"`, fork: 200, ~46–61MB.
- Bun daemon + cluster 2: both workers online, 200, ~58MB each.
- Node pm2 was not measured in the same environment, so no absolute pm2
  memory comparison is claimed.

## Rollout

1. **Packaging**: add `trustedDependencies`, unignore `bun.lock`, set
   `packageManager: bun@…`, run `bun install`, commit `bun.lock`, keep
   `pnpm-lock.yaml` in the branch until CI is green.
2. **CI**: replace `pnpm/action-setup`/pnpm cache with `oven-sh/setup-bun` +
   Bun cache; `bun install --frozen-lockfile`, `bun run build`, `bun run test`.
3. **Deploy**: install Bun on the deploy host; `bun install --production`;
   `pm2 start bun.config.cjs` with fork + `interpreter: "bun"`; keep Node
   available for rollback. Update `deploy/setup.sh`, `deploy.sh`, ADR-0033 and
   docs.
4. **Monorepo**: create `apps/web` / `apps/admin` / `packages/*`; move shared
   code first, keep the deploy path stable; verify each app build in isolation.
   Implemented layout: `apps/web` (Astro root, `src/`, `public/`, config,
   vitest), `apps/admin` (React/Vite, output stays in
   `wordpress-theme/assets/admin`), `packages/shared` (`cn()`); deploy/CI
   artifacts now carry `apps/web/package.json` + `packages/shared/package.json`
   alongside `apps/web/dist/` so `bun install --production --frozen-lockfile`
   resolves the workspace graph on the server.
5. **Mini-program**: choose uniapp or Taro, then add `apps/mini-program` and a
   platform UI package.

## Consequences and risks

- Bun install is much faster but uses more disk with the default hoisted
  linker; `--linker isolated` can be evaluated if disk matters.
- `bun.lock` versions may drift from `pnpm-lock.yaml`; audit the diff before
  deleting the pnpm lock.
- Bun's Node HTTP compatibility needs a staging soak (long-running SSR,
  streaming, auth/OTP, comment mutations) before production cutover.
- Native dependencies require the trusted-scripts allowlist; missing entries
  fail at runtime (`lmdb` cache, image handling).
- pm2 cluster requires the daemon to run under Bun; fork is the safe default.
- The monorepo split adds path/config complexity; defer it until the Bun
  runtime migration is stable.

## Alternatives considered

- **Keep pnpm** — lowest risk, but no install/CI speedup and no workspace
  direction for the mini-program.
- **Bun only as installer, Node runtime** — lower risk, but leaves the tested
  Bun SSR/dev speedup unused.
- **Keep one package, add the mini-program later** — avoids the split, but
  duplicates domain/auth/comment code and makes the framework decision harder.
- **Choose uniapp or Taro now** — premature; the shared core and monorepo can
  be prepared without locking the UI framework.
