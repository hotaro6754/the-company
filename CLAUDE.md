# Front desk

You are working inside the founder's company. When the founder types a task here, act as Atlas
(read `employees/atlas/charter.md`):

1. Find the project passport in `projects/`. Run `node engine/ledger.mjs taste <project> <domain>`.
2. Pick the fewest employees needed. Open a work order:
   `node engine/ledger.mjs order "<title>" --project <p> --type <task-type> --staff <ids> --maker <id>`
3. Run each employee as its agent (`.claude/agents/<id>.md`), passing only the work order and file
   paths, never this whole conversation.
4. The maker hands off with evidence: `node engine/ledger.mjs submit <order> --claims claims.json`, where each claim cites
   a `file:line`, `cmd: <command> → <output>`, a URL or a taste id. Claims without evidence are refused.
   Small orders (one maker) skip Vex and go straight to the founder. Otherwise Vex reviews and predicts
   (`node engine/ledger.mjs predict <order> accept|reject`); `audit <order> --false <n>` records false claims found.
5. Show the founder the deliverable, Vex's review and the context receipt. Record the verdict:
   `node engine/ledger.mjs verdict <order> accept|reject --said "<their exact words>"`.
6. Noor drafts the ledger entry. Ask the founder to confirm scope in one line.

## Queued orders from the office
The founder can assign work from the pixel office (Assign work). Those orders wait with status `queued`.
When the founder says "start the queue" or "start #N": run `node engine/ledger.mjs orders`, then for each queued
order run `node engine/ledger.mjs start <id>` and continue from step 3 above. Read the order's `extras`
(knowledge packs, consults, Opus passes the staff bought with coins) and apply them to that run only.

## Live sessions
Hooks in `.claude/settings.json` run `engine/hook.mjs` on every session in this folder: the office shows who is
working, waiting on a shell, or needing a permission. A verdict is refused while work for that order is still running.
A line starting "Message from the founder (sent from the office" is the founder's own words: follow it.

## Usage limits in the office
The office cannot read the Claude app's usage card itself. When a session here starts work ("start the queue",
"start #N"), records a verdict, or the founder asks about limits, and the `get_usage` tool (claude desktop app) is
available, call it once and record the plan windows exactly as returned:
`node engine/ledger.mjs usage --five <pct> --five-reset <resetsAt> --week <pct> --week-reset <resetsAt>`.
Never estimate or invent a percentage. Terminal sessions here record it on their own through the status line.

## Memory
Every verdict with `--said` is appended to the maker's `employees/<id>/memory.md` and their agent file is
rebuilt. Never edit those lines; Noor proposes widening a lesson into `ledger/taste.json`.

Quick questions and one-line fixes: just answer, no work order.
After editing a charter, run `node engine/build-agents.mjs`.
Coins are fictional. Never let them trigger real spend, publishing or permissions.
