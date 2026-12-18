import { open, type RootDatabase } from "lmdb";

/**
 * Shared LMDB environment resolver.
 *
 * GraphQL cache (`graphql-cache` sub-db) and the cross-worker SSE bus
 * (`sse-bus` sub-db) must open the exact same LMDB environment path/size so
 * multiple PM2 workers see one shared database. Opening the same path twice
 * in one process would create two environments; keep one root per process.
 */

let lmdbRoot: RootDatabase | null = null;
let lmdbRootKey = "";

export interface LmdbRootOptions {
  path?: string;
  mapSize?: number;
}

export function getSharedLmdbRoot(options: LmdbRootOptions = {}): RootDatabase {
  const path = options.path ?? ".cache/graphql";
  const mapSize = options.mapSize ?? 64 * 1024 * 1024;
  const key = `${path}|${mapSize}`;
  if (lmdbRoot && lmdbRootKey === key) {
    return lmdbRoot;
  }
  if (lmdbRoot) {
    // Different config in the same process is unexpected; close the old env so
    // the new one can open cleanly.
    try {
      lmdbRoot.close();
    } catch {
      // ignore
    }
    lmdbRoot = null;
  }
  lmdbRoot = open({ path, mapSize });
  lmdbRootKey = key;
  return lmdbRoot;
}

/** Test-only: close and reset the process-wide root. */
export function resetSharedLmdbRootForTests(): void {
  if (lmdbRoot) {
    try {
      lmdbRoot.close();
    } catch {
      // ignore
    }
  }
  lmdbRoot = null;
  lmdbRootKey = "";
}
