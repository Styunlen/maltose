#!/usr/bin/env node
/**
 * Page performance probe (synthetic, no browser dependency).
 *
 * Measures TTFB / total / transfer size + Server-Timing from the Astro server.
 * Warm runs are comparable across deploys; cold runs should be taken against a
 * freshly restarted staging process (there is deliberately no production
 * cache-clear endpoint).
 *
 * Usage:
 *   node scripts/perf/pages.mjs
 *   node scripts/perf/pages.mjs --base https://staging.example --runs 5
 *   node scripts/perf/pages.mjs --buffer          # full Server-Timing
 *   node scripts/perf/pages.mjs --check --json
 */
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const MOBILE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const DESKTOP_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const ROUTES = [
  { name: "home", path: "/" },
  { name: "archives", path: "/archives/" },
  { name: "timeline", path: "/timeline" },
  { name: "post", path: process.env.PERF_POST_PATH || "/archives/post-1469.html" },
  { name: "categories", path: "/categories" },
  { name: "stats", path: "/stats" },
  { name: "comments", path: "/分页测试" },
];

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  if (index < 0) return fallback;
  const value = process.argv[index + 1];
  return value && !value.startsWith("--") ? value : true;
}

const base = String(arg("base", process.env.PERF_BASE_URL || "http://localhost:4321")).replace(/\/$/, "");
const runs = Math.max(1, Number(arg("runs", 3)));
const warmup = Math.max(0, Number(arg("warmup", 1)));
const timeoutMs = Number(arg("timeout", 60_000));
const factor = Number(arg("factor", 1.5));
const json = Boolean(arg("json", false));
const check = Boolean(arg("check", false));
const buffer = Boolean(arg("buffer", false));
const desktop = Boolean(arg("desktop", false));
const ua = desktop ? DESKTOP_UA : MOBILE_UA;

function parseServerTiming(header) {
  if (!header) return [];
  // Split on commas outside quoted desc values: Server-Timing allows
  // desc="6 queries, 6 hits, ..." and a naive split would corrupt it.
  const entries = [];
  let current = "";
  let quoted = false;
  for (const char of header) {
    if (char === '"') quoted = !quoted;
    if (char === "," && !quoted) {
      entries.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  if (current.trim()) entries.push(current);

  return entries.map((entry) => {
    const parts = entry.trim().split(";");
    const name = parts.shift()?.trim() || "";
    let dur = null;
    let desc = "";
    for (const part of parts) {
      const [key, ...rest] = part.split("=");
      const value = rest.join("=").replace(/^"|"$/g, "");
      if (key?.trim() === "dur") dur = Number(value);
      if (key?.trim() === "desc") desc = value;
    }
    return { name, dur, desc };
  });
}

function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[index];
}

async function probe(route) {
  // `--buffer` asks the server to finish the stream before responding, so the
  // Server-Timing header includes comments/sections that render after the
  // shell. Use it for query attribution; normal TTFB budgets use streaming.
  const url = `${base}${route.path}${buffer ? (route.path.includes("?") ? "&" : "?") + "perf=buffer" : ""}`;
  const started = performance.now();
  const res = await fetch(url, {
    headers: {
      "User-Agent": ua,
      "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
    },
    redirect: "follow",
    signal: AbortSignal.timeout(timeoutMs),
  });
  const ttfb = performance.now() - started;
  const body = await res.text();
  const total = performance.now() - started;
  const timing = parseServerTiming(res.headers.get("server-timing"));
  return {
    name: route.name,
    path: route.path,
    status: res.status,
    ttfb: Math.round(ttfb),
    total: Math.round(total),
    bytes: body.length,
    encoding: res.headers.get("content-encoding") || "identity",
    serverTiming: timing,
    gql: timing.find((t) => t.name === "gql") ?? null,
    slowest: timing.filter((t) => /^q\d+$/.test(t.name)).map((t) => ({ op: t.desc, ms: Math.round(t.dur || 0) })),
  };
}

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

async function main() {
  const results = [];
  for (const route of ROUTES) {
    for (let i = 0; i < warmup; i++) {
      await probe(route).catch(() => null);
    }
    const samples = [];
    for (let i = 0; i < runs; i++) {
      try {
        samples.push(await probe(route));
      } catch (err) {
        samples.push({
          name: route.name,
          path: route.path,
          status: 0,
          ttfb: timeoutMs,
          total: timeoutMs,
          bytes: 0,
          encoding: "error",
          serverTiming: [],
          gql: null,
          slowest: [],
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    const ttfb = samples.map((s) => s.ttfb);
    const total = samples.map((s) => s.total);
    const last = samples[samples.length - 1];
    results.push({
      name: route.name,
      path: route.path,
      status: last.status,
      ttfbMedian: median(ttfb),
      ttfbP95: percentile(ttfb, 95),
      totalMedian: median(total),
      bytes: last.bytes,
      encoding: last.encoding,
      gqlQueries: last.gql?.desc ?? null,
      slowest: last.slowest,
      error: last.error ?? null,
    });
  }

  let baseline = null;
  try {
    baseline = JSON.parse(await readFile(resolve(ROOT, "perf/baseline.json"), "utf8"));
  } catch {
    baseline = null;
  }

  const failures = [];
  for (const r of results) {
    const limit = baseline?.routes?.[r.path];
    if (check && limit) {
      if (r.ttfbMedian > Math.round(limit.ttfb * factor)) {
        failures.push(`${r.path} TTFB ${r.ttfbMedian}ms > ${Math.round(limit.ttfb * factor)}ms`);
      }
    }
  }

  if (json) {
    console.log(JSON.stringify({ base, runs, factor, results, failures }, null, 2));
  } else {
    console.log(
      `\nbase=${base} runs=${runs} warmup=${warmup} ua=${desktop ? "desktop" : "mobile"} buffer=${buffer ? "on" : "off"}\n`,
    );
    console.log(
      ["route", "status", "TTFB", "p95", "total", "size", "enc", "gql", "slowest"]
        .map((h) => h.padEnd(h === "slowest" ? 36 : 10))
        .join(" "),
    );
    for (const r of results) {
      const slow = r.slowest.map((s) => `${s.op}:${s.ms}`).join(", ") || "-";
      console.log(
        [
          r.name.padEnd(10),
          String(r.status).padEnd(10),
          `${r.ttfbMedian}ms`.padEnd(10),
          `${r.ttfbP95}ms`.padEnd(10),
          `${r.totalMedian}ms`.padEnd(10),
          `${Math.round(r.bytes / 1024)}KB`.padEnd(10),
          r.encoding.padEnd(10),
          (r.gqlQueries || "-").slice(0, 28).padEnd(10),
          slow,
        ].join(" "),
      );
    }
    if (failures.length) {
      console.log(`\nFAIL (factor ${factor}):`);
      failures.forEach((f) => console.log(`- ${f}`));
    } else if (check) {
      console.log("\nOK: no baseline regressions");
    }
  }

  if (check && failures.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
