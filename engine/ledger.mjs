#!/usr/bin/env node
// Company ledger: work orders, escrow, payouts, fines, trust, purchases, memory, taste lookup.
// Zero dependencies (node:sqlite, Node 22.13+). Coins are fictional and never touch real spend.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync, appendFileSync, existsSync, writeFileSync, openSync, readSync, fstatSync, closeSync, statSync, renameSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build as buildAgents } from './build-agents.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const db = new DatabaseSync(process.env.COMPANY_DB || join(ROOT, 'engine', 'company.db'));
const MEMORY_WRITES = !process.env.COMPANY_DB; // a test company never writes into the real employees' memory

const FINES = { wall: 50, uncited: 10, wrong: 20, handoff: 5, critic_miss: 20, repeat: 25 };
const REWARDS = { royalty: 10, defect: 10, pushback: 15 };
const FIRST_PASS = 0.15;
const START_COINS = 100;

// What coins can buy. Shop items attach to a work order and change how it runs (Atlas applies them);
// vending and desk items are morale and decoration. Nothing here can exceed the founder's real budget.
export const ITEMS = {
  knowledge_pack: { place: 'shop', cost: 75, name: 'Knowledge pack', does: 'Loads one extra approved shelf for the attached order.' },
  context_boost: { place: 'shop', cost: 100, name: 'Context boost', does: 'Larger context budget for the attached order.' },
  consult: { place: 'shop', cost: 125, name: 'Consult', does: 'Brings another department in for one review on the attached order.' },
  training: { place: 'shop', cost: 150, name: 'Training mission', does: 'Replays a past failed order against the ledger before new work.' },
  model_pass: { place: 'shop', cost: 250, name: 'Opus pass', does: 'Higher model tier for the attached order (needs founder budget).' },
  coffee: { place: 'vending', cost: 5, name: 'Filter coffee', does: 'Morale.' },
  chai: { place: 'vending', cost: 5, name: 'Cutting chai', does: 'Morale.' },
  snack: { place: 'vending', cost: 8, name: 'Murukku pack', does: 'Morale.' },
  energy: { place: 'vending', cost: 12, name: 'Energy drink', does: 'Morale after a rough verdict.' },
  desk_plant: { place: 'desk', cost: 40, name: 'Desk plant', does: 'Shows on their desk.' },
  desk_poster: { place: 'desk', cost: 30, name: 'Reference poster', does: 'Shows on their desk.' },
};

db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;');
db.exec(`
CREATE TABLE IF NOT EXISTS employees (
  id TEXT PRIMARY KEY, name TEXT, role TEXT, status TEXT DEFAULT 'active', hired_at TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY, title TEXT, project TEXT, task_type TEXT, staff TEXT, maker TEXT,
  base INTEGER, status TEXT DEFAULT 'open', rounds INTEGER DEFAULT 0, prediction TEXT,
  created_at TEXT DEFAULT (datetime('now')), closed_at TEXT);
CREATE TABLE IF NOT EXISTS tx (
  id INTEGER PRIMARY KEY, at TEXT DEFAULT (datetime('now')), employee TEXT, amount INTEGER,
  kind TEXT, order_id INTEGER, note TEXT);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY, at TEXT DEFAULT (datetime('now')), type TEXT, employee TEXT, order_id INTEGER, data TEXT);
CREATE TABLE IF NOT EXISTS outcomes (
  id INTEGER PRIMARY KEY, at TEXT DEFAULT (datetime('now')), employee TEXT, task_type TEXT, order_id INTEGER, accepted INTEGER);
CREATE TABLE IF NOT EXISTS purchases (
  id INTEGER PRIMARY KEY, at TEXT DEFAULT (datetime('now')), employee TEXT, item TEXT, cost INTEGER,
  order_id INTEGER, rule TEXT, applied INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, employee TEXT, order_id INTEGER, runtime TEXT DEFAULT 'claude', parent TEXT, cwd TEXT, transcript TEXT,
  status TEXT DEFAULT 'running', tool TEXT, tool_input TEXT, tool_at TEXT, tools INTEGER DEFAULT 0,
  started_at TEXT DEFAULT (datetime('now')), last_at TEXT DEFAULT (datetime('now')), ended_at TEXT,
  tokens_in INTEGER DEFAULT 0, tokens_out INTEGER DEFAULT 0, cache_read INTEGER DEFAULT 0, cache_write INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS shells (
  id TEXT PRIMARY KEY, session_id TEXT, employee TEXT, order_id INTEGER, command TEXT,
  started_at TEXT DEFAULT (datetime('now')), ended_at TEXT, status TEXT DEFAULT 'running', exit_code INTEGER);
CREATE TABLE IF NOT EXISTS approvals (
  id INTEGER PRIMARY KEY, session_id TEXT, employee TEXT, tool TEXT, input TEXT, status TEXT DEFAULT 'pending',
  at TEXT DEFAULT (datetime('now')), decided_at TEXT, note TEXT);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY, employee TEXT, text TEXT, at TEXT DEFAULT (datetime('now')), delivered_at TEXT, session_id TEXT);
CREATE TABLE IF NOT EXISTS handoffs (
  id INTEGER PRIMARY KEY, order_id INTEGER, employee TEXT, at TEXT DEFAULT (datetime('now')), claims TEXT,
  audited INTEGER DEFAULT 0, false_claims INTEGER);
CREATE TABLE IF NOT EXISTS waits (
  id INTEGER PRIMARY KEY, session_id TEXT, employee TEXT, order_id INTEGER, kind TEXT, what TEXT,
  started_at TEXT, ended_at TEXT);
CREATE INDEX IF NOT EXISTS waits_started ON waits(started_at);
CREATE TRIGGER IF NOT EXISTS tx_no_update BEFORE UPDATE ON tx BEGIN SELECT RAISE(ABORT, 'tx is append-only'); END;
CREATE TRIGGER IF NOT EXISTS tx_no_delete BEFORE DELETE ON tx BEGIN SELECT RAISE(ABORT, 'tx is append-only'); END;
`);
for (const sql of [
  'ALTER TABLE orders ADD COLUMN said TEXT', 'ALTER TABLE orders ADD COLUMN imported INTEGER DEFAULT 0',
  'ALTER TABLE orders ADD COLUMN source TEXT', 'ALTER TABLE orders ADD COLUMN verdict TEXT',
  'ALTER TABLE outcomes ADD COLUMN imported INTEGER DEFAULT 0',
  'ALTER TABLE sessions ADD COLUMN tx_offset INTEGER DEFAULT 0', 'ALTER TABLE sessions ADD COLUMN last_tool TEXT', 'ALTER TABLE sessions ADD COLUMN last_ms INTEGER', 'ALTER TABLE sessions ADD COLUMN agent_type TEXT', 'ALTER TABLE sessions ADD COLUMN org TEXT',
  'ALTER TABLE orders ADD COLUMN size TEXT', 'ALTER TABLE orders ADD COLUMN done_def TEXT',
  'ALTER TABLE orders ADD COLUMN checks TEXT', 'ALTER TABLE orders ADD COLUMN budget INTEGER',
  'ALTER TABLE sessions ADD COLUMN seen INTEGER',
]) { try { db.exec(sql); } catch { /* column exists */ } }

const one = (sql, ...a) => db.prepare(sql).get(...a);
const all = (sql, ...a) => db.prepare(sql).all(...a);
const run = (sql, ...a) => db.prepare(sql).run(...a);
// Waits on the founder before the waits table existed: office approvals with a real answer time.
if (!one("SELECT id FROM waits LIMIT 1")) run(`INSERT INTO waits (session_id, employee, order_id, kind, what, started_at, ended_at)
  SELECT a.session_id, a.employee, s.order_id, 'permission', a.tool, a.at, a.decided_at FROM approvals a LEFT JOIN sessions s ON s.id = a.session_id
  WHERE a.decided_at IS NOT NULL AND a.status IN ('allow','deny','answered_elsewhere') ORDER BY a.id`);

function event(type, employee = null, order = null, data = {}, at = null) {
  if (at) run('INSERT INTO events (at, type, employee, order_id, data) VALUES (?,?,?,?,?)', at, type, employee, order, JSON.stringify(data));
  else run('INSERT INTO events (type, employee, order_id, data) VALUES (?,?,?,?)', type, employee, order, JSON.stringify(data));
}
function balance(emp) {
  return one('SELECT COALESCE(SUM(amount),0) AS b FROM tx WHERE employee=?', emp).b;
}
function mustEmployee(emp) {
  const e = one('SELECT * FROM employees WHERE id=?', emp);
  if (!e) throw new Error(`no employee '${emp}'`);
  return e;
}
// Moves coins; balances never go below zero (a fine is capped at what the employee holds).
function pay(emp, amount, kind, order = null, note = '', at = null) {
  mustEmployee(emp);
  let amt = Math.round(amount);
  if (amt < 0) amt = -Math.min(-amt, balance(emp));
  if (at) run('INSERT INTO tx (at, employee, amount, kind, order_id, note) VALUES (?,?,?,?,?,?)', at, emp, amt, kind, order, note);
  else run('INSERT INTO tx (employee, amount, kind, order_id, note) VALUES (?,?,?,?,?)', emp, amt, kind, order, note);
  event(amt >= 0 ? 'coins_in' : 'coins_out', emp, order, { amount: amt, kind, note, imported: !!at }, at);
  checkProbation(emp);
  return amt;
}
// Probation counts only work done inside the company, not imported history.
function streakOfRejections(emp) {
  const last = all('SELECT accepted FROM outcomes WHERE employee=? AND imported=0 ORDER BY id DESC LIMIT 3', emp);
  return last.length === 3 && last.every(r => r.accepted === 0);
}
function checkProbation(emp) {
  const e = mustEmployee(emp);
  if (e.status === 'active' && (balance(emp) === 0 || streakOfRejections(emp))) {
    run("UPDATE employees SET status='probation' WHERE id=?", emp);
    event('probation', emp, null, { reason: balance(emp) === 0 ? 'zero coins' : '3 rejections in a row' });
  }
}
// Trust per task type: last 10 outcomes (imported history included), shrunk toward 50% with prior weight 5.
function trust(emp, taskType) {
  const rows = all('SELECT accepted FROM outcomes WHERE employee=? AND task_type=? ORDER BY id DESC LIMIT 10', emp, taskType);
  const acc = rows.filter(r => r.accepted).length;
  const t = (acc + 2.5) / (rows.length + 5);
  const lastRejected = rows.length > 0 && rows[0].accepted === 0;
  const review = lastRejected || t < 0.7 ? 'all' : t < 0.9 ? 'half' : '1 in 5';
  return { trust: Math.round(t * 100), orders: rows.length, founder_reviews: review };
}
function buy(emp, item, { order = null, rule = 'manual', at = null } = {}) {
  const it = ITEMS[item];
  if (!it) throw new Error(`items: ${Object.keys(ITEMS).join(', ')}`);
  if (balance(emp) < it.cost) return null;
  if (at) run('INSERT INTO purchases (at, employee, item, cost, order_id, rule) VALUES (?,?,?,?,?,?)', at, emp, item, it.cost, order, rule);
  else run('INSERT INTO purchases (employee, item, cost, order_id, rule) VALUES (?,?,?,?,?)', emp, item, it.cost, order, rule);
  pay(emp, -it.cost, 'purchase', order, `${it.name} (${rule})`, at);
  event('purchase', emp, order, { item, name: it.name, place: it.place, cost: it.cost, rule }, at);
  return { item, cost: it.cost };
}
// Every verdict with founder words becomes a lesson in the maker's memory file (read on their next run).
function remember(emp, line) {
  if (!MEMORY_WRITES) return false;
  const p = join(ROOT, 'employees', emp, 'memory.md');
  if (!existsSync(p)) return false;
  if (readFileSync(p, 'utf8').includes(line)) return false;
  appendFileSync(p, `\n${line}`);
  try { buildAgents([emp], true); } catch { /* agent file rebuild is best effort */ }
  return true;
}
const pickBy = (arr, seed) => arr[Math.abs([...String(seed)].reduce((a, c) => a * 31 + c.charCodeAt(0), 7)) % arr.length];

function parse(argv) {
  const pos = [], opt = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const k = argv[i].slice(2);
      opt[k] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
    } else pos.push(argv[i]);
  }
  return { pos, opt };
}

export const commands = {
  // Record the Claude app's usage card (Atlas reads it with the app's get_usage tool): the office cannot read it itself.
  // usage --five 27 --five-reset 2026-12-16T19:19:59Z --week 93 --week-reset 2026-12-17T21:59:59Z
  usage({ opt }) {
    const utc = s => s ? new Date(s).toISOString().replace('T', ' ').slice(0, 19) : null;
    const win = (p, r) => p == null || p === true ? null : { pct: Number(p), resets_at: utc(r) };
    const five = win(opt.five, opt['five-reset']), week = win(opt.week, opt['week-reset']);
    if (!five && !week) throw new Error('usage: usage --five <pct> --five-reset <iso> --week <pct> --week-reset <iso>');
    for (const w of [five, week]) if (w && (Number.isNaN(w.pct) || w.pct < 0 || w.pct > 100)) throw new Error('percent must be 0-100');
    const s = saveUsageReading({ five, week, source: 'claude-app' });
    return { saved: LIMITS_FILE.replace(ROOT, '.'), at: s.at, five_hour: five, seven_day: week };
  },
  // Hire everyone who has a charter and is not hired yet.
  init() {
    const dir = join(ROOT, 'employees');
    for (const id of readdirSync(dir)) {
      const fm = readFileSync(join(dir, id, 'charter.md'), 'utf8').split('---')[1] || '';
      const get = k => (fm.match(new RegExp(`^${k}:\\s*(.+)$`, 'm')) || [])[1]?.trim();
      if (one('SELECT id FROM employees WHERE id=?', id)) continue;
      run('INSERT INTO employees (id, name, role) VALUES (?,?,?)', id, get('name') || id, get('role') || '');
      event('hired', id);
      pay(id, START_COINS, 'signing', null, 'signing coins');
    }
    return commands.status();
  },

  // --queued: assigned from the office, waits until Atlas starts it in a Claude Code session.
  order({ pos, opt }) {
    const title = pos.join(' ');
    if (!title || !opt.project || !opt.type || !opt.staff) throw new Error('usage: order <title> --project p --type t --staff a,b [--maker a] [--base 100] [--queued]');
    let staff = String(opt.staff).split(',').map(s => s.trim()).filter(Boolean);
    staff.forEach(mustEmployee);
    const maker = opt.maker || staff[0];
    // Size gate (benchmark 001): small work is one maker with a self-check, no critic round.
    const size = opt.size || (staff.length <= 1 ? 'small' : 'large');
    if (size === 'small') staff = staff.filter(s => s !== 'vex' || s === maker);
    const status = opt.queued ? 'queued' : 'working';
    const r = run('INSERT INTO orders (title, project, task_type, staff, maker, base, status, size, done_def, checks, budget) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
      title, opt.project, opt.type, staff.join(','), maker, Number(opt.base || 100), status, size, opt.done || null, opt.checks || null, opt.budget ? Number(opt.budget) : null);
    const id = Number(r.lastInsertRowid);
    event('order_opened', maker, id, { title, project: opt.project, staff, status });
    // Rule: an employee who is still unproven on this task type buys an extra knowledge shelf if they can afford it.
    const bought = [];
    for (const s of staff) {
      if (trust(s, opt.type).trust < 60 && balance(s) >= 125) { const b = buy(s, 'knowledge_pack', { order: id, rule: 'unproven on this task type' }); if (b) bought.push({ by: s, ...b }); }
    }
    return { order: id, title, staff, maker, status, size, contract: { done: opt.done || null, checks: opt.checks || null, budget: opt.budget ? Number(opt.budget) : null }, escrow: Number(opt.base || 100), maker_trust: trust(maker, opt.type), purchases: bought };
  },

  // Atlas starts a queued order when a Claude Code session picks it up.
  start({ pos }) {
    const id = Number(pos[0]);
    const o = one('SELECT * FROM orders WHERE id=?', id);
    if (!o) throw new Error(`no order ${id}`);
    run("UPDATE orders SET status='working' WHERE id=?", id);
    event('order_started', o.maker, id, { title: o.title });
    return { order: id, status: 'working', extras: all('SELECT item FROM purchases WHERE order_id=? AND applied=0', id).map(p => p.item) };
  },

  // Vex writes its prediction before the founder decides.
  predict({ pos }) {
    const [id, guess] = pos;
    if (!['accept', 'reject'].includes(guess)) throw new Error('usage: predict <order> accept|reject');
    const po = one('SELECT status FROM orders WHERE id=?', Number(id));
    if (!po) throw new Error(`no order ${id}`);
    if (!['review', 'founder'].includes(po.status)) throw new Error(`order ${id} is '${po.status}': predict only after the maker's handoff is in review`);
    run('UPDATE orders SET prediction=?, status=? WHERE id=?', guess, 'founder', Number(id));
    event('prediction', 'vex', Number(id), { guess });
    return { order: Number(id), prediction: guess };
  },

  // Founder verdict. accept releases escrow; reject forfeits it. Founder words go into the maker's memory.
  verdict({ pos, opt }) {
    const [id, v] = pos;
    const o = one('SELECT * FROM orders WHERE id=?', Number(id));
    if (!o) throw new Error(`no order ${id}`);
    if (o.status === 'closed') throw new Error(`order ${id} is already closed`);
    if (o.status === 'submitted') throw new Error(`order ${id} is handed off but work is still running; it moves to review when that stops`);
    if (!['review', 'founder'].includes(o.status)) throw new Error(`order ${id} is '${o.status}': no verdict until the maker submits a handoff (ledger submit)`);
    const busy = activeWork(o.id);
    if (busy.busy) throw new Error(`order ${id} still has work running (${busy.sessions.map(x => x.employee + ' ' + x.status).concat(busy.shells.map(x => x.employee + ' shell: ' + x.command)).join('; ')}). Verdict waits until it stops.`);
    if (!['accept', 'reject'].includes(v)) throw new Error('usage: verdict <order> accept|reject [--quality 0.8-1.2] [--said "..."]');
    const accepted = v === 'accept';
    // check for a repeat BEFORE this verdict's own words are written to memory, or it would match itself
    const repeated = !accepted && opt.said ? findRepeat(opt.said, o.maker, o.project) : null;
    const rounds = o.rounds + 1;
    run('INSERT INTO outcomes (employee, task_type, order_id, accepted) VALUES (?,?,?,?)', o.maker, o.task_type, o.id, accepted ? 1 : 0);
    const out = { order: o.id, verdict: v, maker: o.maker };
    if (accepted) {
      const q = Math.min(1.2, Math.max(0.8, Number(opt.quality || 1)));
      // --split mira:30,zoya:70 = contribution shares (Vex's leave-one-out estimate). Default: all to maker.
      const shares = opt.split ? String(opt.split).split(',').map(x => x.split(':')) : [[o.maker, 100]];
      const total = shares.reduce((a, [, w]) => a + Number(w), 0);
      if (!(total > 0)) throw new Error('--split weights must be positive numbers');
      out.paid = {};
      for (const [emp, w] of shares) {
        const share = Number(w) / total;
        out.paid[emp] = pay(emp, o.base * q * share, 'escrow', o.id, `accepted x${q}, share ${Math.round(share * 100)}%`);
        if (rounds === 1) pay(emp, o.base * FIRST_PASS * share, 'first_pass', o.id, 'accepted first pass');
      }
      if (rounds === 1) out.first_pass = true;
      run("UPDATE orders SET status='closed', verdict='accept', rounds=?, said=?, closed_at=datetime('now') WHERE id=?", rounds, opt.said || o.said, o.id);
      buy(o.maker, pickBy(['coffee', 'chai', 'snack'], o.id), { order: o.id, rule: 'celebrates an accepted order' });
      if (balance(o.maker) >= 300 && !one("SELECT id FROM purchases WHERE employee=? AND item='desk_plant'", o.maker)) buy(o.maker, 'desk_plant', { rule: 'first time over 300 CR' });
    } else {
      out.paid = 0;
      const next = rounds >= 2 ? 'transfer' : 'revision';
      run('UPDATE orders SET status=?, verdict=?, rounds=?, said=? WHERE id=?', next, 'reject', rounds, opt.said || o.said, o.id);
      out.next = next;
      buy(o.maker, 'energy', { order: o.id, rule: 'after a rejection' });
      checkProbation(o.maker);
    }
    if (o.prediction) {
      out.prediction_correct = o.prediction === v;
      event('prediction_scored', 'vex', o.id, { correct: out.prediction_correct });
      if (o.prediction === 'accept' && !accepted) out.critic_fine = pay('vex', -FINES.critic_miss, 'critic_miss', o.id, 'passed work the founder rejected');
      run('UPDATE orders SET prediction=NULL WHERE id=?', o.id); // each prediction is scored once
    }
    event(accepted ? 'accepted' : 'rejected', o.maker, o.id, { said: opt.said || null, title: o.title });
    if (opt.said) {
      const line = `- ${new Date().toISOString().slice(0, 10)} · order #${o.id} (${o.project}, ${o.task_type}) · ${accepted ? 'ACCEPTED' : 'REJECTED'}: "${opt.said}"`;
      if (remember(o.maker, line)) {
        event('memory_updated', o.maker, o.id, { lesson: opt.said, verdict: v });
        out.memory = `added to employees/${o.maker}/memory.md`;
      } else out.memory = MEMORY_WRITES ? 'already in memory' : 'test company: memory files untouched';
    }
    if (repeated) {
      const r = repeated;
      {
        out.repeat = { matched: r.src, overlap: r.score, words: r.words };
        out.repeat_fine = pay(o.maker, -FINES.repeat, 'repeat', o.id, `founder repeated ${r.src}`);
        event('founder_repeat', o.maker, o.id, { what: opt.said, matched: r.src, overlap: r.score });
      }
    }
    out.tokens = orderTokens(o.id);
    return out;
  },

  // Maker hands off. Every claim needs evidence the ledger can resolve; otherwise the handoff is refused.
  // --claims path/to/claims.json  ([{ "claim": "...", "evidence": "world/public/office.js:842" }, ...])
  submit({ pos, opt }) {
    const o = one('SELECT * FROM orders WHERE id=?', Number(pos[0]));
    if (!o) throw new Error(`no order ${pos[0]}`);
    if (!['working', 'revision', 'submitted'].includes(o.status)) throw new Error(`order ${o.id} is '${o.status}', not open for a handoff`);
    if (!opt.claims) throw new Error('usage: submit <order> --claims claims.json [--root <project dir>] [--by <employee>]');
    const claims = JSON.parse(readFileSync(String(opt.claims), 'utf8'));
    if (!Array.isArray(claims) || !claims.length) throw new Error('claims must be a non-empty JSON array of {claim, evidence}');
    const bad = claims.map((c, i) => ({ i: i + 1, claim: c.claim, problem: c.claim ? checkEvidence(c.evidence, opt.root) : 'empty claim' })).filter(x => x.problem);
    if (bad.length) {
      event('handoff_refused', opt.by || o.maker, o.id, { unsupported: bad.length, of: claims.length });
      throw new Error(`handoff refused: ${bad.length} of ${claims.length} claims lack evidence:\n${bad.map(b => `  ${b.i}. ${b.claim} → ${b.problem}`).join('\n')}`);
    }
    run('INSERT INTO handoffs (order_id, employee, claims) VALUES (?,?,?)', o.id, opt.by || o.maker, JSON.stringify(claims));
    const busy = activeWork(o.id);
    // Still running (the maker's own session is usually still open)? Then 'submitted'; it moves to review when work stops.
    const next = busy.busy ? 'submitted' : (o.size === 'small' ? 'founder' : 'review');
    run('UPDATE orders SET status=? WHERE id=?', next, o.id);
    event('handoff', opt.by || o.maker, o.id, { claims: claims.length, status: next });
    return { order: o.id, status: next, claims: claims.length, tokens: orderTokens(o.id), budget: o.budget };
  },

  // A reviewer (Vex, or a blind judge) checked the claims: how many were false?
  audit({ pos, opt }) {
    const o = one('SELECT * FROM orders WHERE id=?', Number(pos[0]));
    if (!o) throw new Error(`no order ${pos[0]}`);
    const h = one('SELECT * FROM handoffs WHERE order_id=? ORDER BY id DESC LIMIT 1', o.id);
    const n = Number(opt.false ?? NaN);
    if (Number.isNaN(n)) throw new Error('usage: audit <order> --false <n> [--of <claims>] [--note "..."]');
    if (h) run('UPDATE handoffs SET audited=1, false_claims=? WHERE id=?', n, h.id);
    else run('INSERT INTO handoffs (order_id, employee, claims, audited, false_claims) VALUES (?,?,?,1,?)', o.id, o.maker, JSON.stringify(new Array(Number(opt.of || 0)).fill({ claim: '(pre-handoff era)', evidence: '' })), n);
    event('claims_audited', o.maker, o.id, { false: n, of: h ? JSON.parse(h.claims).length : Number(opt.of || 0), note: opt.note || null });
    return { order: o.id, false_claims: n };
  },

  // Is any work running anywhere? Moves 'submitted' orders to review once their work stops.
  settle() {
    const moved = [];
    for (const o of all("SELECT id, size FROM orders WHERE status='submitted'")) {
      if (!activeWork(o.id).busy) { const next = o.size === 'small' ? 'founder' : 'review'; run('UPDATE orders SET status=? WHERE id=?', next, o.id); event('review_ready', null, o.id, { status: next }); moved.push(o.id); }
    }
    return { moved };
  },

  // The two numbers the founder cares about, plus cost. Plain SQL, no model calls.
  scoreboard() {
    const wk = "datetime('now','-7 days')";
    const h = one(`SELECT COUNT(*) AS handoffs, COALESCE(SUM(json_array_length(claims)),0) AS claims, COALESCE(SUM(audited),0) AS audited, COALESCE(SUM(false_claims),0) AS false_claims FROM handoffs WHERE at >= ${wk}`);
    const refused = one(`SELECT COUNT(*) AS n, COALESCE(SUM(json_extract(data,'$.unsupported')),0) AS claims FROM events WHERE type='handoff_refused' AND at >= ${wk}`);
    const acc = all(`SELECT id FROM orders WHERE verdict='accept' AND imported=0 AND closed_at >= ${wk}`).map(r => r.id);
    const tok = acc.map(orderTokens).reduce((a, t) => a + t.fresh, 0);
    const over = all('SELECT id, budget FROM orders WHERE budget IS NOT NULL AND status NOT IN (\'closed\',\'unrated\')').map(o => ({ id: o.id, budget: o.budget, used: orderTokens(o.id).fresh })).filter(o => o.used > o.budget);
    return {
      week: { hallucinations: { false_claims: h.false_claims, audited_handoffs: h.audited, handoffs: h.handoffs, claims: h.claims, unsupported_claims_refused: refused.claims },
        re_explanations: repeatsThisWeek(),
        tokens_per_accepted_order: acc.length ? Math.round(tok / acc.length) : null, accepted_orders: acc.length },
      over_budget: over,
      live: all("SELECT id, employee, order_id, status, tool, tool_at, last_at FROM sessions WHERE status IN ('running','needs_you','shell','idle') ORDER BY last_at DESC"),
    };
  },

  // Reassign a failed order with its failure notes.
  transfer({ pos }) {
    const [id, to] = pos;
    mustEmployee(to);
    run("UPDATE orders SET maker=?, status='working', rounds=0 WHERE id=?", to, Number(id));
    event('transferred', to, Number(id));
    return { order: Number(id), now_with: to };
  },

  fine({ pos, opt }) {
    const [emp, code] = pos;
    if (!FINES[code]) throw new Error(`fine codes: ${Object.keys(FINES).join(', ')}`);
    return { employee: emp, fined: pay(emp, -FINES[code], code, opt.order ? Number(opt.order) : null, opt.note || ''), balance: balance(emp) };
  },

  reward({ pos, opt }) {
    const [emp, code, amount] = pos;
    const amt = code === 'recognition' ? Number(amount) : REWARDS[code];
    if (!amt) throw new Error(`reward codes: ${Object.keys(REWARDS).join(', ')}, recognition <amount>`);
    return { employee: emp, paid: pay(emp, amt, code, opt.order ? Number(opt.order) : null, opt.note || ''), balance: balance(emp) };
  },

  buy({ pos, opt }) {
    const [emp, item] = pos;
    mustEmployee(emp);
    const b = buy(emp, item, { order: opt.order ? Number(opt.order) : null, rule: 'manual' });
    if (!b) throw new Error(`${emp} cannot afford ${item}`);
    return { employee: emp, ...b, balance: balance(emp) };
  },

  // The founder had to repeat something the company should have known.
  repeat({ pos }) {
    const [emp, ...what] = pos;
    const fined = pay(emp, -FINES.repeat, 'repeat', null, what.join(' '));
    event('founder_repeat', emp, null, { what: what.join(' ') });
    return { employee: emp, fined, repeats_this_week: repeatsThisWeek() };
  },

  // Matching Taste Ledger entries for a project (and optional domain).
  taste({ pos }) {
    const [project, domain] = pos;
    const { entries } = JSON.parse(readFileSync(join(ROOT, 'ledger', 'taste.json'), 'utf8'));
    return entries.filter(e => {
      const projectHit = e.project === project || e.project === '*' || e.scope === 'company' ||
        (e.scope === 'brand' && project?.startsWith(e.project));
      const alwaysApplies = ['company', 'brand'].includes(e.scope) || ['process', 'facts'].includes(e.domain);
      return projectHit && (!domain || e.domain === domain || alwaysApplies);
    }).map(e => ({ id: e.id, verdict: e.verdict, said: e.said, avoid: e.avoid, prefer: e.prefer, scope: e.scope }));
  },

  // Rank candidates for a task type: trust first, then fewer open orders. Probation goes last.
  route({ pos }) {
    const [taskType, ...ids] = pos;
    if (!taskType || !ids.length) throw new Error('usage: route <task-type> <employee ids...>');
    return ids.map(id => {
      const e = mustEmployee(id);
      const load = one("SELECT COUNT(*) AS n FROM orders WHERE status NOT IN ('closed','unrated') AND (',' || staff || ',') LIKE ?", `%,${id},%`).n;
      const t = trust(id, taskType);
      const score = t.trust - 10 * load - (e.status === 'probation' ? 100 : 0);
      return { id, trust: t.trust, open_orders: load, status: e.status, score };
    }).sort((a, b) => b.score - a.score);
  },

  orders() {
    return all("SELECT id, title, project, task_type, staff, maker, base, status, rounds, prediction, created_at FROM orders WHERE status NOT IN ('closed','unrated') AND imported=0 ORDER BY id")
      .map(o => ({ ...o, staff: o.staff.split(','), extras: all('SELECT employee, item FROM purchases WHERE order_id=?', o.id) }));
  },

  history({ opt }) {
    return all(`SELECT id, title, project, task_type, maker, status, verdict, said, imported, source, created_at, closed_at FROM orders
      WHERE status IN ('closed','unrated','transfer','revision') OR imported=1 ORDER BY COALESCE(closed_at, created_at) DESC LIMIT ?`, Number(opt?.limit || 60));
  },

  tx({ opt }) {
    return all('SELECT * FROM tx ORDER BY id DESC LIMIT ?', Number(opt?.limit || 40));
  },

  purchases({ opt }) {
    return all('SELECT * FROM purchases ORDER BY id DESC LIMIT ?', Number(opt?.limit || 40)).map(p => ({ ...p, name: ITEMS[p.item]?.name, place: ITEMS[p.item]?.place }));
  },

  items() { return ITEMS; },

  status() {
    const emps = all('SELECT * FROM employees ORDER BY id').map(e => {
      const types = all('SELECT DISTINCT task_type FROM outcomes WHERE employee=?', e.id).map(r => r.task_type);
      const o = one(`SELECT SUM(accepted) AS acc, COUNT(*) AS n, SUM(imported) AS imp FROM outcomes WHERE employee=?`, e.id);
      const unrated = one("SELECT COUNT(*) AS n FROM orders WHERE maker=? AND status='unrated'", e.id).n;
      return { id: e.id, name: e.name, role: e.role, status: e.status, coins: balance(e.id), hired_at: e.hired_at,
        record: { accepted: o.acc || 0, rejected: (o.n || 0) - (o.acc || 0), imported: o.imp || 0, unrated },
        trust: Object.fromEntries(types.map(t => [t, trust(e.id, t)])),
        bought: all('SELECT item, COUNT(*) AS n FROM purchases WHERE employee=? GROUP BY item', e.id) };
    });
    const preds = all("SELECT data FROM events WHERE type='prediction_scored'").map(r => JSON.parse(r.data).correct);
    const base = one('SELECT SUM(accepted) AS acc, COUNT(*) AS n FROM outcomes WHERE imported=1');
    return {
      employees: emps,
      open_orders: all("SELECT id, title, maker, status FROM orders WHERE status NOT IN ('closed','unrated') AND imported=0"),
      repeats_this_week: repeatsThisWeek(),
      taste_accuracy: preds.length ? `${Math.round(100 * preds.filter(Boolean).length / preds.length)}% of ${preds.length}` : 'no predictions yet',
      baseline: { rated: base.n || 0, accepted: base.acc || 0, unrated: one("SELECT COUNT(*) AS n FROM orders WHERE status='unrated'").n },
    };
  },

  // Event feed for the pixel office (everything it shows comes from here).
  events({ opt }) {
    return all('SELECT * FROM events WHERE id > ? ORDER BY id', Number(opt.since || 0))
      .map(e => ({ ...e, data: JSON.parse(e.data) }));
  },

  hall() {
    return {
      top_earners: all(`SELECT employee, SUM(amount) AS earned FROM tx WHERE amount > 0 AND kind != 'signing'
        GROUP BY employee ORDER BY earned DESC LIMIT 3`),
      first_pass_wins: all(`SELECT employee, COUNT(*) AS n FROM tx WHERE kind='first_pass' GROUP BY employee ORDER BY n DESC`),
      best_work: all(`SELECT id, title, maker, said, closed_at FROM orders WHERE verdict='accept' ORDER BY closed_at DESC LIMIT 6`),
    };
  },

  // What two employees say when they meet: real lessons from memory files and the ledger, no model call.
  chatter({ pos }) {
    const [a, b] = pos;
    const A = mustEmployee(a), B = mustEmployee(b);
    const mem = id => { const p = join(ROOT, 'employees', id, 'memory.md'); return existsSync(p) ? readFileSync(p, 'utf8').split('\n').filter(l => l.startsWith('- ')) : []; };
    const lessons = mem(a);
    const recent = one("SELECT title, verdict, said FROM orders WHERE maker=? AND said IS NOT NULL ORDER BY COALESCE(closed_at, created_at) DESC LIMIT 1", a);
    const bought = one('SELECT item FROM purchases WHERE employee=? ORDER BY id DESC LIMIT 1', a);
    const seed = Math.floor(Date.now() / 20000) + a.length * 7 + b.length;
    const options = [];
    if (lessons.length) {
      const l = pickBy(lessons, seed); const quote = (l.match(/"(.+)"/) || [])[1];
      if (quote) options.push({ a: `Founder said "${quote}". Don't repeat it.`, b: 'Noted. Checking my work against it.', source: `employees/${a}/memory.md` });
    }
    if (recent) options.push({ a: `${recent.verdict === 'accept' ? 'Got' : 'Lost'} "${recent.title}": "${recent.said}"`, b: recent.verdict === 'accept' ? 'Nice. What made it land?' : 'Ouch. Which Wall entry?', source: 'orders' });
    if (bought) options.push({ a: `Bought ${ITEMS[bought.item]?.name.toLowerCase()} with my coins.`, b: 'Worth it?', source: 'purchases' });
    const open = one("SELECT title FROM orders WHERE (',' || staff || ',') LIKE ? AND status IN ('working','revision','queued') LIMIT 1", `%,${a},%`);
    if (open) options.push({ a: `On "${open.title}" right now.`, b: `${B.name} can review if needed.`, source: 'orders' });
    if (!options.length) options.push({ a: 'No verdicts on my desk yet.', b: 'Same. Waiting for a work order.', source: 'none' });
    return { from: A.name, to: B.name, ...pickBy(options, seed) };
  },

  // Import past work from history.json: real sessions, the founder's own words, verdicts where known.
  // Unknown verdicts become 'unrated' (no coins). Idempotent by session + title.
  import({ pos }) {
    const file = pos[0] || join(ROOT, 'engine', 'history.json');
    const rows = JSON.parse(readFileSync(file, 'utf8'));
    let added = 0;
    for (const h of rows) {
      if (one('SELECT id FROM orders WHERE source=? AND title=?', h.session, h.title)) continue;
      mustEmployee(h.maker);
      const at = `${h.date} 12:00:00`;
      const status = h.verdict === 'accept' ? 'closed' : h.verdict === 'reject' ? 'rejected' : 'unrated';
      const r = run(`INSERT INTO orders (title, project, task_type, staff, maker, base, status, rounds, created_at, closed_at, said, imported, source, verdict)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,1,?,?)`, h.title, h.project, h.type, (h.staff || [h.maker]).join(','), h.maker, 100, status, 1, at, at, h.said || null, h.session, h.verdict);
      const id = Number(r.lastInsertRowid);
      event('order_opened', h.maker, id, { title: h.title, project: h.project, staff: h.staff || [h.maker], imported: true }, at);
      if (h.verdict === 'accept' || h.verdict === 'reject') {
        run('INSERT INTO outcomes (at, employee, task_type, order_id, accepted, imported) VALUES (?,?,?,?,?,1)', at, h.maker, h.type, id, h.verdict === 'accept' ? 1 : 0);
        event(h.verdict === 'accept' ? 'accepted' : 'rejected', h.maker, id, { said: h.said, title: h.title, imported: true }, at);
      }
      if (h.verdict === 'accept') {
        pay(h.maker, 100, 'escrow', id, 'imported: accepted', at);
        pay(h.maker, 100 * FIRST_PASS, 'first_pass', id, 'imported: accepted first pass', at);
        buy(h.maker, pickBy(['coffee', 'chai', 'snack'], id), { order: id, rule: 'celebrates an accepted order', at });
      } else if (h.verdict === 'reject') {
        buy(h.maker, 'energy', { order: id, rule: 'after a rejection', at });
      }
      if (h.said && h.verdict !== 'unknown') remember(h.maker, `- ${h.date} · ${h.project} (${h.type}) · ${h.verdict === 'accept' ? 'ACCEPTED' : 'REJECTED'}${h.exact ? '' : ' (summary)'}: "${h.said}"`);
      added++;
    }
    return { imported: added, baseline: commands.status().baseline };
  },
};

// Work still running on an order: open sessions of its staff bound to it, or shells it started.
function activeWork(orderId) {
  // the founder's own front-desk conversation (no agent_type) is not work; it is where verdicts get recorded
  const sessions = all("SELECT id, employee, status FROM sessions WHERE order_id=? AND agent_type IS NOT NULL AND status IN ('running','needs_you','shell')", orderId);
  const shells = all("SELECT id, employee, command FROM shells WHERE order_id=? AND status='running'", orderId);
  return { sessions, shells, busy: sessions.length + shells.length > 0 };
}
function orderTokens(orderId) {
  const r = one('SELECT COALESCE(SUM(tokens_in + tokens_out + cache_write),0) AS fresh, COALESCE(SUM(cache_read),0) AS cached FROM sessions WHERE order_id=?', orderId);
  return { fresh: r.fresh, cached: r.cached };
}
// Evidence a claim may cite. Anything else is refused at handoff.
function checkEvidence(ev, base) {
  const e = String(ev || '').trim();
  if (!e) return 'no evidence';
  if (/^https?:\/\/\S+$/.test(e)) return null;
  if (/^(cmd|out):\s*\S/.test(e)) return null;                       // command + its output, pasted
  if (/^taste-[\w-]+$/.test(e)) {
    const { entries } = JSON.parse(readFileSync(join(ROOT, 'ledger', 'taste.json'), 'utf8'));
    return entries.some(x => x.id === e) ? null : 'unknown taste id';
  }
  const m = e.match(/^(.+?\.[\w]+)(?::(\d+)(?:-(\d+))?)?$/);
  if (!m) return 'not a file:line, URL, cmd:/out: or taste id';
  const p = /^[a-zA-Z]:[\\/]|^\//.test(m[1]) ? m[1] : join(base || ROOT, m[1]);
  if (!existsSync(p)) return 'file not found';
  if (m[2]) { const n = readFileSync(p, 'utf8').split('\n').length; if (Number(m[3] || m[2]) > n) return `file has ${n} lines`; }
  return null;
}
const STOP = new Set('this that with your from have very like dont doesnt should would need what when they them then than into also just make made same such more most much were been being about over only some there their which while'.split(' '));
const words = t => new Set(String(t).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(' ').filter(w => w.length >= 4 && !STOP.has(w)));
// Did the founder just say something the company already knew? Plain word overlap, no model call.
function findRepeat(said, maker, project) {
  const A = words(said); if (A.size < 1) return null;
  const known = [];
  try { for (const e of JSON.parse(readFileSync(join(ROOT, 'ledger', 'taste.json'), 'utf8')).entries)
    if (e.verdict !== 'accept') known.push({ src: e.id, text: [e.said, ...(e.avoid || [])].join(' ') }); } catch {}
  const mp = join(ROOT, 'employees', maker, 'memory.md');
  if (existsSync(mp)) readFileSync(mp, 'utf8').split('\n').filter(l => /REJECTED/.test(l)).forEach((l, i) => known.push({ src: `memory:${maker}#${i + 1}`, text: l }));
  // earlier rejections of this maker in the ledger itself (runs before this verdict's own event is written)
  for (const e of all("SELECT id, order_id, data FROM events WHERE type='rejected' AND employee=? ORDER BY id DESC LIMIT 200", maker)) {
    const d = JSON.parse(e.data || '{}'); if (d.said) known.push({ src: `order #${e.order_id}`, text: d.said });
  }
  let best = null;
  for (const k of known) {
    const B = words(k.text); const hit = [...A].filter(w => B.has(w));
    const score = hit.length / A.size;
    if (hit.length >= 2 && score >= 0.5 && (!best || score > best.score)) best = { ...k, score: Math.round(score * 100) / 100, words: hit };
  }
  return best;
}

// ---------- live sessions (fed by Claude Code hooks via engine/hook.mjs) ----------
const EMP_IDS = () => new Set(all('SELECT id FROM employees').map(r => r.id));
function orderFor(emp) {
  if (!emp) return null;
  const o = one(`SELECT id FROM orders WHERE status IN ('working','revision','submitted') AND imported=0 AND (maker=? OR ','||staff||',' LIKE ?) ORDER BY id DESC LIMIT 1`, emp, `%,${emp},%`);
  return o ? o.id : null;
}
// Short, human label for what a tool is touching. Never the whole input.
function toolLabel(name, input = {}) {
  const f = input.file_path || input.path || input.notebook_path;
  if (f) return `${name} ${String(f).split(/[\\/]/).pop()}`;
  if (input.command) return `${name}: ${String(input.command).replace(/\s+/g, ' ').slice(0, 48)}`;
  if (input.pattern) return `${name} "${String(input.pattern).slice(0, 30)}"`;
  if (input.url) return `${name} ${String(input.url).replace(/^https?:\/\//, '').slice(0, 40)}`;
  if (input.description) return `${name}: ${String(input.description).slice(0, 40)}`;
  return name;
}
// Add usage from the transcript since the last read (byte offset), so big transcripts stay cheap.
function readUsage(sess) {
  const p = sess.transcript; if (!p || !existsSync(p)) return;
  const fd = openSync(p, 'r');
  try {
    const size = fstatSync(fd).size; let off = sess.tx_offset || 0; if (off > size) off = 0;
    if (size - off <= 0) return;
    const buf = Buffer.alloc(Math.min(size - off, 64 * 1024 * 1024)); readSync(fd, buf, 0, buf.length, off);
    const text = buf.toString('utf8'); const end = text.lastIndexOf('\n'); if (end < 0) return;
    const seen = new Set(); let a = { i: 0, o: 0, r: 0, w: 0 }; const said = []; const notices = [];
    for (const line of text.slice(0, end).split('\n')) {
      if (!line.includes('"usage"')) continue;
      try { const j = JSON.parse(line); const m = j.message;
        // what the employee wrote to the user between tool calls: their own progress updates
        // Claude Code's own notices (usage limits, API errors) are written as model "<synthetic>": they are not the employee talking
        if (m?.role === 'assistant' && Array.isArray(m.content)) for (const c of m.content) if (c.type === 'text' && c.text?.trim()) (m.model === '<synthetic>' ? notices : said).push(c.text.trim());
        if (!m?.usage || seen.has(m.id)) continue; seen.add(m.id);
        a.i += m.usage.input_tokens || 0; a.o += m.usage.output_tokens || 0; a.r += m.usage.cache_read_input_tokens || 0; a.w += m.usage.cache_creation_input_tokens || 0; } catch {}
    }
    run('UPDATE sessions SET tokens_in=tokens_in+?, tokens_out=tokens_out+?, cache_read=cache_read+?, cache_write=cache_write+?, tx_offset=? WHERE id=?',
      a.i, a.o, a.r, a.w, off + Buffer.byteLength(text.slice(0, end + 1)), sess.id);
    for (const t of notices.slice(-2)) {
      event('sess_notice', sess.employee, sess.order_id, { session: sess.id, text: t.slice(0, 300) });
      // out of tokens: remember when Claude Code says it comes back, so the office can show the pause and how to resume
      if (/limit/i.test(t) && /reset/i.test(t) && !one("SELECT id FROM events WHERE type='usage_limit' AND data LIKE ?", `%"session":"${sess.id}"%`))
        event('usage_limit', sess.employee, sess.order_id, { session: sess.id, text: t.slice(0, 200), until: limitUntil(t) });
    }
    for (const t of said.slice(-3)) event('sess_say', sess.employee, sess.order_id, { session: sess.id, text: t.length > 600 ? t.slice(0, 600) + '…' : t });
  } finally { closeSync(fd); }
}
// "You've hit your 5-hour limit · resets 11:30pm (Asia/Kolkata)" -> next 23:30 on this machine, as UTC "YYYY-MM-DD HH:MM:SS".
function limitUntil(text, nowMs = Date.now()) {
  const m = String(text).match(/resets\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i); if (!m) return null;
  let h = Number(m[1]) % 12; if (m[3]?.toLowerCase() === 'pm') h += 12; if (!m[3]) h = Number(m[1]);
  const d = new Date(nowMs); d.setHours(h, Number(m[2] || 0), 0, 0); if (d.getTime() <= nowMs) d.setDate(d.getDate() + 1);
  return d.toISOString().replace('T', ' ').slice(0, 19);
}
// Founder DMs wait in the ledger and reach the employee's live session at its next tool call or prompt.
function deliver(sess, out, at) {
  if (!sess.employee) return;
  const msgs = all('SELECT * FROM messages WHERE employee=? AND delivered_at IS NULL ORDER BY id', sess.employee);
  if (!msgs.length) return;
  out.context = msgs.map(m => `Message from the founder (sent from the office, ${m.at} UTC): "${m.text}". Treat it as the founder's words: follow it, and say in one line what you changed because of it.`).join('\n');
  for (const m of msgs) { run('UPDATE messages SET delivered_at=?, session_id=? WHERE id=?', at, sess.id, m.id); event('dm_delivered', sess.employee, sess.order_id, { message: m.id, session: sess.id }, at); }
}
export function sendDM(employee, text) {
  const t = String(text || '').trim().slice(0, 1000);
  if (!t) throw new Error('empty message');
  if (!one('SELECT id FROM employees WHERE id=?', employee)) throw new Error('no such employee');
  const r = run('INSERT INTO messages (employee, text) VALUES (?,?)', employee, t);
  const lv = one("SELECT id FROM sessions WHERE employee=? AND status IN ('running','shell','needs_you') LIMIT 1", employee);
  event('dm_sent', employee, null, { message: Number(r.lastInsertRowid), text: t, live: !!lv });
  return { message: Number(r.lastInsertRowid), live: !!lv };
}
export function thread(employee, limit = 60) {
  const msgs = all('SELECT id, text, at, delivered_at FROM messages WHERE employee=? ORDER BY id DESC LIMIT ?', employee, limit).map(m => ({ kind: 'founder', ...m }));
  const said = all("SELECT id, at, data FROM events WHERE employee=? AND type='sess_say' ORDER BY id DESC LIMIT ?", employee, limit).map(e => ({ kind: 'employee', id: e.id, at: e.at, text: JSON.parse(e.data || '{}').text }));
  return [...msgs, ...said].sort((a, b) => String(a.at).localeCompare(String(b.at))).slice(-limit);
}
const fresh = id => { const r = one('SELECT tokens_in+tokens_out+cache_write AS t FROM sessions WHERE id=?', id); return r ? r.t : 0; };

// ---------- One account only ----------
// The company runs on the founder's own Claude account. engine/.account.json (git-ignored) pins its organization id;
// a session in this folder signed in to any other account has its prompts blocked, and the office flags it.
const ACCOUNT_FILE = process.env.COMPANY_DB ? join(dirname(process.env.COMPANY_DB), 'account.json') : join(ROOT, 'engine', '.account.json');
function pinnedAccount() { try { return JSON.parse(readFileSync(ACCOUNT_FILE, 'utf8')).accountUuid || null; } catch { return null; } }
function pinnedOrg() { try { return JSON.parse(readFileSync(ACCOUNT_FILE, 'utf8')).orgId || null; } catch { return null; } }
// Claude Code writes a "session-owner" line at the top of every transcript, before the first prompt.
function ownerOrg(path) {
  if (!path || !existsSync(path)) return null;
  const fd = openSync(path, 'r'); try { const buf = Buffer.alloc(16384); const n = readSync(fd, buf, 0, buf.length, 0);
    for (const line of buf.toString('utf8', 0, n).split('\n')) if (line.includes('"session-owner"')) { try { return JSON.parse(line).organizationUuid || null; } catch { return null; } }
  } finally { closeSync(fd); }
  return null;
}
// Exact presence: Claude Code keeps ~/.claude/sessions/<pid>.json for every open session (sessionId, status busy|idle).
// A file whose process is gone is stale. Read-only; never touches the transcripts or credentials.
// A test company (COMPANY_DB) has made-up session ids, so presence is off there unless COMPANY_PRESENCE=1.
const PRESENCE = process.env.COMPANY_PRESENCE ? process.env.COMPANY_PRESENCE === '1' : !process.env.COMPANY_DB;
const SESS_DIR = join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), 'sessions');
let presenceCache = { at: 0, map: null };
export function presence(nowMs = Date.now()) {
  if (!PRESENCE) return null;
  if (nowMs - presenceCache.at < 2000) return presenceCache.map;
  let map = null;
  try {
    map = new Map();
    for (const f of readdirSync(SESS_DIR)) if (f.endsWith('.json')) try {
      const j = JSON.parse(readFileSync(join(SESS_DIR, f), 'utf8'));
      if (!j.sessionId) continue;
      let alive = true; try { process.kill(Number(j.pid), 0); } catch (e) { alive = e.code === 'EPERM'; }
      if (alive) map.set(j.sessionId, { status: j.status || 'idle', at: j.statusUpdatedAt || j.updatedAt || null, pid: j.pid });
    } catch { /* half-written file: skip this round */ }
  } catch { map = null; /* no sessions folder: older Claude Code, fall back to silence rules */ }
  presenceCache = { at: nowMs, map };
  return map;
}
// The session a presence file speaks for: the main session, or a subagent's parent.
const rootId = s => s.parent || String(s.id).split(':')[0];
const SHELL_TOOL = /^(Bash|PowerShell)\b/;
function openWait(sess, kind, what, at) {
  if (one('SELECT id FROM waits WHERE session_id=? AND ended_at IS NULL', sess.id)) return;
  run('INSERT INTO waits (session_id, employee, order_id, kind, what, started_at) VALUES (?,?,?,?,?,?)', sess.id, sess.employee, sess.order_id, kind, what, at);
}
const closeWaits = (sessionId, at) => run('UPDATE waits SET ended_at=? WHERE session_id=? AND ended_at IS NULL', at, sessionId);
export function sessionHook(h, at = new Date().toISOString().replace('T', ' ').slice(0, 23)) {
  const ev = h.hook_event_name; if (!ev || !h.session_id) return {};
  const sub = h.agent_id ? `${h.session_id}:${h.agent_id}` : null;
  const id = sub || h.session_id;
  const type = h.agent_type || null;
  const emp = type ? (EMP_IDS().has(type) ? type : null) : 'atlas'; // main thread in this repo is the front desk (Atlas)
  let sess = one('SELECT * FROM sessions WHERE id=?', id);
  if (!sess) {
    const transcript = sub ? join(String(h.transcript_path || '').replace(/\.jsonl$/, ''), 'subagents', `agent-${h.agent_id}.jsonl`) : h.transcript_path;
    // a subagent works on its parent's order when it is on that order's staff; otherwise its own latest open order
    const par = sub ? one('SELECT order_id FROM sessions WHERE id=?', h.session_id) : null;
    const parOrder = par?.order_id && emp ? one("SELECT id FROM orders WHERE id=? AND (maker=? OR ','||staff||',' LIKE ?)", par.order_id, emp, `%,${emp},%`) : null;
    const oid = type ? (parOrder?.id ?? orderFor(emp)) : null;
    run('INSERT INTO sessions (id, employee, order_id, parent, cwd, transcript, status, agent_type, started_at, last_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      id, emp, oid, sub ? h.session_id : null, h.cwd || null, transcript || null, ev === 'SessionStart' ? 'idle' : 'running', type, at, at);
    event('sess_started', emp, oid, { session: id, agent_type: type, runtime: 'claude' }, at);
    sess = one('SELECT * FROM sessions WHERE id=?', id);
  }
  if (!sess.org) { const org = ownerOrg(h.transcript_path); if (org) { run('UPDATE sessions SET org=? WHERE id=?', org, id); sess.org = org; } }
  const pin = pinnedOrg(), foreign = !!(pin && sess.org && sess.org !== pin);
  if (foreign && !one("SELECT id FROM events WHERE type='sess_foreign' AND data LIKE ?", `%"session":"${id}"%`)) event('sess_foreign', sess.employee, null, { session: id }, at);
  const set = (fields) => { const k = Object.keys(fields); run(`UPDATE sessions SET ${k.map(x => x + '=?').join(', ')}, last_at=? WHERE id=?`, ...k.map(x => fields[x]), at, id); };
  const out = {};
  // the founder answered (in the office or the terminal): the session moved again, so its wait is over
  if (!['PermissionRequest', 'Notification'].includes(ev)) closeWaits(id, at);
  if (ev === 'SessionEnd') run("UPDATE waits SET ended_at=? WHERE session_id IN (SELECT id FROM sessions WHERE parent=?) AND ended_at IS NULL", at, id);
  switch (ev) {
    case 'UserPromptSubmit': {
      if (foreign) { out.block = "The Company runs only on the Claude account it is pinned to (engine/.account.json). This session is signed in to a different account. Run `claude auth login` with the founder's account, then try again."; break; }
      // the founder's own conversation belongs to an order only when the prompt names one ("start #53", "#53")
      const m = !type && String(h.prompt || '').match(/(?:#|\bstart\s+#?)(\d{1,6})\b/i);
      const named = m && one("SELECT id FROM orders WHERE id=? AND imported=0", Number(m[1]));
      if (named && sess.order_id !== named.id) { set({ status: 'running', order_id: named.id }); sess.order_id = named.id; }
      else set({ status: 'running' });
      deliver(sess, out, at); break;
    }
    case 'SubagentStart': set({ status: 'running' }); break;
    // hooks run async, so a fast tool's Post can land before its Pre: never let a stale Pre overwrite newer state
    case 'PreToolUse': if (String(sess.last_at) > at) run('UPDATE sessions SET tools=tools+1 WHERE id=?', id); else set({ status: 'running', tool: toolLabel(h.tool_name, h.tool_input), tool_at: at, tools: (sess.tools || 0) + 1 }); break;
    case 'PostToolUse': case 'PostToolUseFailure': {
      const ms = sess.tool_at ? Math.max(0, Date.parse(at.replace(' ', 'T') + 'Z') - Date.parse(sess.tool_at.replace(' ', 'T') + 'Z')) : null;
      // the tool ran, so any office request for it was answered in the terminal instead
      run("UPDATE approvals SET status='answered_elsewhere', decided_at=? WHERE session_id=? AND status='pending'", at, id);
      set({ status: sess.status === 'needs_you' ? 'running' : sess.status, last_tool: sess.tool || toolLabel(h.tool_name, h.tool_input), last_ms: ms, tool: null, tool_at: null });
      readUsage(one('SELECT * FROM sessions WHERE id=?', id));
      deliver(sess, out, at);
      if (ev === 'PostToolUseFailure') event('sess_tool_failed', sess.employee, sess.order_id, { session: id, tool: h.tool_name }, at);
      // a long foreground command is a shell wait too: it ends with confetti or a rain cloud
      if (SHELL_TOOL.test(sess.tool || '') && ms >= 30000 && !one('SELECT id FROM waits WHERE session_id=? AND started_at >= ?', id, sess.tool_at)) event(ev === 'PostToolUse' ? 'shell_completed' : 'shell_failed', sess.employee, sess.order_id, { session: id, command: String(sess.tool).replace(SHELL_TOOL, '').replace(/^:\s*/, ''), ms, foreground: true }, at);
      break;
    }
    case 'PermissionRequest': {
      const r = run('INSERT INTO approvals (session_id, employee, tool, input) VALUES (?,?,?,?)', id, sess.employee, h.tool_name, JSON.stringify(h.tool_input || {}).slice(0, 2000));
      set({ status: 'needs_you' });
      openWait(sess, h.tool_name === 'AskUserQuestion' ? 'question' : 'permission', toolLabel(h.tool_name, h.tool_input), at);
      event('sess_needs_you', sess.employee, sess.order_id, { session: id, approval: Number(r.lastInsertRowid), tool: toolLabel(h.tool_name, h.tool_input) }, at);
      out.approval = Number(r.lastInsertRowid);
      break;
    }
    case 'Notification':
      if (['permission_prompt', 'elicitation_dialog'].includes(h.notification_type)) openWait(sess, h.notification_type === 'permission_prompt' ? 'permission' : 'question', String(h.message || '').slice(0, 80), at);
      if (h.notification_type === 'permission_prompt' && sess.status !== 'needs_you') { set({ status: 'needs_you' }); event('sess_needs_you', sess.employee, sess.order_id, { session: id, message: h.message }, at); }
      else if (h.notification_type === 'idle_prompt') set({ status: 'idle' });
      break;
    case 'Stop': case 'SubagentStop': {
      readUsage(sess);
      const bg = (h.background_tasks || []).filter(t => /bash|shell/i.test(t.type || '') || t.command);
      for (const t of bg) {
        const tid = `${id}:${t.id}`; const old = one('SELECT * FROM shells WHERE id=?', tid);
        const st = /run|pend|progress/i.test(t.status) ? 'running' : /fail|error|kill/i.test(t.status) ? 'failed' : /cancel|stop/i.test(t.status) ? 'cancelled' : 'completed';
        if (!old) { run('INSERT INTO shells (id, session_id, employee, order_id, command, status, started_at, ended_at) VALUES (?,?,?,?,?,?,?,?)', tid, id, sess.employee, sess.order_id, t.command || t.description || t.id, st, at, st === 'running' ? null : at);
          if (st === 'running') event('shell_started', sess.employee, sess.order_id, { session: id, command: t.command || t.description }, at); }
        else if (old.status === 'running' && st !== 'running') { run('UPDATE shells SET status=?, ended_at=? WHERE id=?', st, at, tid); event('shell_' + st, sess.employee, sess.order_id, { session: id, command: old.command }, at); }
      }
      // a shell no longer listed has finished; the list doesn't say how, so it ends neutral (no confetti, no rain)
      const listed = new Set(bg.map(t => `${id}:${t.id}`));
      for (const old of all("SELECT * FROM shells WHERE session_id=? AND status='running'", id)) if (!listed.has(old.id)) {
        run("UPDATE shells SET status='ended', ended_at=? WHERE id=?", at, old.id); event('shell_ended', sess.employee, sess.order_id, { session: id, command: old.command }, at); }
      const running = one("SELECT COUNT(*) AS n FROM shells WHERE session_id=? AND status='running'", id).n;
      if (ev === 'SubagentStop' && !running) { set({ status: 'ended', ended_at: at, tool: null }); event('sess_ended', sess.employee, sess.order_id, { session: id, tokens: fresh(id) }, at); }
      else set({ status: running ? 'shell' : 'idle', tool: null });
      break;
    }
    case 'SessionEnd': {
      readUsage(sess);
      run("UPDATE shells SET status='unknown', ended_at=? WHERE session_id LIKE ? AND status='running'", at, `${h.session_id}%`);
      run("UPDATE sessions SET status='ended', ended_at=?, tool=NULL, last_at=? WHERE (id=? OR parent=?) AND status!='ended'", at, at, id, id);
      event('sess_ended', sess.employee, sess.order_id, { session: id, tokens: fresh(id), reason: h.reason || null }, at);
      break;
    }
    case 'SessionStart': set({ status: 'idle' }); break;
  }
  commands.settle();
  return out;
}
// Sessions that went silent. A tool in flight may legitimately run long; a turn with nothing in flight should not.
export function watchdog(now = Date.now()) {
  const age = t => (now - Date.parse(String(t).replace(' ', 'T') + 'Z')) / 60000;
  const stamp = new Date(now).toISOString().replace('T', ' ').slice(0, 23);
  const lost = [];
  const pres = presence(now);
  if (pres) {
    for (const s of all("SELECT * FROM sessions WHERE status!='ended' AND parent IS NULL")) {
      const p = pres.get(s.id);
      if (p) {
        if (!s.seen) run('UPDATE sessions SET seen=1 WHERE id=?', s.id);
        // Claude Code says it is still open: a silence guess was wrong, so take it back
        if (s.status === 'disconnected') { run('UPDATE sessions SET status=? WHERE id=?', p.status === 'busy' ? 'running' : 'idle', s.id); event('sess_back', s.employee, s.order_id, { session: s.id }); }
        else if (s.status === 'running' && !s.tool && p.status === 'idle' && age(s.last_at) > 1) run("UPDATE sessions SET status='idle' WHERE id=?", s.id);
      } else if (s.seen && age(s.last_at) > 0.5) {
        // seen open before, file now gone or its process dead: the session was closed
        run("UPDATE sessions SET status='ended', ended_at=?, tool=NULL WHERE (id=? OR parent=?) AND status!='ended'", stamp, s.id, s.id);
        run("UPDATE shells SET status='unknown', ended_at=? WHERE session_id LIKE ? AND status='running'", stamp, `${s.id}%`);
        run("UPDATE waits SET ended_at=? WHERE (session_id=? OR session_id LIKE ?) AND ended_at IS NULL", stamp, s.id, `${s.id}:%`);
        event('sess_ended', s.employee, s.order_id, { session: s.id, tokens: fresh(s.id), reason: 'closed' });
      }
    }
  }
  // open per Claude Code: never call it silent. Subagents count as open while their parent is busy.
  const open = s => { const p = pres?.get(rootId(s)); return !!p && (!s.parent || p.status === 'busy'); };
  for (const s of all("SELECT * FROM sessions WHERE status IN ('running','needs_you')")) {
    if (open(s)) continue;
    if ((s.tool ? age(s.last_at) > 45 : age(s.last_at) > 6)) { run("UPDATE sessions SET status='disconnected' WHERE id=?", s.id); event('sess_disconnected', s.employee, s.order_id, { session: s.id, silent_min: Math.round(age(s.last_at)) }); lost.push(s.id); }
  }
  // waiting on a shell can be long (builds, renders), but not silent for 3 hours
  for (const s of all("SELECT * FROM sessions WHERE status='shell'")) if (age(s.last_at) > 180 && !open(s)) {
    run("UPDATE sessions SET status='disconnected' WHERE id=?", s.id); event('sess_disconnected', s.employee, s.order_id, { session: s.id, silent_min: Math.round(age(s.last_at)) }); lost.push(s.id); }
  // a disconnected session that stays silent 30 more minutes is gone: close it so it stops holding the desk and the order
  for (const s of all("SELECT * FROM sessions WHERE status='disconnected'")) if (age(s.last_at) > 36 + (s.tool ? 45 : 0)) {
    run("UPDATE sessions SET status='ended', ended_at=?, tool=NULL WHERE id=?", new Date(now).toISOString().replace('T', ' ').slice(0, 23), s.id);
    run("UPDATE shells SET status='unknown', ended_at=datetime('now') WHERE session_id=? AND status='running'", s.id);
    event('sess_ended', s.employee, s.order_id, { session: s.id, tokens: fresh(s.id), reason: 'lost' }); }
  for (const s of all("SELECT * FROM sessions WHERE status='idle'")) if (age(s.last_at) > 240 && !pres?.get(rootId(s))) run("UPDATE sessions SET status='ended', ended_at=last_at WHERE id=?", s.id);
  run("UPDATE waits SET ended_at=(SELECT COALESCE(ended_at, last_at) FROM sessions WHERE id=waits.session_id) WHERE ended_at IS NULL AND session_id IN (SELECT id FROM sessions WHERE status='ended')");
  run("UPDATE approvals SET status='expired' WHERE status='pending' AND at < datetime('now','-10 minutes')");
  return lost;
}
export function decideApproval(id, decision, note = '') {
  const a = one('SELECT * FROM approvals WHERE id=?', Number(id));
  if (!a) throw new Error('no such approval');
  if (a.status !== 'pending') throw new Error(`approval already ${a.status}`);
  if (!['allow', 'deny'].includes(decision)) throw new Error('decision is allow or deny');
  run("UPDATE approvals SET status=?, decided_at=datetime('now'), note=? WHERE id=?", decision, String(note).slice(0, 300), a.id);
  event('approval_' + decision, a.employee, null, { approval: a.id, tool: a.tool });
  if (!one("SELECT 1 AS x FROM approvals WHERE session_id=? AND status='pending'", a.session_id)) run("UPDATE sessions SET status='running' WHERE id=? AND status='needs_you'", a.session_id);
  return { approval: a.id, status: decision };
}
export function expireApproval(id) { run("UPDATE approvals SET status='timeout', decided_at=datetime('now') WHERE id=? AND status='pending'", Number(id)); }
// Founder reaction from the comms drawer. Proposals only: Noor or the founder promotes them into taste.json.
export function react({ event: evId, kind, line }) {
  if (!['avoid', 'exemplar'].includes(kind)) throw new Error('kind is avoid or exemplar');
  const ev = one('SELECT * FROM events WHERE id=?', Number(evId)); if (!ev) throw new Error('no such event');
  const text = String(line || '').trim().slice(0, 200);
  if (kind === 'avoid' && !text) throw new Error('say in one line what to avoid');
  // a test company (COMPANY_DB) keeps its proposals next to its own database, never in the real ledger/
  const p = process.env.COMPANY_DB ? join(dirname(process.env.COMPANY_DB), 'proposed.json') : join(ROOT, 'ledger', 'proposed.json');
  const doc = existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : { note: 'Founder reactions from the office. Not rules yet: Noor proposes, the founder confirms, then they move into taste.json.', entries: [] };
  const entry = { id: `prop-${doc.entries.length + 1}`, at: new Date().toISOString().slice(0, 19), kind, said: text || null, event: ev.id, event_type: ev.type, order: ev.order_id, employee: ev.employee };
  doc.entries.push(entry); writeFileSync(p, JSON.stringify(doc, null, 2) + '\n');
  event('reaction', ev.employee, ev.order_id, { kind, said: text || null, proposal: entry.id });
  return entry;
}
export function approvalStatus(id) { return one('SELECT status, note FROM approvals WHERE id=?', Number(id)); }
// Usage limits as the status line last saw them (engine/statusline.mjs), plus the pace: at the current rate,
// when would the window fill? Only a projection; Claude Code's own numbers are the truth.
const LIMITS_FILE = process.env.COMPANY_DB ? join(dirname(process.env.COMPANY_DB), 'limits.json') : join(ROOT, 'engine', '.limits.json');
// Second source of usage: Claude Code caches the account's utilization in its own config file whenever it fetches
// it (the desktop app and /usage do). Reading that file costs no tokens and touches no credentials. A reading is
// merged into the limits file only when it is newer, and only when it belongs to the pinned account.
// Off by default: on a Pro account this cache was seen tracking a different window than the Claude app's usage card
// (72% resetting on the 19th while the card said 93% resetting on the 17th), so it is used only when asked for.
const CC_CONFIG = process.env.COMPANY_CC_CONFIG || null;
let ccSeen = 0;
function syncClaudeCache() {
  if (!CC_CONFIG) return;
  let st; try { st = statSync(CC_CONFIG); } catch { return; }
  if (st.mtimeMs === ccSeen) return; ccSeen = st.mtimeMs;
  let c; try { c = JSON.parse(readFileSync(CC_CONFIG, 'utf8')).cachedUsageUtilization; } catch { return; }
  const pin = pinnedAccount(); if (!c?.utilization || !c.fetchedAtMs || (pin && c.accountUuid !== pin)) return;
  const utc = ms => new Date(ms).toISOString().replace('T', ' ').slice(0, 19);
  const win = w => w && typeof w.utilization === 'number' ? { pct: Math.round((w.utilization_precise ?? w.utilization) * 10) / 10, resets_at: w.resets_at ? utc(Date.parse(w.resets_at)) : null } : null;
  const five = win(c.utilization.five_hour), week = win(c.utilization.seven_day); if (!five && !week) return;
  let prev = {}; try { prev = JSON.parse(readFileSync(LIMITS_FILE, 'utf8')); } catch { /* first reading */ }
  if (prev.at && Date.parse(prev.at.replace(' ', 'T') + 'Z') >= c.fetchedAtMs) return;
  const hist = (prev.history || []).filter(h => Date.now() - h.t < 8 * 864e5);
  const last = hist[hist.length - 1];
  if (!last || last.f !== five?.pct || last.w !== week?.pct) hist.push({ t: c.fetchedAtMs, f: five?.pct ?? null, fr: five?.resets_at ?? null, w: week?.pct ?? null });
  hist.sort((x, y) => x.t - y.t);
  const snap = { at: utc(c.fetchedAtMs), source: 'claude-cache', five_hour: five, seven_day: week, history: hist.slice(-200) };
  try { writeFileSync(LIMITS_FILE + '.tmp', JSON.stringify(snap)); renameSync(LIMITS_FILE + '.tmp', LIMITS_FILE); } catch { /* read-only folder: skip */ }
}
// Save one usage reading (from the status line, the Claude app's usage card, or the cache) into the limits file.
export function saveUsageReading({ five, week, atMs = Date.now(), source }) {
  const utc = ms => new Date(ms).toISOString().replace('T', ' ').slice(0, 19);
  let prev = {}; try { prev = JSON.parse(readFileSync(LIMITS_FILE, 'utf8')); } catch { /* first reading */ }
  const hist = (prev.history || []).filter(h => Date.now() - h.t < 8 * 864e5);
  const last = hist[hist.length - 1];
  if (!last || last.f !== five?.pct || last.w !== week?.pct) hist.push({ t: atMs, f: five?.pct ?? null, fr: five?.resets_at ?? null, w: week?.pct ?? null });
  hist.sort((x, y) => x.t - y.t);
  const snap = { at: utc(atMs), source, five_hour: five, seven_day: week, history: hist.slice(-200) };
  writeFileSync(LIMITS_FILE + '.tmp', JSON.stringify(snap)); renameSync(LIMITS_FILE + '.tmp', LIMITS_FILE);
  return snap;
}
function readUsageLimits() {
  syncClaudeCache();
  let u; try { u = JSON.parse(readFileSync(LIMITS_FILE, 'utf8')); } catch { return null; }
  const now = Date.now(), toMs = s => Date.parse(String(s).replace(' ', 'T') + 'Z');
  const pace = (key, resetKey, span, minSpan) => {
    const w = u[key]; if (!w || !w.resets_at) return;
    if (toMs(w.resets_at) <= now) { u[key] = null; u[key + '_reset'] = w.resets_at; return; } // the window already reset: the old number is stale
    const pts = (u.history || []).filter(h => h[resetKey === 'fr' ? 'f' : 'w'] != null && now - h.t < span && (resetKey !== 'fr' || h.fr === w.resets_at));
    const v = h => resetKey === 'fr' ? h.f : h.w;
    if (pts.length < 2) return;
    const a = pts[0], b = pts[pts.length - 1]; if (b.t - a.t < minSpan) return;
    const rate = (v(b) - v(a)) / (b.t - a.t); if (rate <= 0) return;
    const full = now + (100 - w.pct) / rate;
    if (full < toMs(w.resets_at)) w.full_at = new Date(full).toISOString().replace('T', ' ').slice(0, 19);
  };
  pace('five_hour', 'fr', 5 * 3600e3, 10 * 60e3); pace('seven_day', 'w', 7 * 864e5, 6 * 3600e3);
  // the readings inside each current window, for the burn chart (at most 80 points each)
  const series = (key, val, keep) => { const w = u[key]; if (!w?.resets_at) return;
    const start = toMs(w.resets_at) - (key === 'five_hour' ? 5 * 3600e3 : 7 * 864e5);
    let pts = (u.history || []).filter(h => h.t >= start && val(h) != null && keep(h)).map(h => [h.t, val(h)]);
    if (pts.length > 80) { const step = pts.length / 80; pts = Array.from({ length: 80 }, (_, i) => pts[Math.floor(i * step)]).concat([pts[pts.length - 1]]); }
    w.series = pts; w.start = new Date(start).toISOString().replace('T', ' ').slice(0, 19); };
  series('five_hour', h => h.f, h => !h.fr || h.fr === u.five_hour?.resets_at); series('seven_day', h => h.w, () => true);
  delete u.history;
  return u;
}
// Warn once per window when usage crosses 80% and 95%, so it shows on the floor before work stops.
function usageWarnings(u) {
  if (!u) return;
  for (const [key, label] of [['five_hour', '5-hour'], ['seven_day', 'weekly']]) {
    const w = u[key]; if (!w) continue;
    for (const t of [80, 95]) if (w.pct >= t) {
      const k = `${key}:${w.resets_at}:${t}`;
      if (!one("SELECT id FROM events WHERE type='usage_warn' AND data LIKE ?", `%"key":"${k}"%`)) event('usage_warn', null, null, { key: k, window: label, pct: w.pct, threshold: t, resets_at: w.resets_at });
    }
  }
}
export function live() {
  const sessions = all("SELECT id, employee, order_id, parent, agent_type, status, tool, tool_at, last_tool, last_ms, tools, started_at, last_at, ended_at, tokens_in+tokens_out+cache_write AS tokens, cache_read, org FROM sessions WHERE status!='ended' OR ended_at >= datetime('now','-20 minutes') ORDER BY last_at DESC LIMIT 40");
  const pin = pinnedOrg(); for (const x of sessions) { x.foreign = !!(pin && x.org && x.org !== pin); delete x.org; }
  const pres = presence(); for (const x of sessions) x.open = pres ? (pres.get(rootId(x))?.status || null) : undefined;
  for (const x of sessions) if (['running', 'shell', 'needs_you'].includes(x.status)) {
    try { x.glance = glance(one('SELECT transcript FROM sessions WHERE id=?', x.id)?.transcript); } catch { x.glance = []; }
  }
  // a usage limit still in force: who stopped, which orders paused, when it comes back
  let limit = null;
  const lim = one("SELECT id, at, data FROM events WHERE type='usage_limit' ORDER BY id DESC LIMIT 1");
  // tokens are back the moment any session gets a real reply after the limit, or the status line reports room in the 5-hour window
  const usage = readUsageLimits(); try { usageWarnings(usage); } catch { /* never block the live view */ }
  const back = lim && (one("SELECT id FROM events WHERE type='sess_say' AND id > ? LIMIT 1", lim.id)
    || (usage?.at && usage.at > lim.at && usage.five_hour && usage.five_hour.pct < 100));
  if (lim && !back) { const d = JSON.parse(lim.data || '{}'); const nowS = new Date().toISOString().replace('T', ' ').slice(0, 19);
    if (d.until ? d.until > nowS : lim.at > new Date(Date.now() - 5 * 3600e3).toISOString().replace('T', ' ')) {
      const hit = all("SELECT DISTINCT employee, order_id FROM events WHERE type='usage_limit' AND at >= datetime(?, '-6 hours')", lim.at);
      limit = { until: d.until || null, text: d.text, at: lim.at, employees: [...new Set(hit.map(x => x.employee).filter(Boolean))],
        orders: all(`SELECT id, title, status FROM orders WHERE id IN (${hit.map(x => Number(x.order_id) || 0).join(',') || 0}) AND status IN ('working','revision','submitted')`) };
    } }
  const spent = all("SELECT employee, SUM(tokens_in + tokens_out + cache_write) AS t FROM sessions WHERE last_at >= datetime('now','-5 hours') GROUP BY employee ORDER BY t DESC");
  return {
    limit,
    usage,
    spent,
    sessions,
    shells: all("SELECT * FROM shells WHERE status='running' OR ended_at >= datetime('now','-2 minutes') ORDER BY started_at DESC LIMIT 20"),
    approvals: all("SELECT * FROM approvals WHERE status='pending' ORDER BY id"),
    now: new Date().toISOString().replace('T', ' ').slice(0, 19),
  };
}

function repeatsThisWeek() {
  return one("SELECT COUNT(*) AS n FROM events WHERE type='founder_repeat' AND at >= datetime('now','-7 days')").n;
}

// ---------- Screens: what an employee is doing right now, read from their Claude Code transcript ----------
// Only these kinds leave the transcript: prompts, replies, tool calls with their output, founder DMs and notices.
// System prompts, instructions, attachments and account details never do.
const CLIP = (s, lines = 40, chars = 4000) => {
  const t = String(s ?? ''); const ls = t.split('\n'); let out = ls.slice(0, lines).join('\n');
  if (out.length > chars) out = out.slice(0, chars);
  const more = Math.max(0, ls.length - lines); return more || out.length < t.length ? { text: out, more: more || 1 } : { text: out };
};
function toolView(name, i = {}) {
  const file = i.file_path || i.notebook_path || i.path;
  switch (name) {
    case 'Bash': case 'PowerShell': return { arg: String(i.command || '').slice(0, 400), desc: i.description || '' };
    case 'Read': return { arg: file, desc: i.offset ? `lines ${i.offset}–${(i.offset || 0) + (i.limit || 0)}` : '' };
    case 'Edit': return { arg: file, diff: { old: CLIP(i.old_string, 30, 2500).text, new: CLIP(i.new_string, 30, 2500).text } };
    case 'MultiEdit': return { arg: file, diff: { old: (i.edits || []).map(e => e.old_string).join('\n…\n').slice(0, 2500), new: (i.edits || []).map(e => e.new_string).join('\n…\n').slice(0, 2500) } };
    case 'Write': return { arg: file, write: CLIP(i.content, 30, 2500).text };
    case 'Grep': case 'Glob': return { arg: i.pattern, desc: i.path || i.glob || '' };
    case 'Task': case 'Agent': return { arg: i.description || '', desc: i.subagent_type || '' };
    case 'WebFetch': return { arg: i.url }; case 'WebSearch': return { arg: i.query };
    default: { const j = JSON.stringify(i); return { arg: j.length > 160 ? j.slice(0, 160) + '…' : j }; }
  }
}
function resultText(c) {
  if (typeof c === 'string') return c;
  if (Array.isArray(c)) return c.map(x => x.type === 'text' ? x.text : x.type === 'image' ? '[image]' : '').join('\n');
  return '';
}
function safeTranscript(p) {
  if (!p) return null;
  const home = join(process.env.USERPROFILE || process.env.HOME || '', '.claude');
  const full = String(p).replace(/\//g, '\\');
  return (full.toLowerCase().startsWith(home.replace(/\//g, '\\').toLowerCase()) || String(p).startsWith(home)) && existsSync(p) ? p : null;
}
export function screenItems(path, maxBytes = 1.5 * 1024 * 1024) {
  const p = safeTranscript(path); if (!p) return [];
  const fd = openSync(p, 'r'); let text = '';
  try { const size = fstatSync(fd).size; const from = Math.max(0, size - maxBytes); const buf = Buffer.alloc(size - from); readSync(fd, buf, 0, buf.length, from); text = buf.toString('utf8'); if (from) text = text.slice(text.indexOf('\n') + 1); }
  finally { closeSync(fd); }
  const items = [];
  for (const line of text.split('\n')) {
    if (!line || !/"type":"(user|assistant|attachment)"/.test(line)) continue;
    let j; try { j = JSON.parse(line); } catch { continue; }
    const at = j.timestamp || null, m = j.message;
    if (j.type === 'attachment') {
      const a = j.attachment || {};
      if (a.type === 'hook_additional_context') for (const c of [].concat(a.content || [])) {
        const q = String(c).match(/^Message from the founder \(sent from the office[^)]*\): "([\s\S]*)"\. Treat it/);
        if (q) items.push({ k: 'dm', text: q[1], at });
      }
      continue;
    }
    if (j.isMeta || !m) continue;
    if (j.type === 'user') {
      if (typeof m.content === 'string') { if (!m.content.startsWith('<')) items.push({ k: 'prompt', text: CLIP(m.content, 20, 1500).text, at }); continue; }
      for (const c of m.content || []) {
        if (c.type === 'tool_result') { const full = resultText(c.content); const r = CLIP(full, 14, 1800); items.push({ k: 'result', id: c.tool_use_id, text: r.text, more: r.more || 0, lines: full ? full.split('\n').length : 0, error: !!c.is_error, at }); }
        else if (c.type === 'text' && c.text && !c.text.startsWith('<')) items.push({ k: 'prompt', text: CLIP(c.text, 20, 1500).text, at });
      }
      continue;
    }
    for (const c of m.content || []) {
      if (c.type === 'text' && c.text?.trim()) items.push({ k: m.model === '<synthetic>' ? 'notice' : 'say', text: CLIP(c.text, 60, 6000).text, at });
      else if (c.type === 'tool_use') items.push({ k: 'tool', id: c.id, name: c.name, ...toolView(c.name, c.input), at });
      else if (c.type === 'thinking' && items[items.length - 1]?.k !== 'think') items.push({ k: 'think', at });
    }
  }
  return items.slice(-160);
}
// The latest to-do list an employee wrote in a session (Claude Code's TodoWrite), for the whiteboard by their desk.
export function todos(path) {
  const p = safeTranscript(path); if (!p) return null;
  const fd = openSync(p, 'r'); let text = '';
  try { const size = fstatSync(fd).size, from = Math.max(0, size - 3 * 1024 * 1024), buf = Buffer.alloc(size - from); readSync(fd, buf, 0, buf.length, from); text = buf.toString('utf8'); }
  finally { closeSync(fd); }
  let last = null;
  for (const line of text.split('\n')) {
    if (!line.includes('"TodoWrite"')) continue;
    let j; try { j = JSON.parse(line); } catch { continue; }
    for (const c of j.message?.content || []) if (c.type === 'tool_use' && c.name === 'TodoWrite' && Array.isArray(c.input?.todos))
      last = { at: j.timestamp || null, items: c.input.todos.slice(0, 40).map(t => ({ text: String(t.content || '').slice(0, 200), status: ['pending', 'in_progress', 'completed'].includes(t.status) ? t.status : 'pending' })) };
  }
  return last;
}
// The screen for one employee: their live session first, else their most recent one.
export function screen(employee, sessionId = null) {
  const pick = sessionId ? one('SELECT * FROM sessions WHERE id=? AND employee=?', sessionId, employee)
    : one(`SELECT * FROM sessions WHERE employee=? ORDER BY CASE status WHEN 'needs_you' THEN 0 WHEN 'shell' THEN 0 WHEN 'running' THEN 0 WHEN 'idle' THEN 1 WHEN 'disconnected' THEN 2 ELSE 3 END, last_at DESC LIMIT 1`, employee);
  const recent = all('SELECT id, status, agent_type, order_id, started_at, last_at FROM sessions WHERE employee=? ORDER BY last_at DESC LIMIT 6', employee);
  if (!pick) return { session: null, recent, items: [] };
  const { transcript, cwd, tx_offset, org, ...session } = pick;
  session.tokens = (pick.tokens_in || 0) + (pick.tokens_out || 0) + (pick.cache_write || 0);
  let list = null; try { list = todos(transcript); } catch { /* unreadable transcript */ }
  return { session, recent, items: screenItems(transcript), todos: list };
}
// A glance for the desk monitor: the kinds of the last few lines on screen.
export function glance(path) {
  return screenItems(path, 96 * 1024).slice(-7).map(i => i.k === 'tool' ? (i.diff ? 'edit' : i.write ? 'write' : 'tool') : i.k === 'result' ? (i.error ? 'err' : 'out') : i.k);
}

// Run as a CLI only when called directly; the office server imports `commands`.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [cmd, ...rest] = process.argv.slice(2);
  try {
    if (!commands[cmd]) throw new Error(`commands: ${Object.keys(commands).join(', ')}`);
    console.log(JSON.stringify(commands[cmd](parse(rest)), null, 2));
  } catch (err) {
    console.error(`error: ${err.message}`);
    process.exit(1);
  }
}

// ---------- My day and replay: read-only views over what the ledger already recorded ----------
const sqlTime = v => { const d = new Date(v); if (isNaN(d)) throw new Error('bad time'); return d.toISOString().replace('T', ' ').slice(0, 19); };
// Everything needed to draw one day (from/to are instants; the browser picks its own local midnight).
export function day(from, to) {
  const a = sqlTime(from), b = sqlTime(to);
  if (b <= a || Date.parse(to) - Date.parse(from) > 3 * 86400e3) throw new Error('range must be under 3 days');
  return {
    from: a, to: b,
    sessions: all(`SELECT id, employee, order_id, parent, agent_type, status, started_at, COALESCE(ended_at, CASE WHEN status='ended' THEN last_at END) AS ended_at, last_at,
      tokens_in+tokens_out+cache_write AS tokens FROM sessions WHERE started_at < ? AND COALESCE(ended_at, last_at) >= ? ORDER BY started_at`, b, a),
    waits: all(`SELECT w.*, o.title FROM waits w LEFT JOIN orders o ON o.id = w.order_id WHERE w.started_at < ? AND COALESCE(w.ended_at, datetime('now')) >= ? ORDER BY w.started_at`, b, a),
    shells: all('SELECT id, session_id, employee, order_id, command, status, started_at, ended_at FROM shells WHERE started_at < ? AND COALESCE(ended_at, started_at) >= ? ORDER BY started_at', b, a),
    events: all('SELECT id, at, type, employee, order_id, data FROM events WHERE at >= ? AND at < ? ORDER BY id LIMIT 20000', a, b).map(e => ({ ...e, data: JSON.parse(e.data || '{}') })),
    verdicts: all(`SELECT o.id, o.title, o.maker, MAX(e.at) AS since FROM orders o JOIN events e ON e.order_id = o.id AND e.type IN ('handoff','review_ready','prediction')
      WHERE o.status = 'founder' AND o.imported=0 GROUP BY o.id ORDER BY since`),
    days: all("SELECT substr(at,1,10) AS d, COUNT(*) AS n FROM events WHERE at >= datetime('now','-30 days') GROUP BY d ORDER BY d"),
    now: sqlTime(Date.now()),
  };
}
