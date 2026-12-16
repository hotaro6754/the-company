# The Office (pixel world spec)

Pixel art, but beyond a cute visualiser. Two rules:
1. **Everything visible is true.** Every walk, coin, stamp and light is a row in `engine/company.db`
   (`node engine/ledger.mjs events --since N`). Nothing is faked.
2. **Life is free, work is paid.** Walking, coffee and idle chat are animation run by the game engine
   (zero tokens). The LLM only runs when a work order is assigned.

## Look (beyond default pixel office)
- 3/4 top-down pixel art at a 16 px grid, rendered at integer scale, no anti-aliasing.
- Lighting is the signature: a day/night cycle synced to the founder's local time; desk lamps turn on
  only for employees who are actually working; the Courtroom glows red or green on a verdict.
- Palette: ink ground, bone highlights, orange for activity, cobalt for
  memory and ledger. One accent per room so you can read the floor at a glance.
- Characters: 32 px tall, distinct silhouettes per role (Mira's scarf, Vex's robe, Juno's headphones)
  so you know who is who without labels.
- Asset sources must be licensed (CC0 or bought packs, or our own Aseprite work). No ripped game art.

## Floor plan
```
+-----------------------------------------------------------------------+
|  FOUNDER'S OFFICE   |   FRONT OFFICE (Atlas)    |   BANK                |
|  your desk, verdict |   work-order board        |   balances, escrow,   |
|  buttons, phone     |   standup screen          |   tx history          |
+---------------------+---------------------------+-----------------------+
|  LIBRARY (Mira)                |  STUDIO FLOOR (Kai, Zoya)            |
|  shelves = knowledge shelves   |  two desks facing each other         |
|  walking in = shelf loaded     |  pitch boards, stills on the wall    |
+--------------------------------+--------------------------------------+
|  EDIT SUITE (Juno)  |  BACK ROOM (Hex)        |  COURTROOM (Vex)         |
|  dark, two monitors |  corkboard and string   |  raised bench, stamps    |
|  render bar = real  |  sources pinned         |  prediction card shown   |
+---------------------+-------------------------+--------------------------+
|  ARCHIVE (Noor)     ||  THE WALL (corridor)   ||  HALL OF FAME            |
|  card catalogue,    ||  every rejection, your ||  monthly best work,      |
|  ledger drafts tray ||  words, scope tag      ||  employee of the month   |
+-----------------------------------------------------------------------+
   Kitchen / lounge: idle animation only (free).   Shop kiosk: coin spending.
   Lobby counter: "Times the founder repeated himself this week: N" + taste accuracy %.
```

## Event to animation
| Event (`events` table) | What you see |
|---|---|
| `order_opened` | Atlas pins a card on the board; staff walk to their desks, lamps on |
| shelf read (from transcripts) | employee walks into the Library to that shelf |
| handoff file written | employee walks a folder to the next desk |
| `prediction` | Vex lays a face-down card on the bench |
| `accepted` / `rejected` | gavel, green or red room glow, card flips to show if Vex was right |
| `coins_in` / `coins_out` | coins fly to or from the Bank, number floats over the head |
| `probation` | grey desk lamp, employee badge turns grey |
| `founder_repeat` | lobby counter ticks up, Noor walks to the Wall to post it |
| new ledger entry | Noor pins a card on the Wall (reject) or in the Archive (prefer/rule) |
| `transferred` | folder carried from old maker's desk to new one |

## Interaction (all three surfaces)
- **Office:** click a desk to open that employee's charter, memory, coins and current order. Click the
  Wall to read entries. Verdict buttons on your desk.
- **Chat (Claude Code):** open this folder and type the task. Atlas routes it.
- **Phone:** same office page over LAN or Tailscale; accept/reject + voice note on the verdict card.

## Run it
```powershell
node world/server.mjs
```
Open http://127.0.0.1:4677. It reads `engine/company.db` live (1 s). Use `--db <path>` for a test company.
For your phone, start it with `$env:HOST="0.0.0.0"; $env:OFFICE_TOKEN="<long random>"`; verdicts then
need that token (the server refuses to open to the network without one). The page has no token
field yet, so phone verdicts over the network are the next step.

## Built (v1)
Zero-dependency server (`world/server.mjs`) + canvas office (`world/public/`). Everything drawn in
code: 10 rooms, 40+ furniture pieces, 8 sprite characters with A* pathfinding, day/night sky and
lighting from your local time, desk lamps and monitors that are on only for employees with an open
order, coin stacks sized by real balances, Hall of Fame portraits from real top earners, Wall cards
from real rejections, Vex's sealed prediction card, live coin flights and verdict glows. Idle life
(coffee, chats, sleeping at desks after 23:00) is free animation.

## Build path (original plan)
Fork Habblaud's client for the canvas, sprites and SSE plumbing (MIT). Replace its fake social
economy with the ledger event feed, and add the rooms above. Habblaud keeps observing the real Claude
sessions (who is typing, reading, waiting) so the two feeds together drive the animation.
Never connect this fork to Habblaud World (its truthful-data terms and a separate product).
