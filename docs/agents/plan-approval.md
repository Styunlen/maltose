# Investigation → Grill → Plan → Approval → Execution

This file expands the global `~/.config/opencode/AGENTS.md` workflow for this
repository. The global file is the canonical short rule; this is the detailed
checklist.

## Scope

A **plan** is required for any change to:

- application code, components, styles, APIs, stores, hooks;
- WordPress theme PHP, REST/GraphQL fields, options, comment/site data;
- admin app UI, migrations, cleanup/export behavior;
- AGENTS.md, ADRs, glossary, CONTEXT, DESIGN, or agent skills;
- deployment scripts, CI, or environment configuration.

Read-only work does **not** need a plan: reading files, searching, running
inspections/tests, reproducing bugs, and asking questions are allowed. The
approval gate applies to the **first write** and to any material scope change.

If the user says “看一下/排查一下/为什么”, investigate and report. Do not turn an
investigation request into an implementation.

## Required sequence

1. **Investigate** — read the relevant code, gather facts, identify existing
   patterns, constraints, and risks. Never ask the user for facts you can find
   yourself. No repository writes in this phase.
2. **Grill and converge** — for ambiguous or design-heavy work, ask the open
   decisions in rounds, with a recommended answer for each. Use `grilling`
   ("grill me") by default; use `grill-with-docs` only when the user wants the
   discussion/decisions recorded in project docs (it loads `grilling` +
   `domain-modeling`, including glossary/ADR updates). The user decides whether
   to record. This is still read-only: it clarifies the design and does **not**
   approve implementation. If a skill is unavailable, use the same structured
   question/answer process manually.
3. **Write the plan** — include:
   - objective and non-goals;
   - files/directories to change;
   - data model/API/route changes;
   - behavior and invariants that must not regress;
   - migration/rollback notes;
   - verification (commands, viewports, manual checks);
   - open questions, with a recommended answer for each.
4. **Submit for review** — use `submit_plan` or a clearly delimited prose plan.
   Number decisions that need user input.
5. **Wait** — do not edit files, run destructive commands, migrate data, or
   start implementation while the plan is pending.
6. **Execute after explicit approval** — plan-tool approval or wording such as
   “确认/按此执行/批准”. “走这个路线/可以/我明白了” only confirms a direction; it
   is not approval to write code unless the user also says to execute.
7. **Re-approve material changes** — if the implementation grows beyond the
   approved files/behavior, stop and submit the revised plan.

## Approval signals

Approved:

- `submit_plan` returns “Plan approved”;
- user says “确认/按此执行/批准/开始实现”;
- user explicitly names the exact change and says “直接改/现在就做” (for a small,
  fully specified edit; state the exact scope before editing).

Not approval:

- “这个方向可以/走这个路线/有道理”;
- “你觉得呢/继续讨论”;
- a bug report or acceptance feedback without “执行”;
- a previous approval for an earlier phase, when the current change adds a new
  architecture/store/API layer.

## When plan changes mid-flight

If a new fact invalidates the plan, or the user adds a requirement:

1. Stop writing.
2. Summarize what has already changed and whether the tree is buildable.
3. Present the revised plan and wait.

Do not “finish first, explain later”.

## Verification contract

A plan must name how the result will be checked:

- `pnpm build`, `pnpm test`, `pnpm check:php`, `pnpm build:admin` when relevant;
- Playwright viewports and flows for UI changes;
- data/API checks against the dev environment;
- explicit non-regression checks for desktop/mobile.

“Looks good” is not verification; cite commands, DOM measurements, screenshots,
or logs.

## Examples

- User: “把评论区统一一下” → investigate, propose a plan, wait. Do not start
  editing because the request uses “把…一下”.
- User: “为什么三处 onReply 不同？可以统一吗？” → answer the question only; if the
  answer suggests a refactor, propose it and wait.
- User approves a plan, then says “顺便把 store 也合并了” → this is a new scope;
  propose the updated plan and wait.
- User says “按这个方案执行” → implement the approved scope, then run the agreed
  verification; do not add unplanned refactors.

## Relation to other gates

- **Release gate** (`AGENTS.md`): commits, pushes, PRs, releases require separate
  explicit approval, even after implementation is approved. PR creation and
  updates (`gh pr create`, `gh pr edit`, `gh pr merge`, `gh pr close`) are gated
  exactly like `git push`: show the source/target branch, commit list, diff
  summary, PR title/base, and sensitive-content check, then wait for an explicit
  "确认 / 执行 / 发".
- **Todo list rule** (`AGENTS.md`): never keep a todo waiting on plan/release
  approval; end the turn with the question instead.
