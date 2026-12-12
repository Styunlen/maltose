/**
 * pm2 config for Maltose (Astro SSR server) — dual-environment (ADR-0033).
 *
 * Two apps, one per environment, so a single box can host production AND
 * staging side by side (each on its own PORT). On a split setup each box
 * starts only the app matching its role (deploy.sh selects by name).
 *
 * Cache backend (ADR-0032) — set GRAPHQL_CACHE_DRIVER in the environment:
 *   memory (default): single-process only; cross-process cache NOT coherent.
 *   redis:             shared cache across cluster workers; needs REDIS_URL.
 *   lmdb:              shared embedded cache (no server); best for cluster
 *                      without Redis. All workers open the same LMDB file.
 *
 * Pick the cache driver per app via the env block you uncomment.
 */
const { execFileSync } = require("node:child_process");
const path = require("node:path");

// Resolve Bun to an absolute path in the deploy CLI environment (which sources
// deploy/env.sh and therefore sees mise/nvm/etc). PM2 passes this absolute
// interpreter to the daemon, so the daemon's PATH does not matter.
function resolveBunInterpreter() {
  if (process.env.PM2_BUN_INTERPRETER) return process.env.PM2_BUN_INTERPRETER;
  try {
    return execFileSync("which", ["bun"], { encoding: "utf8" }).trim();
  } catch {
    return "bun";
  }
}
const bunInterpreter = resolveBunInterpreter();

module.exports = {
  apps: [
    {
      name: "maltose-production",
      // Resolve `--env-file=.env` and the relative script path against the
      // deploy directory, not the PM2 daemon's cwd.
      cwd: __dirname,
      script: "./apps/web/dist/server/entry.mjs",
      // The production host also runs WordPress, Authentik and MariaDB; one
      // worker keeps memory headroom. Set PM2_INSTANCES=2 after a RAM upgrade.
      instances: process.env.PM2_INSTANCES || 1,
      exec_mode: "cluster",
      autorestart: true,
      max_memory_restart: "1G",
      // Load the deploy-directory .env into the process at runtime (Node
      // --env-file). Use an absolute path so PM2 cluster workers resolve it
      // regardless of their cwd. This makes every env var (APP_SECRET,
      // AUTHENTIK_*, GRAPHQL_CACHE_*, …) runtime-mutable: edit .env on the
      // server, `pm2 restart`, done — no rebuild.
      //
      // Cache driver deliberately NOT pinned here (same rule as staging):
      // GRAPHQL_CACHE_DRIVER comes from the deploy-dir .env, and pinning it in
      // env: would shadow .env — Node's --env-file never overrides an
      // already-present variable. Set GRAPHQL_CACHE_DRIVER=lmdb (or redis) in
      // the server .env when a shared backend is wanted.
      node_args: `--env-file=${path.join(__dirname, ".env")}`,
      env: {
        NODE_ENV: "production",
      },
      // ── Option A: shared via Redis ────────────────────────────────────
      // env: { NODE_ENV:"production", PORT: 8080, GRAPHQL_CACHE_DRIVER:"redis", REDIS_URL:"redis://localhost:6379", GRAPHQL_CACHE_CLEANUP_MS:"3600000" },
      // ── Option B: shared via LMDB (no Redis) ──────────────────────────
      // env: { NODE_ENV:"production", PORT: 8080, GRAPHQL_CACHE_DRIVER:"lmdb", GRAPHQL_CACHE_PATH:"/var/lib/maltose/graphql-cache", GRAPHQL_CACHE_MAP_SIZE:"67108864", GRAPHQL_CACHE_CLEANUP_MS:"3600000" },
    },
    {
      name: "maltose-staging",
      // Same cwd contract as production: .env and the script are relative to
      // the deploy directory.
      cwd: __dirname,
      script: "./apps/web/dist/server/entry.mjs",
      // Staging runs Astro SSR under Bun (Phase 4a). PM2 >= 7.1 supports Bun
      // in cluster mode; production intentionally stays on Node for rollback.
      // deploy.sh exports an absolute PM2_BUN_INTERPRETER so the pm2 daemon
      // PATH does not affect resolution (servers install Bun via mise).
      interpreter: bunInterpreter,
      instances: 4,
      exec_mode: "cluster",
      autorestart: true,
      max_memory_restart: "1G",
      // Runtime config (GRAPHQL_CACHE_DRIVER, PORT, APP_SECRET, …) lives in the
      // deploy-directory .env file, loaded via node --env-file=.env. Do NOT pin
      // env vars here — an env: value would shadow .env (Node's --env-file
      // never overrides an already-present variable).
      node_args: `--env-file=${path.join(__dirname, ".env")}`,
      env: {
        NODE_ENV: "production",
      },
      // ── Option A: shared via Redis ────────────────────────────────────
      // env: { NODE_ENV:"production", PORT: 8081, GRAPHQL_CACHE_DRIVER:"redis", REDIS_URL:"redis://localhost:6379", GRAPHQL_CACHE_CLEANUP_MS:"3600000" },
      // ── Option B: shared via LMDB (no Redis) ──────────────────────────
      // env: { NODE_ENV:"production", PORT: 8081, GRAPHQL_CACHE_DRIVER:"lmdb", GRAPHQL_CACHE_PATH:"/var/lib/maltose/graphql-cache", GRAPHQL_CACHE_MAP_SIZE:"67108864", GRAPHQL_CACHE_CLEANUP_MS:"3600000" },
    },
  ],
};
