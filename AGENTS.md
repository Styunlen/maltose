# AGENTS.md

Agent guidance for working in this repository. Read `CONTEXT.md` at the repo root for the domain context, `docs/adr/` for decisions, and `docs/glossary/` for term definitions.

## Agent skills

### Issue tracker

Issues and specs live as GitHub issues (use the `gh` CLI). See `docs/agents/issue-tracker.md`.

### Triage labels

Five canonical labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `CONTEXT.md` at the root + ADRs in `docs/adr/` + glossary in `docs/glossary/`. See `docs/agents/domain.md`.

## Plan workflow (project extensions)

The global `~/.config/opencode/AGENTS.md` is the canonical
**investigation → grill → plan → approval → execution** gate and defines the
approval signals (a direction confirmation is not approval to write code).

In this repository:

- Plan scope explicitly includes the Astro frontend, WordPress theme PHP,
  GraphQL/REST fields, `admin/`, comment/site data, ADRs/CONTEXT/DESIGN/glossary,
  and agent skills.
- Use `submit_plan` or an explicit prose plan; keep the plan proportionate but
  reviewable.
- The detailed checklist, examples, and re-planning rules live in
  `docs/agents/plan-approval.md`.
- Never start implementation while the plan is pending; if scope changes
  materially, stop and submit a revised plan.
- The **Release gate** below (commit/push/PR/release) and the todo/waiting rules
  remain mandatory and separate from plan approval.

## Workspace boundary (MANDATORY)

- **Stay inside the repository by default.** Every file read/write — including
  temporary files, downloads, scratch scripts, logs, generated caches, and git
  worktrees — must live under the current working directory. Use `.omo/tmp/`
  for scratch files.
- **Worktrees stay in-repo.** Create them under `.omo/tmp/` (for example
  `git worktree add .omo/tmp/<name> <ref>`). Do not create worktrees in
  `$HOME`, `~/.local/share`, or other out-of-repo locations.
- Never use `/tmp`, `$HOME`, or any other out-of-repo path unless the user
  explicitly asks. Package-manager/OS global caches are an implicit exception;
  do not put project artifacts, logs, worktrees, or generated files there.
- If a task genuinely needs an out-of-repo path, **stop and ask first**, and
  state the exact path and why it cannot live under the repository.
- Long-lived dev/build/preview commands should run in the tmux session the user
  is watching (currently `maltose`) so the user can see the output live.

## Release gate (MANDATORY)

**Never commit, push, or create/update a PR without explicit human approval first.**

- **Commits also require approval**: do not create commits on the user's behalf unless the user has explicitly asked for them (e.g. "commit this"). When in doubt, stage the work and ask before committing.
- Local work-in-progress is fine; anything that would create a commit or reach a remote (`git commit`, `git push`, force-push, `gh pr create`, `gh pr edit`, `gh pr merge`, `gh pr close`, release) **must be proposed and await the user's explicit go-ahead**.
- **PR operations are gated exactly like pushes**: before creating or updating a PR, present the source branch, target branch, commit list, diff summary, PR title/base, and any sensitive-content check — then wait.
- When you have staged or committed work ready to publish, present: what will be committed/pushed, the commit list, and any sensitive-content check — then wait.
- Before proposing a commit, push, or PR, verify the diff contains **no secrets, real IPs, or credentials**. If in doubt, ask.
- If the user rejects a commit, push, or PR, do not proceed — rebase/amend locally as requested and re-present.

### Git Flow branch model (MANDATORY)

This repository uses Git Flow: `main` holds released code, `develop` is the
integration branch.

- feature/fix branches start from `develop` and merge back into `develop`;
- release branches start from `develop`, merge into `main`, then **immediately
  merge back into `develop`**;
- hotfix branches start from `main`, merge into `main`, then **immediately
  merge back into `develop`**;
- shared branches (`main`, `develop`, `release/*`, `hotfix/*`) are merge-only;
  never rebase them. Rebase is allowed only for private, unpushed feature/fix
  branches;
- after a release/hotfix PR lands on `main`, open the `main → develop`
  back-merge PR in the same round (or perform the approved local merge), so
  `main` stays an ancestor of `develop`;
- see `docs/agents/git-flow.md` for commands and conflict handling.

## Todo list vs. waiting-on-human (MANDATORY)

OpenCode's todo-continuation timer re-drives any unfinished todo item. **Leaving a
todo that is waiting on the user (commit/push approval, a design decision, missing
info) causes an infinite re-prompt loop** — the timer fires, the agent re-runs the
blocked item, can't proceed, and repeats forever.

Rules to prevent that:

- **Never create a todo for an action that requires the user's approval or input.**
  Commit/push/PR/release proposals are NOT todos. Do the work, end the todo list
  clean (all `completed` or `cancelled`), then *ask in prose* and wait. When the
  user approves in a later message, do the action in that turn — optionally with a
  fresh todo list.
- **Blocking dependencies never sit in the todo list.** If an item is blocked by a
  background task, an external service, or missing information, either (a) mark it
  `pending` and END the response so the completion notification wakes you, or
  (b) mark it `cancelled` and carry the blocker in prose instead. Never leave a
  `pending`/`in_progress` todo that you cannot make progress on right now.
- **One `in_progress` at a time, and only while actively working.** When you stop
  to wait, no todo may be `in_progress`.
- If a todo truly cannot be finished without the user, `cancelled` it with the
  reason noted in your message rather than leaving it open forever.

