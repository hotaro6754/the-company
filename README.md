<h1 align="center">The Company</h1>

<p align="center">
  <b>A team of Claude Code specialists in a pixel office, graded by your verdicts, and they remember them.</b><br>
  You explain your taste once. They show proof before saying "done". You watch every real step they take.
</p>

<p align="center">
  <img alt="Zero dependencies" src="https://img.shields.io/badge/dependencies-0-3fd08a?style=flat&labelColor=15131c">
  <img alt="Node 22.13+" src="https://img.shields.io/badge/node-%E2%89%A522.13-7fbaff?style=flat&labelColor=15131c&logo=node.js&logoColor=white">
  <img alt="Runs locally" src="https://img.shields.io/badge/runs-100%25%20local-a48bff?style=flat&labelColor=15131c">
  <img alt="Built for Claude Code" src="https://img.shields.io/badge/built%20for-Claude%20Code-ff9a4a?style=flat&labelColor=15131c">
  <img alt="MIT" src="https://img.shields.io/badge/license-MIT-f5c542?style=flat&labelColor=15131c">
</p>

<p align="center">
  <img src="docs/screenshots/office.png" width="900" alt="The pixel office: a founder's suite, front office, bank, hall of fame, archive and server room on top; library, studio, edit suite, back room, courtroom and shop below. Employees sit at their desks.">
</p>

<p align="center">
  <a href="#try-it-in-30-seconds">Try it in 30 seconds</a> ·
  <a href="#why-it-exists">Why</a> ·
  <a href="#how-a-job-moves">How it works</a> ·
  <a href="#the-team">The team</a> ·
  <a href="#a-tour-of-the-office">Tour</a> ·
  <a href="#privacy-and-safety">Privacy</a>
</p>

---

Most AI agent tools answer one question: *what is the agent doing right now?* The Company answers the next three:
**Was it any good? Did it prove it? Will it remember what you said?**

Every job is a work order with an owner and a budget. The maker hands off with evidence (a `file:line`, a command and
its output, a URL) or the handoff is refused. A critic predicts your verdict before you give it. Your verdict, in your
own words, goes into the maker's memory, so the next order already knows. If you ever have to say the same thing
twice, the ledger catches it and the maker pays a fine in (fictional) coins.

And you can watch all of it. Each employee has a desk, and their screen shows their real Claude Code session as it
runs. Nothing in the office is animated from a guess: every pixel reacts to a row in the ledger.

## Try it in 30 seconds

You need [Node.js](https://nodejs.org) 22.13 or newer. Nothing else: there is no `npm install`.

```bash
git clone https://github.com/hotaro6754/the-company.git
cd the-company
npm run demo
```

Open **http://localhost:4680**. That's a fictional founder's week, played through the real ledger: accepted and
rejected work, a handoff refused for missing evidence, coins, trust, and the founder's words in the employees'
memories. Click anyone or anything.

## Run your own company

```bash
npm run init      # hire the nine employees, build their Claude Code agents
npm start         # the office, on http://localhost:4677
```

Then open Claude Code **in this folder** and give it a task, as you normally would:

```
> Redesign the pricing page so it reads in five seconds. Project: my-app.
```

Atlas, the Chief of Staff, reads the project passport and your past verdicts, opens a work order, picks the fewest
people who can do it, and runs each one as its own agent. You can also assign work from the office (**Assign work**),
then tell Claude Code `start the queue`.

Hooks in `.claude/settings.json` report every session, tool call and permission request to the office. Watching
costs no tokens: the office only reads files and the ledger.

## Why it exists

| Without it | With it |
|---|---|
| You paste the same 900-line prompt into every session | Each employee loads only their charter, shelf and the verdicts that apply |
| You explain your taste again in every chat | Your exact words become scoped lessons, and repeating one is caught and fined |
| "Done! All tests pass." (they didn't run) | Claims without evidence are refused at handoff |
| Five sessions in five terminals, no idea who is doing what | One office: desks, live screens, a dispatch board, a floor feed |
| You find out you hit the limit when it stops | 5-hour and weekly gauges, a pace projection, and who spent what |

## How a job moves

```mermaid
flowchart LR
  F([You: one line]) --> A[Atlas<br/>work order, staff, context]
  A --> M[Maker<br/>works in Claude Code]
  M -->|claims + evidence| H{Handoff check}
  H -->|missing evidence| M
  H --> V[Vex<br/>reviews, predicts your verdict]
  V --> Y([Your verdict<br/>in your own words])
  Y --> N[Noor<br/>lessons into memory and taste]
  Y --> C[(Ledger<br/>coins, trust, history)]
  N -. next order already knows .-> A
```

- **Small jobs** (one maker) skip the critic and come straight to you.
- **Trust per task type** decides how much you review: below 70% you see everything, above 90% you spot-check.
- **Coins are fictional.** They buy knowledge packs, consults and model upgrades for one order. They can never
  trigger real spending, publishing or permissions.

## The team

| | Employee | Role | Model |
|---|---|---|---|
| 🧭 | **Atlas** | Chief of Staff: routes work, writes orders, owns the context | Opus |
| 🔎 | **Hex** | OSINT and competitive intelligence | Opus |
| 🎬 | **Juno** | Motion director and editor | Opus |
| 🎨 | **Kai** | Designer, cinematic and immersive | Opus |
| 🖼️ | **Mira** | Visual researcher | Sonnet |
| 📚 | **Noor** | Memory steward: turns verdicts into lessons | Sonnet |
| 🛠️ | **Sol** | Product engineer, frontend and backend | Opus |
| ⚖️ | **Vex** | Critic: checks claims, predicts your verdict | Opus |
| ✍️ | **Zoya** | Designer, editorial and typographic | Opus |

Each one is a charter in `employees/<id>/charter.md`, built into a Claude Code agent in `.claude/agents/`. Edit a
charter, run `node engine/build-agents.mjs`, and the agent changes. Add a folder, and you've made a hire.

## A tour of the office

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/person.png" alt="Kai's card: assigned orders, coins, trust ring for design, best work with the founder's quote"></td>
    <td width="50%"><img src="docs/screenshots/limits.png" alt="The Limits panel: 5-hour and weekly ring gauges, a burn chart with the pace projection"></td>
  </tr>
  <tr>
    <td><b>Everyone has a record.</b> Orders, coins, trust per task type, their best work and what you said about it.</td>
    <td><b>Limits you can see coming.</b> The 5-hour and weekly windows, when they reset, and when this pace runs out.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/pipeline.png" alt="The pipeline: queued, working, review and done columns"></td>
    <td><img src="docs/screenshots/floor.png" alt="The floor: every ledger event as a live feed"></td>
  </tr>
  <tr>
    <td><b>The dispatch board.</b> Queued, working, in review, done. Assign work without opening a terminal.</td>
    <td><b>The floor.</b> Every event in the ledger, live. Shortlist a line as an example or turn it into a rule.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/court.png" alt="The courtroom: Vex's prediction accuracy and the verdict record"></td>
    <td><img src="docs/screenshots/assign.png" alt="Assign work: task, project, type, and the team ranked by trust"></td>
  </tr>
  <tr>
    <td><b>The courtroom.</b> How often the critic predicted your verdict, and every verdict with your words.</td>
    <td><b>Assign work.</b> Write the task once. The team is ranked by trust on that kind of work.</td>
  </tr>
</table>

**Watching costs nothing, and it shows where your time went:**

- **Exact presence.** The office reads the small status file Claude Code keeps for every open session, so a desk is
  never marked "disconnected" while its session is still open, and it empties the moment the session closes.
- **Shell waits you can see.** A long build gets popcorn, crossed arms after 3 minutes, cobwebs after 10, and a nap
  after 25. It ends in confetti, or a rain cloud if the command failed.
- **My day** (`M`). How long the team worked, how long they sat **waiting on you** (a permission, a question, a
  verdict), the longest wait and who it was, hour by hour.
- **Replay** (`L`). Scrub back through any of the last seven days and watch the office play it again at 60×, 180× or
  600×, rebuilt from the ledger.

**Also in the office:** live screens (click a desk to watch that employee's Claude Code session: prompts, tool calls,
diffs, results), a hand raised when someone needs your permission (answer once, from the office), direct messages
that reach a running session at its next step, a bank, a hall of fame, an archive of rules, a library of knowledge
shelves, and a watercooler where idle employees talk, using only real lines from their memory.

## Privacy and safety

- **Local only.** The office binds to `127.0.0.1`, rejects other hosts, and refuses cross-site requests.
- **No network calls, no dependencies.** Node's built-in `node:sqlite` and `http`, nothing from npm. `package.json`
  has no `dependencies` field to audit.
- **Transcripts stay private.** Screens show only whitelisted parts of a session (prompts, replies, tool calls,
  results), and only for sessions under your own `~/.claude`.
- **Permissions are allow-once.** Answering from the office never adds a standing rule. No answer in about 25 seconds,
  and Claude Code asks in the terminal as usual.
- **One account.** Optionally pin the company to your Claude account (`engine/.account.json` with your `orgId`);
  sessions signed in to any other account are blocked before they start.

## Usage limits

The office shows your plan's 5-hour and weekly windows. A Claude Code session in this folder records them through the
status line on every reply. In the Claude desktop app, Atlas records the app's usage card when work starts and ends.
The office never estimates a number: no reading means it says so.

## Commands

```bash
node engine/ledger.mjs order "Title" --project my-app --type design --staff kai,vex --maker kai
node engine/ledger.mjs submit 12 --claims claims.json        # evidence or refusal
node engine/ledger.mjs verdict 12 accept --said "Your exact words"
node engine/ledger.mjs scoreboard                            # false claims, repeats, tokens per accepted job
node engine/ledger.mjs taste my-app design                   # what this project's founder already said
```

Run `node engine/ledger.mjs` with no command to list them all.

## How it's built

| Piece | File | What it does |
|---|---|---|
| Ledger | `engine/ledger.mjs` | SQLite, append-only events, orders, coins, trust, memory, the CLI |
| Hooks | `engine/hook.mjs` | Claude Code hooks: sessions, tools, permissions, messages from the office |
| Status line | `engine/statusline.mjs` | Records usage limits, prints one line |
| Office | `world/server.mjs`, `world/public/` | Local server with a live stream; a canvas office in one HTML file and one script |

About 3,400 lines of JavaScript in total. Read them in an afternoon.

## Roadmap

- A graph of who called whom, with each agent's tool calls
- Answer Claude's multiple-choice questions from the office
- Confetti when a PR merges, a red beacon when CI fails
- `npx` install and a `doctor` command

## Prior art and thanks

The office stands on ideas from projects worth your time:
[Habblaud](https://github.com/marmottajr/habblaud) (a living building for your agents),
[Claude Office](https://github.com/W17ant/Claude-Office),
[Pixel Agents](https://github.com/pixel-agents-hq/pixel-agents),
[zoetrope](https://github.com/furkankly/zoetrope) (sessions as a live graph),
[Paperclip](https://github.com/paperclipai/paperclip) (agents as an organization) and
[MetaGPT](https://github.com/FoundationAgents/MetaGPT). The Company's own bet is the loop they don't close: grading
the work, demanding proof, and remembering your words.

## License

[MIT](LICENSE). The pixel art is drawn in code in `world/public/office.js`, with no external assets.
