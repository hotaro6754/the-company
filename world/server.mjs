#!/usr/bin/env node
// Office server: serves the pixel office and streams the real ledger (engine/company.db).
// Usage: node world/server.mjs [--db path] [--port 4677]. Zero dependencies. Binds to 127.0.0.1 unless HOST is set; with HOST set, verdict POSTs need OFFICE_TOKEN.
import { createServer } from 'node:http';
import { readFileSync, existsSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, dirname, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

// Optional flags: --db <path> --port <n> (handy for a throwaway test company).
for (let i = 2; i < process.argv.length; i++) {
  if (process.argv[i] === '--db') process.env.COMPANY_DB = process.argv[++i];
  if (process.argv[i] === '--port') process.env.PORT = process.argv[++i];
}
const { commands, live, watchdog, decideApproval, react, sendDM, thread, screen, day } = await import('../engine/ledger.mjs');

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const PUBLIC = join(HERE, 'public');
const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 4677);
const TOKEN = process.env.OFFICE_TOKEN || '';
if (HOST !== '127.0.0.1' && HOST !== 'localhost' && !TOKEN) {
  console.error('Refusing to listen beyond localhost without OFFICE_TOKEN (verdicts would be open to the network).');
  process.exit(1);
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json' };

function taste() {
  try { return JSON.parse(readFileSync(join(ROOT, 'ledger', 'taste.json'), 'utf8')).entries; } catch { return []; }
}
function charter(id) {
  const p = join(ROOT, 'employees', id, 'charter.md');
  if (!existsSync(p)) return null;
  const [, fm, ...body] = readFileSync(p, 'utf8').split('---');
  const get = k => (fm.match(new RegExp(`^${k}:\\s*(.+)$`, 'm')) || [])[1]?.trim() ?? '';
  const list = (k, sep) => get(k).replace(/^\[|\]$/g, '').split(sep).map(x => x.trim()).filter(Boolean);
  const mandate = (body.join('---').match(/## Mandate\s+([\s\S]*?)(\n## |$)/) || [])[1]?.trim().split('\n')[0] || '';
  return { department: get('department'), desk: get('desk'), model: get('model'), shelves: list('shelves', ','), leans: get('leans'),
    tags: list('tags', ','), strengths: list('strengths', ';'), likes: list('likes', ';'), dislikes: list('dislikes', ';'),
    quirk: get('quirk'), hands_off_to: get('hands_off_to'), mandate };
}
// Founder verdicts the ledger appended to this employee's memory file, newest first.
function memory(id) {
  const p = join(ROOT, 'employees', id, 'memory.md');
  return existsSync(p) ? readFileSync(p, 'utf8').split(/\r?\n/).filter(l => l.startsWith('- ')).map(l => l.slice(2)).reverse() : [];
}
// Read-only library: shelves, project passports and company docs. Nothing outside these roots is served.
const DOC_ROOTS = ['shelves', 'projects', 'CONSTITUTION.md', 'ECONOMY.md', 'RESEARCH.md', 'README.md'];
function shelves() {
  const dir = join(ROOT, 'shelves');
  const out = readdirSync(dir).filter(id => existsSync(join(dir, id, 'README.md'))).map(id => {
    const readme = readFileSync(join(dir, id, 'README.md'), 'utf8');
    const docs = readdirSync(join(dir, id)).filter(f => f.endsWith('.md') && f !== 'README.md')
      .map(f => ({ path: `shelves/${id}/${f}`, title: (readFileSync(join(dir, id, f), 'utf8').match(/^# (.+)/m) || [])[1] || f }));
    return { id, title: (readme.match(/^# (.+)/m) || [])[1] || id, path: `shelves/${id}/README.md`, docs };
  });
  const projects = readdirSync(join(ROOT, 'projects')).filter(f => f.endsWith('.md'))
    .map(f => ({ id: f.replace('.md', ''), path: `projects/${f}`, title: (readFileSync(join(ROOT, 'projects', f), 'utf8').match(/^# (.+)/m) || [])[1] || f }));
  return { shelves: out, projects, company: ['CONSTITUTION.md', 'ECONOMY.md', 'RESEARCH.md', 'README.md'] };
}
function doc(path) {
  const clean = normalize(path).replace(/\\/g, '/').replace(/^\/+/, '');
  if (clean.includes('..') || !clean.endsWith('.md')) throw new Error('not in the library');
  if (!DOC_ROOTS.some(r => clean === r || clean.startsWith(r + '/'))) throw new Error('not in the library');
  const p = join(ROOT, clean);
  if (!p.startsWith(ROOT) || !existsSync(p)) throw new Error('no such document');
  return { path: clean, text: readFileSync(p, 'utf8') };
}
function system() {
  const dbPath = process.env.COMPANY_DB || join(ROOT, 'engine', 'company.db');
  const size = f => existsSync(f) ? statSync(f).size : 0;
  const adir = join(ROOT, '.claude', 'agents');
  const agents = existsSync(adir) ? readdirSync(adir).filter(f => f.endsWith('.md')).map(f => ({ id: f.replace('.md', ''), tokens: Math.round(size(join(adir, f)) / 4) })) : [];
  return { db: dbPath.split(/[\\/]/).slice(-2).join('/'), db_bytes: size(dbPath) + size(dbPath + '-wal'), events: lastEventId(),
    uptime_s: Math.round(process.uptime()), node: process.version, clients: clients.size, agents, tx: commands.tx({ opt: { limit: 1 } })[0]?.id || 0 };
}
function state() {
  const s = commands.status();
  const orders = commands.orders();
  return {
    ...s,
    employees: s.employees.map(e => ({ ...e, charter: charter(e.id), memory: memory(e.id).slice(0, 12), current: orders.filter(o => o.staff.includes(e.id)) })),
    orders,
    history: commands.history({ opt: { limit: 80 } }),
    purchases: commands.purchases({ opt: { limit: 60 } }),
    tx: commands.tx({ opt: { limit: 60 } }),
    items: commands.items(),
    hall: commands.hall(),
    wall: taste().filter(e => e.verdict === 'reject'),
    rules: taste().filter(e => e.verdict !== 'reject'),
    library: shelves(),
    live: live(),
    scoreboard: commands.scoreboard(),
    system: system(),
    last_event: lastEventId(),
  };
}
function lastEventId() {
  const ev = commands.events({ opt: { since: 0 } });
  return ev.length ? ev[ev.length - 1].id : 0; // small table; fine at this scale
}
function json(res, code, body) {
  res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', c => { data += c; if (data.length > 1e5) reject(new Error('body too large')); });
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch (e) { reject(e); } });
  });
}

const clients = new Set();
// Heartbeat: the permission hook only waits for an office decision while an office tab is open.
const ALIVE = join(ROOT, 'engine', '.office-alive');
setInterval(() => { if (clients.size && !process.env.COMPANY_DB) try { writeFileSync(ALIVE, String(Date.now())); } catch {} }, 4000);
setInterval(() => { try { watchdog(); } catch {} }, 30000);
let lastLive = '';
setInterval(() => {
  if (!clients.size) return;
  try { commands.settle(); } catch {}
  const l = live(); const key = JSON.stringify({ ...l, now: 0 });
  if (key === lastLive) return; lastLive = key;
  const payload = `event: live\ndata: ${JSON.stringify(l)}\n\n`;
  for (const res of clients) res.write(payload);
}, 1000);
let lastSent = lastEventId();
setInterval(() => {
  if (!clients.size) { lastSent = lastEventId(); return; }
  const fresh = commands.events({ opt: { since: lastSent } });
  if (!fresh.length) return;
  lastSent = fresh[fresh.length - 1].id;
  const payload = `event: events\ndata: ${JSON.stringify(fresh)}\n\n`;
  for (const res of clients) res.write(payload);
}, 1000);
setInterval(() => { for (const res of clients) res.write(': ping\n\n'); }, 15000);

// Only the office page itself may write. Blocks other websites (cross-site POSTs, which need no preflight
// when sent as text/plain) and DNS rebinding (a foreign name resolving to 127.0.0.1).
const LOCAL = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`, `[::1]:${PORT}`]);
function foreign(req) {
  const local = HOST === '127.0.0.1' || HOST === 'localhost';
  if (local && !LOCAL.has(String(req.headers.host || ''))) return 'unknown host';
  if (req.method !== 'POST') return null;
  const o = req.headers.origin;
  if (o && o !== 'null' && !LOCAL.has(o.replace(/^https?:\/\//, '')) && (local || new URL(o).host !== req.headers.host)) return 'cross-site request';
  if (o === 'null') return 'cross-site request';
  if (!String(req.headers['content-type'] || '').startsWith('application/json')) return 'JSON only';
  return null;
}

createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const bad = foreign(req);
  if (bad) return json(res, 403, { error: bad });
  try {
    if (url.pathname === '/api/state') return json(res, 200, state());
    if (url.pathname === '/api/live') return json(res, 200, live());
    if (url.pathname === '/api/day') return json(res, 200, day(String(url.searchParams.get('from') || ''), String(url.searchParams.get('to') || '')));
    if (url.pathname === '/api/thread') return json(res, 200, thread(String(url.searchParams.get('e') || '')));
    if (url.pathname === '/api/screen') { const e = url.searchParams.get('e') || ''; if (!/^[a-z]{2,20}$/.test(e)) return json(res, 400, { error: 'bad employee' }); return json(res, 200, screen(e, url.searchParams.get('s') || null)); }
    if (url.pathname === '/api/dm' && req.method === 'POST') {
      if (TOKEN && req.headers['x-office-token'] !== TOKEN) return json(res, 401, { error: 'bad token' });
      const { employee, text } = await readBody(req);
      return json(res, 200, sendDM(String(employee), text));
    }
    if (url.pathname === '/api/floor') return json(res, 200, commands.events({ opt: { since: Math.max(0, lastEventId() - 120) } }));
    if (url.pathname === '/api/react' && req.method === 'POST') {
      if (TOKEN && req.headers['x-office-token'] !== TOKEN) return json(res, 401, { error: 'bad token' });
      return json(res, 200, react(await readBody(req)));
    }
    if (url.pathname === '/api/scoreboard') return json(res, 200, commands.scoreboard());
    // Allow or deny ONE pending permission request (that exact tool call). Never a standing rule.
    if (url.pathname === '/api/approve' && req.method === 'POST') {
      if (TOKEN && req.headers['x-office-token'] !== TOKEN) return json(res, 401, { error: 'bad token' });
      const { id, decision, note } = await readBody(req);
      return json(res, 200, decideApproval(id, decision, note || ''));
    }
    if (url.pathname === '/api/recent') return json(res, 200, commands.events({ opt: { since: Math.max(0, lastEventId() - 5) } }));
    if (url.pathname === '/api/stream') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
      res.write(`event: hello\ndata: ${JSON.stringify({ last_event: lastSent })}\n\n`);
      clients.add(res);
      req.on('close', () => clients.delete(res));
      return;
    }
    if (url.pathname === '/api/verdict' && req.method === 'POST') {
      if (TOKEN && req.headers['x-office-token'] !== TOKEN) return json(res, 401, { error: 'bad token' });
      const { order, verdict, said } = await readBody(req);
      const out = commands.verdict({ pos: [String(order), verdict], opt: said ? { said } : {} });
      return json(res, 200, out);
    }
    if (url.pathname === '/api/doc') return json(res, 200, doc(url.searchParams.get('path') || ''));
    if (url.pathname === '/api/chatter') return json(res, 200, commands.chatter({ pos: [url.searchParams.get('a'), url.searchParams.get('b')] }));
    if (url.pathname === '/api/route') return json(res, 200, commands.route({ pos: [url.searchParams.get('type'), ...String(url.searchParams.get('ids') || '').split(',')] }));
    // Assign work from the founder desk. The order is queued: Atlas starts it in a Claude Code session; nothing runs from here.
    if (url.pathname === '/api/order' && req.method === 'POST') {
      if (TOKEN && req.headers['x-office-token'] !== TOKEN) return json(res, 401, { error: 'bad token' });
      const { title, project, type, staff, base } = await readBody(req);
      if (!title || !project || !type || !staff?.length) throw new Error('title, project, type and at least one employee are needed');
      return json(res, 200, commands.order({ pos: [String(title).slice(0, 140)], opt: { project: String(project), type: String(type), staff: staff.join(','), base: Number(base || 100), queued: true } }));
    }
    const file = normalize(join(PUBLIC, url.pathname === '/' ? 'index.html' : url.pathname));
    if (!file.startsWith(PUBLIC) || !existsSync(file)) return json(res, 404, { error: 'not found' });
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(readFileSync(file));
  } catch (err) {
    json(res, 400, { error: err.message });
  }
}).listen(PORT, HOST, () => console.log(`office open at http://${HOST}:${PORT}`));
