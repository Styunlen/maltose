# Git Flow

This repository uses Git Flow. `main` holds released code; `develop` is the
integration branch. The Release gate in `AGENTS.md` still requires explicit
approval for every commit, push and PR.

## Branches

| Branch | Created from | Merged into | Notes |
| --- | --- | --- | --- |
| `feature/*`, `fix/*` | `develop` | `develop` | Rebase allowed while private/unpushed |
| `release/*` | `develop` | `main`, then `develop` | Cut when `develop` is feature-complete |
| `hotfix/*` | `main` | `main`, then `develop` | For production defects only |
| `chore/*`, `docs/*` | `develop` | `develop` | Tooling/docs changes |

Shared branches (`main`, `develop`, `release/*`, `hotfix/*`) are **merge-only**.
Never rebase or force-push them: it rewrites public history and breaks open PRs,
other clones and commit references.

## Back-merge rule

After a release or hotfix PR lands on `main`, merge `main` back into `develop`
in the same round:

```bash
git checkout develop
git pull --ff-only
git merge --no-ff origin/main
```

This keeps `main` an ancestor of `develop`. If the back-merge is skipped, the
next release branch starts from a `develop` that lacks the released version,
release notes and hotfix commits; Git then re-introduces them from a different
base and produces conflicts.

Do not wait until the next release to sync. Do not rebase `develop` onto `main`.

## Conflict handling

- `package.json`: keep the released version from `main` (for example `1.0.0`).
  If the team wants a development version, bump it in a separate commit after
  the back-merge.
- `docs/releases/*`: keep the release notes from `main`.
- Hotfix code: both sides may contain the same patch under different SHAs.
  Keep one implementation; never keep two copies of the same fix.
- After resolving, run `bun run test`, `bun run build` and
  `bun run check:php` before proposing the push/PR.

## Release flow

1. Branch `release/<version>` from `develop`.
2. Bump the version and add `docs/releases/<version>.md`.
3. Open a PR to `main`; after approval and merge, tag `main`.
4. Immediately open the `main → develop` back-merge PR (or perform the approved
   local merge).
5. Delete the release branch after both merges.

## Hotfix flow

1. Branch `hotfix/<name>` from `main`.
2. Fix, verify, open a PR to `main`.
3. After merge, immediately back-merge `main` into `develop`.
4. Delete the hotfix branch after both merges.
