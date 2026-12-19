// The Company · pixel office. Everything is drawn in code (no borrowed sprites).
// Rule: every coin, stamp, purchase, lesson and walk-to-work is driven by a real ledger row.
// Idle life (coffee, chats, sleeping at night) is free animation; chats quote real memory and ledger rows.

const T = 16, W = 56, H = 25, PW = W * T, PH = H * T;
const world = Object.assign(document.createElement('canvas'), { width: PW, height: PH });
const wctx = world.getContext('2d');
const bg = Object.assign(document.createElement('canvas'), { width: PW, height: PH });
const bctx = bg.getContext('2d');
const dark = Object.assign(document.createElement('canvas'), { width: PW, height: PH });
const dctx = dark.getContext('2d');
const view = document.getElementById('view');
const vctx = view.getContext('2d');
const overlay = document.getElementById('overlay');

// ---------- palette ----------
const C = {
  void: '#0b0a0f', cap: '#16141c', base: '#09080c', ink: '#14131a', bone: '#efebe0', boneDim: '#a9a497',
  orange: '#ff6a2b', cobalt: '#2f5bff', gold: '#e8b84a', goldDark: '#a9802a', red: '#e0483e', green: '#46c37b', cyan: '#5fe0d0',
};
const FLOORS = {
  wood: ['#6e4c33', '#674630', '#4d3423'], oak: ['#8a6440', '#825e3c', '#644629'], carpet: ['#3b3652', '#37324d', '#2d2942'],
  marble: ['#d3cdbf', '#cbc5b6', '#b2ab9b'], red: ['#5c2732', '#55232d', '#451b24'], concrete: ['#5a5860', '#55535b', '#47454d'],
  dark: ['#2c2934', '#292631', '#211e28'], corridor: ['#47434f', '#433f4b', '#38343f'], tech: ['#1f2a2e', '#1c262a', '#2c3b40'],
  tile: ['#c9c2b0', '#bdb5a2', '#a79f8b'],
};

// ---------- 3x5 bitmap font (in-world signage only) ----------
const GLYPHS = {
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111',
  F: '111100110100100', G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010',
  K: '101101110101101', L: '100100100100111', M: '101111111101101', N: '110101101101101', O: '010101101101010',
  P: '110101110100100', Q: '010101101110011', R: '110101110101101', S: '011100010001110', T: '111010010010010',
  U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101', Y: '101101010010010',
  Z: '111001010100111', 0: '111101101101111', 1: '010110010010111', 2: '110001010100111', 3: '110001010001110',
  4: '101101111001001', 5: '111100110001110', 6: '011100111101111', 7: '111001010010010', 8: '111101111101111',
  9: '111101111001110', '+': '000010111010000', '-': '000000111000000', '%': '101001010100101', '.': '000000000000010',
  ':': '000010000010000', '!': '010010010000010', '?': '110001010000010', '/': '001001010100100', '#': '101111101111101',
  ' ': '000000000000000', x: '000101010101000', '·': '000000010000000',
};
function text(str, x, y, color, g = wctx) {
  g.fillStyle = color;
  let cx = Math.round(x);
  for (const ch of String(str).toUpperCase()) {
    const glyph = GLYPHS[ch] || GLYPHS['?'];
    for (let i = 0; i < 15; i++) if (glyph[i] === '1') g.fillRect(cx + (i % 3), Math.round(y) + Math.floor(i / 3), 1, 1);
    cx += 4;
  }
}
const textWidth = s => String(s).length * 4 - 1;
const R = (x, y, w, h, c, g = wctx) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
function disc(g, cx, cy, r) { for (let dy = -r; dy <= r; dy++) { const w = Math.floor(Math.sqrt(r * r - dy * dy)); g.fillRect(Math.round(cx - w), Math.round(cy + dy), w * 2, 1); } }
function hash(n) { n = (n ^ 61) ^ (n >>> 16); n += n << 3; n ^= n >>> 4; n = Math.imul(n, 0x27d4eb2d); n ^= n >>> 15; return (n >>> 0) / 4294967296; }
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// The ledger stores UTC ("2026-12-15 17:58:05"); show it in the founder's own time zone.
function localTime(ts, withDate = false, secs = false) {
  const s = String(ts || ''); if (s.length < 16) return s;
  const d = new Date(s.replace(' ', 'T') + (/[zZ+]/.test(s.slice(19)) ? '' : 'Z')); if (isNaN(d)) return s.slice(withDate ? 5 : 11, 16);
  const p = n => String(n).padStart(2, '0');
  const t = `${p(d.getHours())}:${p(d.getMinutes())}${secs ? ':' + p(d.getSeconds()) : ''}`;
  return withDate ? `${p(d.getMonth() + 1)}-${p(d.getDate())} ${t}` : t;
}

// ---------- map ----------
const ROOMS = [
  { id: 'founder', name: 'FOUNDER', row: 'A', x0: 1, x1: 13, floor: 'oak', paper: '#3c2e27', accent: C.orange, about: 'Your office. Assign work at the dispatch table, give verdicts at your desk.' },
  { id: 'front', name: 'FRONT OFFICE', row: 'A', x0: 15, x1: 22, floor: 'carpet', paper: '#2f3247', accent: C.bone, about: 'Atlas routes every order from here.' },
  { id: 'bank', name: 'BANK', row: 'A', x0: 24, x1: 28, floor: 'marble', paper: '#3b382b', accent: C.gold, about: 'Balances from the append-only ledger. Fictional coins.' },
  { id: 'hall', name: 'HALL OF FAME', row: 'A', x0: 30, x1: 37, floor: 'red', paper: '#38202a', accent: C.gold, about: 'Top earners and the work you accepted.' },
  { id: 'archive', name: 'ARCHIVE', row: 'A', x0: 39, x1: 45, floor: 'wood', paper: '#1e2740', accent: C.cobalt, about: 'Noor keeps the rules and every lesson here.' },
  { id: 'servers', name: 'SERVERS', row: 'A', x0: 47, x1: 54, floor: 'tech', paper: '#141c20', accent: C.cyan, about: 'The ledger database, the live stream and the agent files.' },
  { id: 'library', name: 'LIBRARY', row: 'B', x0: 1, x1: 9, floor: 'wood', paper: '#2a2420', accent: C.cobalt, about: 'Knowledge shelves. Employees load only the shelves an order needs.' },
  { id: 'studio', name: 'STUDIO', row: 'B', x0: 11, x1: 25, floor: 'concrete', paper: '#38383f', accent: C.orange, about: 'Kai, Zoya and Sol: design and engineering.' },
  { id: 'edit', name: 'EDIT SUITE', row: 'B', x0: 27, x1: 32, floor: 'dark', paper: '#1a1820', accent: '#8f6bff', about: 'Juno cuts film here.' },
  { id: 'back', name: 'BACK ROOM', row: 'B', x0: 34, x1: 39, floor: 'dark', paper: '#1d2a23', accent: C.green, about: 'Hex: OSINT, security, the research dossier.' },
  { id: 'court', name: 'COURTROOM', row: 'B', x0: 41, x1: 47, floor: 'marble', paper: '#2e191c', accent: C.red, about: 'Vex reviews work and seals a prediction before you decide.' },
  { id: 'shop', name: 'SHOP', row: 'B', x0: 49, x1: 54, floor: 'tile', paper: '#3a2a22', accent: C.orange, about: 'Employees spend coins on knowledge packs, consults and desk items.' },
];
const ROW = { A: { face: [0, 1], floor: [2, 9] }, B: { face: [14, 15], floor: [16, 23] } };
const kind = Array.from({ length: H }, () => Array(W).fill('X'));
const roomOf = Array.from({ length: H }, () => Array(W).fill(null));
const solid = Array.from({ length: H }, () => Array(W).fill(true));
const doors = [];
for (const r of ROOMS) {
  const rw = ROW[r.row];
  r.door = Math.floor((r.x0 + r.x1 + 1) / 2);
  for (let x = r.x0; x <= r.x1; x++) {
    for (const y of rw.face) { kind[y][x] = 'F'; roomOf[y][x] = r.id; }
    for (let y = rw.floor[0]; y <= rw.floor[1]; y++) { kind[y][x] = '.'; roomOf[y][x] = r.id; solid[y][x] = false; }
  }
  const dx = [r.door - 1, r.door];
  if (r.row === 'B') for (const x of dx) for (const y of rw.face) { kind[y][x] = 'D'; solid[y][x] = false; }
  doors.push({ room: r.id, xs: dx, y: r.row === 'A' ? 10 : 14 });
}
for (let x = 1; x <= W - 2; x++) {
  kind[10][x] = 'F'; roomOf[10][x] = 'corridor';
  for (let y = 11; y <= 13; y++) { kind[y][x] = 'C'; roomOf[y][x] = 'corridor'; solid[y][x] = false; }
}
for (const d of doors) if (d.y === 10) for (const x of d.xs) { kind[10][x] = 'D'; solid[10][x] = false; roomOf[10][x] = d.room; }
kind[12][0] = 'D'; solid[12][0] = false; roomOf[12][0] = 'corridor';
const ROOM = Object.fromEntries(ROOMS.map(r => [r.id, r]));

// ---------- furniture (every piece is clickable: `panel` says what it opens) ----------
const furniture = [];
function add(type, x, y, w = 1, h = 1, opts = {}) {
  const f = { type, x, y, w, h, ...opts, base: opts.base ?? (y + h) * T };
  if (opts.block !== false) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) solid[y + j][x + i] = true;
  f.hit = opts.hit || [x * T, (y * T) - (opts.lift ?? 8), w * T, h * T + (opts.lift ?? 8)];
  furniture.push(f);
  return f;
}
const DESKS = {
  atlas: { desk: [17, 5, 3], seat: [18, 6], face: 'up', glass: true },
  noor: { desk: [41, 6, 3], seat: [42, 7], face: 'up' },
  mira: { desk: [6, 19, 3], seat: [7, 20], face: 'up' },
  kai: { desk: [12, 18, 3], seat: [13, 19], face: 'up', screens: 2 },
  zoya: { desk: [17, 18, 3], seat: [18, 19], face: 'up' },
  sol: { desk: [22, 18, 3], seat: [23, 19], face: 'up', screens: 2 },
  juno: { desk: [28, 18, 3], seat: [29, 19], face: 'up', screens: 2 },
  hex: { desk: [35, 18, 3], seat: [36, 19], face: 'up', screens: 3 },
  vex: { desk: [42, 18, 5], seat: [44, 17], face: 'down', bench: true },
};
// rugs first (non-blocking, drawn under everything)
add('rug', 3, 6, 8, 3, { block: false, base: 0, color: '#6a2f26', trim: C.gold, panel: 'founder', lift: 0 });
add('rug', 16, 7, 6, 2, { block: false, base: 0, color: '#2a3a6a', trim: '#8fa6ff', panel: 'front', lift: 0 });
add('rug', 31, 6, 6, 3, { block: false, base: 0, color: '#7a1f2a', trim: C.gold, panel: 'hall', lift: 0 });
add('rug', 2, 21, 4, 2, { block: false, base: 0, color: '#2f4a3a', trim: '#c8b27a', panel: 'library', lift: 0 });
add('rug', 29, 21, 3, 2, { block: false, base: 0, color: '#2a2440', trim: '#8f6bff', panel: 'edit', lift: 0 });
for (const [owner, d] of Object.entries(DESKS)) {
  const [x, y, w] = d.desk;
  add(d.bench ? 'bench' : 'desk', x, y, w, 1, { owner, glass: d.glass, screens: d.screens || 1, panel: d.bench ? 'court' : `screen:${owner}`, lift: 10 });
  add('chair', d.seat[0], d.seat[1], 1, 1, { block: false, owner, face: d.face, panel: `person:${owner}` });
}
// founder suite: big desk, dispatch table, pipeline on the wall, clock, sofa
add('fdesk', 4, 4, 4, 1, { panel: 'founder:verdicts', lift: 12 });
add('fchair', 5, 3, 2, 1, { block: false, panel: 'founder:verdicts', base: 4 * T - 1 });
add('dispatch', 9, 6, 3, 2, { panel: 'founder:assign', lift: 6 });
add('plant', 12, 2); add('plant', 1, 9); add('sofa', 2, 8, 3, 1, { panel: 'founder' });
add('lamp', 1, 3, 1, 1, { panel: 'founder' });
// front office
add('plant', 22, 8); add('tv', 21, 2, 1, 1, { panel: 'standup' }); add('cabinet', 15, 2, 1, 2, { panel: 'front' });
// bank
add('counter', 24, 6, 5, 1, { panel: 'bank' }); add('coins', 24, 3, 5, 1, { panel: 'bank', block: true });
// hall
add('trophy', 33, 4, 1, 1, { panel: 'hall' }); add('benchwood', 31, 8, 2, 1, { panel: 'hall' }); add('benchwood', 35, 8, 2, 1, { panel: 'hall' });
// archive
add('cabinet', 39, 2, 1, 3, { panel: 'archive' }); add('cabinet', 45, 2, 1, 2, { panel: 'archive' }); add('catalog', 44, 8, 2, 1, { panel: 'archive' });
// servers
add('rack', 48, 3, 1, 2, { panel: 'servers', i: 0 }); add('rack', 50, 3, 1, 2, { panel: 'servers', i: 1 }); add('rack', 52, 3, 1, 2, { panel: 'servers', i: 2 });
add('terminal', 50, 7, 3, 1, { panel: 'servers', lift: 10 }); add('rack', 54, 3, 1, 2, { panel: 'servers', i: 3 });
// library
add('shelf', 1, 17, 4, 1, { panel: 'library', seed: 1 }); add('shelf', 1, 20, 3, 1, { panel: 'library', seed: 2 }); add('plant', 9, 16);
add('readtable', 6, 22, 2, 1, { panel: 'library' });
// studio
add('easel', 15, 22, 1, 1, { panel: 'pitch', who: 'kai' }); add('easel', 20, 22, 1, 1, { panel: 'pitch', who: 'zoya' }); add('plant', 25, 16);
add('whiteboard', 24, 22, 1, 1, { panel: 'board:sol' });
// edit
add('couch', 30, 22, 2, 1, { panel: 'edit' });
// back room
add('rack', 39, 16, 1, 2, { panel: 'servers', i: 4 }); add('safe', 34, 22, 1, 1, { panel: 'back' });
// court
add('pew', 42, 21, 2, 1, { panel: 'court' }); add('pew', 45, 21, 2, 1, { panel: 'court' });
// shop
add('shopcounter', 50, 19, 4, 1, { panel: 'shop', lift: 10 }); add('display', 49, 22, 1, 1, { panel: 'shop' }); add('display', 54, 22, 1, 1, { panel: 'shop' });
// corridor break area
add('coffee', 1, 11, 1, 1, { panel: 'break' }); add('cooler', 3, 11, 1, 1, { panel: 'break' }); add('vending', 5, 11, 1, 1, { panel: 'vending' });
add('sofa', 10, 13, 2, 1, { panel: 'break' }); add('plant', 54, 11); add('plant', 14, 11);

const SPOTS = {
  coffee: [[1, 12], [2, 12]], cooler: [[3, 12], [4, 12]], vending: [[5, 12], [6, 12]], shop: [[51, 20], [52, 20], [50, 21]],
  wall: [[32, 11], [36, 11], [40, 11], [44, 11], [48, 11], [52, 11]], hall: [[32, 6], [35, 6], [33, 7]],
  library: [[2, 18], [3, 19], [4, 18], [5, 21]], bank: [[25, 7], [26, 8], [27, 7]], lounge: [[9, 12], [13, 12], [17, 12], [26, 12], [38, 12], [46, 12]],
  board: [[18, 3]], founderDoor: [[7, 9]], dispatch: [[10, 8], [11, 8]], servers: [[49, 6], [51, 6]],
};

// ---------- pathfinding (A*, 4-way) ----------
function findPath(sx, sy, tx, ty) {
  if (solid[ty]?.[tx] !== false) return null;
  const key = (x, y) => y * W + x, open = [[sx, sy]], came = new Map(), g = new Map([[key(sx, sy), 0]]);
  const f = new Map([[key(sx, sy), Math.abs(sx - tx) + Math.abs(sy - ty)]]);
  const inOpen = new Set([key(sx, sy)]);
  while (open.length) {
    let bi = 0; for (let i = 1; i < open.length; i++) if (f.get(key(...open[i])) < f.get(key(...open[bi]))) bi = i;
    const [cx, cy] = open.splice(bi, 1)[0]; inOpen.delete(key(cx, cy));
    if (cx === tx && cy === ty) {
      const path = [[cx, cy]]; let k = key(cx, cy);
      while (came.has(k)) { const p = came.get(k); path.unshift(p); k = key(...p); }
      return path.slice(1);
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H || solid[ny][nx]) continue;
      const ng = g.get(key(cx, cy)) + 1, nk = key(nx, ny);
      if (ng < (g.get(nk) ?? Infinity)) {
        came.set(nk, [cx, cy]); g.set(nk, ng); f.set(nk, ng + Math.abs(nx - tx) + Math.abs(ny - ty));
        if (!inOpen.has(nk)) { open.push([nx, ny]); inOpen.add(nk); }
      }
    }
  }
  return null;
}

// ---------- people ----------
const LOOKS = {
  atlas: { skin: '#c58c5c', hair: '#1a1a1a', style: 'short', shirt: '#2b3a67', pants: '#1c2340', extra: 'tie', ex: C.orange },
  mira: { skin: '#e0ac7e', hair: '#5a2e1a', style: 'long', shirt: '#e9e2d0', pants: '#3a3550', extra: 'scarf', ex: C.orange },
  kai: { skin: '#8d5a3b', hair: '#111111', style: 'spiky', shirt: '#1b1b22', pants: '#2a2a33', extra: 'stripe', ex: C.cobalt },
  zoya: { skin: '#c98d6a', hair: '#2a1410', style: 'bob', shirt: '#c33a3a', pants: '#1d1b25', extra: 'beret', ex: '#14131a' },
  juno: { skin: '#f0c39a', hair: '#d9a441', style: 'short', shirt: '#3f6f4f', pants: '#2a2734', extra: 'phones', ex: C.bone },
  hex: { skin: '#b07a52', hair: '#222222', style: 'hood', shirt: '#4a4a52', pants: '#26262c', extra: 'glasses', ex: '#9fe3ff' },
  vex: { skin: '#d8a27a', hair: '#dddddd', style: 'short', shirt: '#5a1418', pants: '#5a1418', extra: 'robe', ex: C.gold },
  noor: { skin: '#a86e4a', hair: '#1e1410', style: 'bun', shirt: '#2f7f7a', pants: '#2a2734', extra: 'cardigan', ex: '#1f5a56' },
  sol: { skin: '#9a6844', hair: '#141414', style: 'short', shirt: '#3b5166', pants: '#22252c', extra: 'beanie', ex: C.gold },
};
const DEFAULT_LOOK = { skin: '#c99a72', hair: '#2a2020', style: 'short', shirt: '#6a6a7a', pants: '#2a2734', extra: null };
const OUT = '#0c0a10';

class Person {
  constructor(data, at) {
    this.id = data.id; this.data = data; this.look = LOOKS[data.id] || DEFAULT_LOOK;
    this.desk = DESKS[data.id] || { seat: [20, 12], face: 'down' };
    this.tx = at[0]; this.ty = at[1]; this.x = (at[0] + 0.5) * T; this.y = (at[1] + 0.9) * T;
    this.path = []; this.dir = 'down'; this.pose = 'stand'; this.wait = Math.random() * 2; this.queue = [];
    this.bubble = null; this.walkT = 0; this.busyUntil = 0;
  }
  get working() { return working.has(this.id); }
  goto(tx, ty) {
    if (tx === this.tx && ty === this.ty) { this.path = []; return true; }
    const p = findPath(this.tx, this.ty, tx, ty); if (!p) return false;
    this.path = p; this.pose = 'stand'; return true;
  }
  say(msg, secs = 3, tone = '', label = '') { this.bubble = { msg, until: now + secs * 1000, tone, label }; }
  decide() {
    if (this.queue.length) {
      const job = this.queue.shift();
      if (job.say) this.say(job.say, job.sayFor || 3, job.tone, job.label);
      if (job.to && this.goto(...job.to)) { this.after = job; this.wait = 0; return; }
      this.after = null; this.wait = job.dur || 2; this.pose = job.pose || 'stand'; this.dir = job.dir || this.dir;
      if (job.then) job.then(this);
      return;
    }
    const seat = this.desk.seat;
    const night = hourNow() >= 1 && hourNow() < 6.5; // quiet hours; the office stays alive while you're up
    if (this.working || night) {
      if (this.tx !== seat[0] || this.ty !== seat[1]) { this.goto(...seat); this.after = { sit: true }; return; }
      this.pose = this.desk.face === 'down' ? 'sitfront' : 'sit'; this.wait = 2; this.sleeping = night && !this.working; return;
    }
    this.sleeping = false;
    const pick = weighted([
      ['desk', assigned.has(this.id) ? 7 : 3], ['coffee', 1.6], ['cooler', 1], ['vending', 0.7], ['lounge', 1.6], ['wall', 0.8], ['hall', 0.8], ['bank', 0.5],
      ['library', this.id === 'mira' ? 4 : 0.6], ['shop', 0.5], ['servers', this.id === 'sol' || this.id === 'hex' ? 1.5 : 0.1], ['chat', 2.2],
    ]);
    if (pick === 'desk') { this.goto(...seat); this.after = { sit: true, dur: 6 + Math.random() * 8 }; return; }
    if (pick === 'chat') {
      const others = [...people.values()].filter(p => p !== this && !p.working && !p.sleeping && !p.path.length && p.pose === 'stand' && !p.chatting && now > p.busyUntil);
      const other = others[Math.floor(Math.random() * others.length)];
      if (other) {
        const spots = [[other.tx + 1, other.ty], [other.tx - 1, other.ty], [other.tx, other.ty + 1]];
        const spot = spots.find(([x, y]) => solid[y]?.[x] === false);
        if (spot && this.goto(...spot)) { this.after = { dur: 7, chat: other }; other.busyUntil = now + 12000; return; }
      }
    }
    const list = SPOTS[pick] || SPOTS.lounge;
    const spot = list[Math.floor(Math.random() * list.length)];
    const faceUp = ['wall', 'library', 'coffee', 'cooler', 'vending', 'servers', 'shop'].includes(pick);
    if (this.goto(...spot)) this.after = { dur: 4 + Math.random() * 7, dir: faceUp ? 'up' : 'down', at: pick };
    else this.wait = 1;
  }
  arrive() {
    const a = this.after || {}; this.after = null;
    if (a.sit) { this.pose = this.desk.face === 'down' ? 'sitfront' : 'sit'; this.dir = this.desk.face; this.wait = a.dur || 2; return; }
    this.pose = a.pose || 'stand'; this.dir = a.dir || 'down'; this.wait = a.dur ?? 3;
    if (a.at === 'coffee' || a.at === 'vending') steam.push({ x: this.x, y: this.y - 14, born: now });
    if (a.chat) startChat(this, a.chat);
    if (a.then) a.then(this);
  }
  update(dt) {
    if (this.path.length) {
      const [nx, ny] = this.path[0], gx = (nx + 0.5) * T, gy = (ny + 0.9) * T;
      const speed = (this.data.status === 'probation' ? 30 : 44) * dt;
      const dx = gx - this.x, dy = gy - this.y, dist = Math.hypot(dx, dy);
      this.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
      this.walkT += dt;
      if (dist <= speed) { this.x = gx; this.y = gy; this.tx = nx; this.ty = ny; this.path.shift(); if (!this.path.length) this.arrive(); }
      else { this.x += dx / dist * speed; this.y += dy / dist * speed; }
      return;
    }
    this.wait -= dt;
    if (this.wait <= 0 && !this.chatting) {
      if ((this.pose === 'sit' || this.pose === 'sitfront') && this.working && !this.queue.length) { this.wait = 1; return; }
      this.decide();
    }
  }
  draw(g, ox = null, oy = null) {
    const L = this.look, x = Math.round(ox ?? this.x), y = Math.round(oy ?? this.y);
    const probation = this.data.status === 'probation';
    const shirt = probation ? '#6b6b70' : L.shirt;
    const moving = this.path.length > 0 && ox == null, step = moving ? Math.floor(this.walkT * 8) % 2 : 0;
    const sit = ox == null && this.pose === 'sit', sitFront = ox == null && this.pose === 'sitfront';
    const bob = moving ? (Math.floor(this.walkT * 8) % 2 ? -1 : 0) : (sit || sitFront ? 0 : Math.round(Math.sin(now / 600 + this.id.length) * 0.4));
    if (ox == null) { g.fillStyle = 'rgba(0,0,0,.32)'; g.fillRect(x - 5, y - 1, 10, 2); g.fillRect(x - 4, y - 2, 8, 4); }
    const by = (sit || sitFront ? y + 3 : y) + bob;
    // outline pass: a dark 1px silhouette makes the sprite read at any zoom
    if (!sit && !sitFront) R(x - 5, by - 6, 10, 6, OUT, g);
    R(x - 6, by - 13, 12, 9, OUT, g); R(x - 7, by - 13, 1, 6, OUT, g); R(x + 6, by - 13, 1, 6, OUT, g);
    const dozing = this.sleeping || this.mood === 'asleep';
    const hy0 = by - 18 + (dozing ? 2 : 0);
    R(x - 5, hy0 - 2, 10, 9, OUT, g);
    if (!sit && !sitFront) {
      if (L.extra === 'robe') { R(x - 5, by - 7, 10, 7, shirt, g); R(x - 5, by - 7, 10, 1, L.ex, g); }
      else {
        R(x - 4, by - 5 - (step ? 1 : 0), 3, 5 + (step ? 1 : 0), L.pants, g); R(x + 1, by - 5 - (step ? 0 : 1), 3, 5 + (step ? 0 : 1), L.pants, g);
        R(x - 4, by - 1, 3, 1, '#0c0b10', g); R(x + 1, by - 1, 3, 1, '#0c0b10', g);
      }
    }
    R(x - 5, by - 12, 10, 7, shirt, g);
    R(x - 5, by - 12, 10, 1, 'rgba(255,255,255,.14)', g); R(x - 5, by - 6, 10, 1, 'rgba(0,0,0,.25)', g);
    if (L.extra === 'stripe' && !probation) R(x - 5, by - 9, 10, 1, L.ex, g);
    if (L.extra === 'cardigan' && !probation) { R(x - 5, by - 12, 2, 7, L.ex, g); R(x + 3, by - 12, 2, 7, L.ex, g); }
    if (L.extra === 'tie' && this.dir !== 'up' && !sit) R(x, by - 12, 1, 5, L.ex, g);
    if (L.extra === 'beanie' && this.dir !== 'up' && !sit) R(x - 3, by - 11, 1, 5, L.ex, g);
    const typing = sit && this.working && !dozing && !this.mood, armUp = typing && Math.floor(now / 160 + hash(this.id.length) * 9) % 2;
    R(x - 6, by - 12 - (armUp ? 1 : 0), 1, 5, shirt, g); R(x + 5, by - 12 - (typing && !armUp ? 1 : 0), 1, 5, shirt, g);
    if (this.dir !== 'up' || sit) { R(x - 6, by - 7, 1, 1, L.skin, g); R(x + 5, by - 7, 1, 1, L.skin, g); }
    const hy = hy0;
    R(x - 4, hy, 8, 6, L.skin, g); R(x - 4, hy + 5, 8, 1, 'rgba(0,0,0,.15)', g);
    const back = this.dir === 'up' || sit;
    if (L.style === 'hood') { R(x - 5, hy - 1, 10, 3, shirt, g); R(x - 5, hy, 1, 6, shirt, g); R(x + 4, hy, 1, 6, shirt, g); if (back) R(x - 4, hy, 8, 6, shirt, g); }
    else {
      R(x - 4, hy - 1, 8, 3, L.hair, g);
      if (L.style === 'long') { R(x - 5, hy, 2, 8, L.hair, g); R(x + 3, hy, 2, 8, L.hair, g); }
      if (L.style === 'bob') { R(x - 5, hy, 2, 5, L.hair, g); R(x + 3, hy, 2, 5, L.hair, g); }
      if (L.style === 'spiky') { R(x - 3, hy - 2, 1, 1, L.hair, g); R(x, hy - 2, 1, 1, L.hair, g); R(x + 2, hy - 2, 1, 1, L.hair, g); }
      if (L.style === 'bun') R(x - 1, hy - 3, 3, 2, L.hair, g);
      if (back) R(x - 4, hy, 8, 5, L.hair, g);
    }
    if (L.extra === 'beret') R(x - 4, hy - 2, 8, 2, L.ex, g);
    if (L.extra === 'beanie') { R(x - 4, hy - 2, 8, 3, L.ex, g); R(x - 4, hy, 8, 1, '#b08a2a', g); }
    if (L.extra === 'scarf' && !probation) R(x - 4, by - 13, 8, 2, L.ex, g);
    if (L.extra === 'phones') { R(x - 5, hy + 1, 1, 3, '#333', g); R(x + 4, hy + 1, 1, 3, '#333', g); R(x - 4, hy - 2, 8, 1, '#333', g); }
    if (!back) {
      const side = this.dir === 'left' ? -1 : this.dir === 'right' ? 1 : 0;
      const blink = Math.floor((now + this.id.length * 900) / 150) % 30 === 0;
      const eye = '#1a1210';
      if (dozing || blink) { R(x - 2, hy + 3, 2, 1, eye, g); R(x + 1, hy + 3, 2, 1, eye, g); }
      else if (side) R(x + side * 2, hy + 2, 1, 2, eye, g);
      else { R(x - 2, hy + 2, 1, 2, eye, g); R(x + 1, hy + 2, 1, 2, eye, g); }
      R(x - 3, hy + 4, 1, 1, 'rgba(255,120,120,.35)', g); R(x + 2, hy + 4, 1, 1, 'rgba(255,120,120,.35)', g);
      if (L.extra === 'glasses') { R(x - 3, hy + 2, 3, 1, L.ex, g); R(x + 1, hy + 2, 3, 1, L.ex, g); }
    }
    if (probation) R(x + 3, by - 11, 2, 2, C.red, g);
    if (ox == null) this.head = [x, hy - 3];
  }
}
function weighted(list) { const t = list.reduce((a, [, w]) => a + w, 0); let r = Math.random() * t; for (const [k, w] of list) { if ((r -= w) <= 0) return k; } return list[0][0]; }

// ---------- world state ----------
let S = null, now = performance.now(), lastEvent = 0, eventRate = 0;
const people = new Map(), working = new Set(), assigned = new Set(), particles = [], floaters = [], steam = [], papers = [], motes = [];
const chatLog = [];
// Live Claude Code sessions, fed by hooks (engine/hook.mjs) and streamed as 'live'. Times use the server clock.
let LIVE = { sessions: [], shells: [], approvals: [], now: null }, skew = 0;
let REPLAY = null; // day replay: { from, to, t, playing, speed, data, real }
const srvNow = () => REPLAY ? REPLAY.t : Date.now() + skew;
const ts = t => Date.parse(String(t).replace(' ', 'T') + 'Z');
const RANK = { needs_you: 5, shell: 4, running: 3, disconnected: 2, idle: 1, ended: 0 };
function liveOf(id) {
  let best = null;
  for (const s of LIVE.sessions) if (s.employee === id && (!best || RANK[s.status] > RANK[best.status] || (RANK[s.status] === RANK[best.status] && s.last_at > best.last_at))) best = s;
  return best;
}
const shellOf = id => LIVE.shells.find(x => x.employee === id && x.status === 'running');
function setLive(l) {
  if (!l) return;
  LIVE = l; if (l.now) skew = ts(l.now) - Date.now();
  // 'working' means a live Claude Code session is doing something right now. An open order alone is only 'assigned'.
  working.clear(); assigned.clear();
  for (const o of S?.orders || []) if (['working', 'revision'].includes(o.status)) o.staff.concat(o.maker).forEach(id => assigned.add(id));
  const before = new Set(working);
  for (const x of LIVE.sessions) if (['running', 'shell', 'needs_you'].includes(x.status) && x.employee) working.add(x.employee);
  // a session just went live: drop whatever errand they were on and head to the desk now
  for (const id of working) if (!before.has(id)) { const p = people.get(id); if (p) { p.queue.length = 0; p.after = null; p.chatting = false; if (p.path.length > 1) p.path.length = 1; p.wait = 0; } }
  renderNeeds(); renderLimits();
}
const ktok = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(n || 0);
const dur = ms => ms == null ? '' : ms < 1000 ? `${ms}ms` : ms < 60000 ? `${(ms / 1000).toFixed(1)}s` : ms >= 3600e3 ? `${Math.floor(ms / 3600e3)}h ${Math.floor(ms / 60e3) % 60}m` : `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
// Waiting on a shell: popcorn, then arms crossed at 3 minutes, cobwebs at 10, asleep at 25.
const SHELL_MOOD = ms => ms < 180e3 ? ['🍿', 'popcorn', 'popcorn'] : ms < 600e3 ? ['🙅', 'arms crossed', 'arms'] : ms < 1500e3 ? ['🕸', 'cobwebs', 'webs'] : ['💤', 'asleep', 'asleep'];
// A long foreground command counts as a shell wait too (Bash or PowerShell running for 15 s or more).
const FG_SHELL = /^(Bash|PowerShell)\b/;
function shellWait(id) {
  const x = liveOf(id); if (!x) return null;
  if (x.status === 'shell') { const sh = shellOf(id); return { ms: sh ? srvNow() - ts(sh.started_at) : 0, command: sh ? String(sh.command) : '' }; }
  if (x.status === 'running' && FG_SHELL.test(x.tool || '') && x.tool_at) { const ms = srvNow() - ts(x.tool_at); if (ms >= 15000) return { ms, command: x.tool.replace(FG_SHELL, '').replace(/^:\s*/, '') }; }
  return null;
}
const limitBack = () => LIVE.limit?.until ? localTime(LIVE.limit.until) : 'after the reset';
function chipFor(id) {
  const x = liveOf(id);
  if (LIVE.limit?.employees?.includes(id) && (!x || !['running', 'shell', 'needs_you'].includes(x.status))) return { cls: 'lost', html: `🔋 <b>Out of tokens</b> · back ${esc(limitBack())}`, title: LIVE.limit.text };
  if (!x) return null;
  if (x.foreign) return { cls: 'lost', html: '⚠ <b>Other Claude account</b> · prompts blocked', title: 'This session is not signed in to your account. Run claude auth login with your account.' };
  const tag = x.order_id ? `#${x.order_id}` : (x.agent_type ? x.agent_type : 'session');
  const tok = `${ktok(x.tokens)} tok`;
  if (x.status === 'needs_you' && REPLAY) return { cls: 'needs', html: `✋ <b>Waited on you</b> · ${esc(String(x.wait || '').replace(/^AskUserQuestion:\s*/, '').slice(0, 40))}` };
  const shw = shellWait(id);
  if (shw && x.status === 'running') { const [e, w] = SHELL_MOOD(shw.ms); return { cls: 'shell', html: `${e} ${esc(tag)} · ${esc(shw.command.slice(0, 28))} · <b>${dur(shw.ms)}</b>`, title: w }; }
  if (x.status === 'needs_you') { const a = LIVE.approvals.find(a => a.session_id === x.id); return { cls: 'needs', html: a ? `✋ <b>Needs you</b> · ${esc(a.tool + (a.input ? ': ' + shortInput(a.input) : ''))}` : '✋ <b>Needs you</b> · answer in the terminal', click: a ? 'needs' : '' }; }
  if (x.status === 'shell') { const sh = shellOf(id); const ms = sh ? srvNow() - ts(sh.started_at) : 0; const [e, w] = SHELL_MOOD(ms);
    return { cls: 'shell', html: `${e} ${esc(tag)} · shell ${esc(sh ? String(sh.command).slice(0, 28) : '')} · <b>${dur(ms)}</b>`, title: w }; }
  if (x.status === 'running') {
    const t = x.tool ? `${esc(x.tool)} · <b>${dur(srvNow() - ts(x.tool_at))}</b>` : x.last_tool ? `thinking · last ${esc(x.last_tool)} ${dur(x.last_ms)}` : 'thinking';
    return { cls: 'run', html: `<i class="dot"></i>${esc(tag)} · ${t} · ${tok}` };
  }
  if (x.status === 'disconnected') return { cls: 'lost', html: `⚠ ${esc(tag)} · disconnected · silent ${dur(srvNow() - ts(x.last_at))}` };
  if (x.status === 'idle') return { cls: 'idle', html: `${esc(tag)} · ${x.open ? 'open, ' : ''}waiting for a prompt · ${tok}`, title: x.open ? 'Claude Code reports this session open' : '' };
  if (x.status === 'ended') return { cls: 'ended', html: `Session ended · ${tok}` };
  return null;
}
function shortInput(j) { try { const o = JSON.parse(j); return String(o.command || o.file_path || o.url || o.pattern || '').replace(/\s+/g, ' ').slice(0, 40); } catch { return ''; } }
const fx = { court: null, courtCard: null, lobbyFlash: 0, dispatch: 0 };
const HOUR = new URLSearchParams(location.search).get('hour'); // ?hour=10 previews daylight
const hourNow = () => { if (HOUR != null) return Number(HOUR); const d = new Date(); return d.getHours() + d.getMinutes() / 60; };

async function loadState(first = false) {
  const res = await fetch('/api/state', { cache: 'no-store' });
  S = await res.json();
  if (REPLAY) REPLAY.real = S.live; else setLive(S.live);
  for (const e of S.employees) {
    let p = people.get(e.id);
    if (!p) {
      const seat = (DESKS[e.id] || { seat: [20, 12] }).seat;
      p = new Person(e, first ? seat : [0, 12]);
      if (first) { p.pose = (DESKS[e.id]?.face === 'down') ? 'sitfront' : 'sit'; p.wait = 1 + Math.random() * 5; }
      people.set(e.id, p);
    }
    p.data = e;
  }
  if (first) lastEvent = S.last_event;
  renderStats();
  if (panelState && !panelState.sticky) autoRefresh();
}

// ---------- conversations: two idle employees meet; the server supplies a line from real memory / ledger ----------
async function startChat(a, b) {
  a.chatting = b.chatting = true;
  a.dir = a.x < b.x ? 'right' : 'left'; b.dir = a.x < b.x ? 'left' : 'right'; b.pose = 'stand';
  try {
    const c = await (await fetch(`/api/chatter?a=${a.id}&b=${b.id}`)).json();
    if (c.a) {
      a.say(c.a, 4.5, '', `${c.from} → ${c.to}`);
      chatLog.unshift({ at: new Date(), from: a.id, to: b.id, a: c.a, b: c.b, source: c.source });
      chatLog.length = Math.min(chatLog.length, 40);
      setTimeout(() => { b.say(c.b, 3.5, '', `${c.to}`); }, 4200);
    }
  } catch { /* offline: no fake lines */ }
  setTimeout(() => { a.chatting = b.chatting = false; a.wait = 1; b.wait = 2 + Math.random() * 3; }, 8200);
}

// ---------- events -> animation ----------
const VAULT = [26.5 * T, 2.2 * T];
const deskPoint = id => { const d = DESKS[id]; return d ? [(d.desk[0] + d.desk[2] / 2) * T, d.desk[1] * T - 4] : [PW / 2, PH / 2]; };
const PLACE = { vending: 'vending', shop: 'shop', desk: 'shop' };
function onEvent(ev) {
  const p = people.get(ev.employee), d = ev.data || {};
  eventRate = Math.min(1, eventRate + 0.25);
  switch (ev.type) {
    case 'sess_say': if (p) p.say(String(d.text).split('\n')[0].slice(0, 140), 6, '', 'update'); if (dmThread[ev.employee]) loadThread(ev.employee).then(() => panelState?.key === 'comms:dm' && refreshPanel()); break;
    case 'dm_delivered': if (dmThread[ev.employee]) loadThread(ev.employee).then(() => panelState?.key === 'comms:dm' && refreshPanel()); if (p) p.say('Got your message.', 3, 'ok', 'from you'); break;
    case 'shell_completed': burst(ev.employee, true); break;
    case 'shell_failed': burst(ev.employee, false); break;
    case 'sess_ended': if (p) p.say(`Session ended · ${ktok(d.tokens)} tok`, 4, 'gold', 'claude code'); break;
    case 'sess_needs_you': if (p) p.say(`Can I run ${d.tool || 'this'}?`, 5, 'out', 'needs you'); break;
    case 'handoff_refused': if (p) p.say(`Handoff refused: ${d.unsupported} claim${d.unsupported > 1 ? 's' : ''} without evidence`, 5, 'out', 'ledger'); break;
    case 'handoff': if (p) p.say(`Handed off ${d.claims} claims with evidence`, 4, 'ok', `#${ev.order_id}`); break;
    case 'order_opened': {
      fx.dispatch = now + 4000;
      const from = [10.5 * T, 6 * T];
      (d.staff || [ev.employee]).forEach((id, i) => papers.push({ a: from, b: deskPoint(id), t: -i * 0.25, dur: 1.4, id }));
      const atlas = people.get('atlas');
      if (atlas) { atlas.queue.length = 0; atlas.queue.push({ to: SPOTS.board[0], dir: 'up', dur: 3, say: `Routing order #${ev.order_id}`, label: 'Atlas' }); }
      break;
    }
    case 'order_started':
      for (const id of (S?.orders.find(o => o.id === ev.order_id)?.staff || [ev.employee])) { const q = people.get(id); if (q) { q.queue.length = 0; q.say(`Starting #${ev.order_id}`, 3); } }
      break;
    case 'purchase':
      if (p) {
        const where = SPOTS[PLACE[d.place] || 'vending'] || SPOTS.vending;
        p.queue.push({ to: where[Math.floor(Math.random() * where.length)], dir: 'up', dur: 3, then: q => q.say(`Bought ${d.name} · −${d.cost} CR`, 3.5, 'gold') });
      }
      break;
    case 'memory_updated': {
      const noor = people.get('noor');
      if (noor && p) {
        const seat = DESKS[ev.employee]?.seat || [20, 12];
        const near = [[seat[0], seat[1] + 1], [seat[0] + 1, seat[1]], [seat[0] - 1, seat[1]]].find(([x, y]) => solid[y]?.[x] === false) || seat;
        noor.queue.length = 0;
        noor.queue.push({ to: near, dur: 3, then: q => q.say(`Lesson filed for ${p.data.name}`, 3.5, 'ok', 'Noor') }, { to: DESKS.noor.seat, dur: 2 });
      }
      break;
    }
    case 'prediction':
      fx.courtCard = { guess: d.guess, at: now, flipped: null };
      if (p) { p.queue.length = 0; p.queue.push({ to: DESKS.vex.seat, pose: 'sitfront', dir: 'down', dur: 3, say: 'Prediction sealed', tone: 'gold' }); }
      break;
    case 'prediction_scored':
      if (fx.courtCard) fx.courtCard.flipped = d.correct; else fx.courtCard = { at: now, flipped: d.correct };
      break;
    case 'accepted':
      fx.court = { color: C.green, until: now + 3500 };
      if (p) p.say(d.said ? `Accepted: “${d.said}”` : 'Accepted', 4, 'ok');
      break;
    case 'rejected':
      fx.court = { color: C.red, until: now + 3500 };
      if (p) { p.say(d.said ? `Rejected: “${d.said}”` : 'Rejected', 4, 'out'); p.queue.push({ to: SPOTS.wall[Math.floor(Math.random() * 4)], dir: 'up', dur: 4 }); }
      break;
    case 'coins_in': if (p) coinBurst(VAULT, p, d.amount, C.gold); break;
    case 'coins_out': if (p && d.kind !== 'purchase') coinBurst(null, p, d.amount, C.red); break;
    case 'probation': if (p) p.say('On probation', 4, 'out'); break;
    case 'founder_repeat': {
      fx.lobbyFlash = now + 4000;
      const noor = people.get('noor');
      if (noor) noor.queue.push({ to: SPOTS.wall[1], dir: 'up', dur: 4, say: 'Repeat logged', tone: 'out' });
      break;
    }
    case 'transferred': if (p) p.say(`Taking over #${ev.order_id}`, 3); break;
  }
  pushTicker(ev);
}
function coinBurst(from, p, amount, color) {
  const head = p.head || [p.x, p.y - 20];
  const a = from || head, b = from ? head : VAULT;
  const n = Math.min(12, Math.max(3, Math.round(Math.abs(amount) / 10)));
  for (let i = 0; i < n; i++) particles.push({ a, b, t: -i * 0.08, dur: 0.9 + Math.random() * 0.3, color, arc: 20 + Math.random() * 30 });
  floaters.push({ x: head[0], y: head[1] - 4, text: (amount > 0 ? '+' : '') + amount, color, born: now });
}

// ---------- static background: floors, walls, ambient occlusion (drawn once) ----------
function buildBackground() {
  const g = bctx;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = kind[y][x], px = x * T, py = y * T;
    if (k === '.' || k === 'C' || (k === 'D' && (y === 10 || x === 0))) {
      const room = ROOM[roomOf[y][x]];
      const fl = k === 'C' || !room ? 'corridor' : room.floor, pal = FLOORS[fl];
      R(px, py, T, T, (x + y) % 2 ? pal[0] : pal[1], g);
      if (fl === 'wood' || fl === 'oak') { R(px, py + ((x % 2) ? 5 : 11), T, 1, pal[2], g); R(px + ((y % 3) * 5), py, 1, T, pal[2], g); if (hash(x * 7 + y * 13) > 0.8) R(px + 9, py + 2, 1, 2, pal[2], g); }
      else if (fl === 'marble') { if (hash(x * 31 + y * 7) > 0.6) R(px + 3, py + 6, 7, 1, pal[2], g); R(px, py, T, 1, pal[2], g); R(px, py, 1, T, pal[2], g); R(px + 2, py + 2, 3, 1, 'rgba(255,255,255,.35)', g); }
      else if (fl === 'carpet' || fl === 'red') { if ((x + y) % 4 === 0) R(px + 7, py + 7, 2, 2, pal[2], g); }
      else if (fl === 'tech') { R(px, py, T, 1, pal[2], g); R(px, py, 1, T, pal[2], g); if (hash(x + y * 3) > 0.7) R(px + 5, py + 5, 6, 6, '#22333a', g); }
      else if (fl === 'tile') { R(px, py, T, 1, pal[2], g); R(px, py, 1, T, pal[2], g); R(px + 8, py, 1, T, pal[2], g); R(px, py + 8, T, 1, pal[2], g); }
      else { R(px, py + 15, T, 1, pal[2], g); if (hash(x * 3 + y * 11) > 0.85) R(px + 4, py + 9, 2, 1, pal[2], g); }
      if (k === 'C' && y === 12 && x % 2) R(px + 4, py + 7, 8, 1, 'rgba(255,106,43,.10)', g);
    }
  }
  for (const d of doors) if (d.y === 14) for (const x of d.xs) { R(x * T, 14 * T, T, 2 * T, FLOORS.corridor[1], g); R(x * T, 15 * T + 8, T, 8, FLOORS[ROOM[d.room].floor][0], g); }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (kind[y][x] === 'X') {
    R(x * T, y * T, T, T, C.void, g);
    if (kind[y + 1]?.[x] && kind[y + 1][x] !== 'X') R(x * T, y * T + T - 3, T, 3, '#1e1b26', g);
    if (kind[y][x - 1] && kind[y][x - 1] !== 'X' && kind[y][x - 1] !== 'F') R(x * T, y * T, 2, T, '#1e1b26', g);
    if (kind[y][x + 1] && kind[y][x + 1] !== 'X' && kind[y][x + 1] !== 'F') R(x * T + T - 2, y * T, 2, T, '#1e1b26', g);
  }
  for (const r of ROOMS) {
    const fy = ROW[r.row].face[0] * T, x0 = r.x0 * T, w = (r.x1 - r.x0 + 1) * T;
    R(x0, fy, w, 2 * T, r.paper, g); R(x0, fy, w, 4, C.cap, g); R(x0, fy + 4, w, 1, 'rgba(255,255,255,.06)', g);
    R(x0, fy + 2 * T - 4, w, 4, C.base, g); R(x0, fy + 2 * T - 5, w, 1, 'rgba(255,255,255,.07)', g);
    for (let i = 0; i < w; i += 8) R(x0 + i, fy + 5, 1, 2 * T - 10, 'rgba(255,255,255,.03)', g);
  }
  R(T, 10 * T, (W - 2) * T, T, '#35313f', g); R(T, 10 * T, (W - 2) * T, 3, C.cap, g); R(T, 11 * T - 3, (W - 2) * T, 3, C.base, g);
  for (const d of doors) if (d.y === 10) for (const x of d.xs) R(x * T, 10 * T, T, T, FLOORS[ROOM[d.room].floor][0], g);
  for (const d of doors) if (d.y === 14) for (const x of d.xs) { R(x * T, 14 * T, T, 2 * T, FLOORS.corridor[1], g); R(x * T, 15 * T + 8, T, 8, FLOORS[ROOM[d.room].floor][0], g); R(x * T, 14 * T, T, 2, C.cap, g); }
  R(0, 12 * T, 3, T, FLOORS.corridor[0], g);
  // ambient occlusion: floors darken where they meet walls
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = kind[y][x]; if (!(k === '.' || k === 'C')) continue;
    const up = kind[y - 1]?.[x];
    if (up === 'F' || up === 'X') { R(x * T, y * T, T, 2, 'rgba(0,0,0,.34)', g); R(x * T, y * T + 2, T, 2, 'rgba(0,0,0,.18)', g); R(x * T, y * T + 4, T, 2, 'rgba(0,0,0,.08)', g); }
    if (kind[y][x - 1] === 'X') { R(x * T, y * T, 2, T, 'rgba(0,0,0,.28)', g); R(x * T + 2, y * T, 2, T, 'rgba(0,0,0,.1)', g); }
    if (kind[y][x + 1] === 'X') { R(x * T + T - 2, y * T, 2, T, 'rgba(0,0,0,.28)', g); R(x * T + T - 4, y * T, 2, T, 'rgba(0,0,0,.1)', g); }
    if (kind[y + 1]?.[x] === 'X' || kind[y + 1]?.[x] === 'F') R(x * T, y * T + T - 2, T, 2, 'rgba(0,0,0,.2)', g);
  }
}

// ---------- sky, windows, skyline ----------
function sky() {
  const h = hourNow();
  if (h >= 7 && h < 17) return { top: '#7db8f5', bottom: '#cfe6ff', night: false, sun: true };
  if (h >= 17 && h < 19.5) return { top: '#ff8f5a', bottom: '#6a3d7a', night: false, dusk: true };
  if (h >= 5 && h < 7) return { top: '#f2a37a', bottom: '#4a4f8a', night: false, dusk: true };
  return { top: '#0b1230', bottom: '#1a2250', night: true };
}
function windowAt(tx, ty, w = 2) {
  const s = sky(), x = tx * T + 2, y = ty * T + 5, ww = w * T - 4;
  R(x - 2, y - 2, ww + 4, 23, '#0c0b10'); R(x - 2, y + 20, ww + 4, 2, '#3a3440');
  for (let i = 0; i < 19; i++) R(x, y + i, ww, 1, i < 10 ? s.top : s.bottom);
  if (s.night) for (let i = 0; i < 7; i++) { const h1 = hash(tx * 13 + i * 7); if ((Math.floor(now / 700) + i) % 9) R(x + Math.floor(h1 * ww), y + Math.floor(hash(i + tx) * 8), 1, 1, '#ffffff'); }
  // skyline
  for (let i = 0; i < ww; i += 4) {
    const bh = 4 + Math.floor(hash(tx * 31 + i) * 9);
    R(x + i, y + 19 - bh, 4, bh, s.night ? '#141a33' : s.dusk ? '#3a2a4a' : '#7d93b5');
    if (s.night && hash(i * 7 + tx) > 0.5) R(x + i + 1, y + 19 - bh + 2, 1, 1, '#ffd27a');
  }
  R(x + ww / 2, y, 1, 19, '#0c0b10'); R(x, y + 9, ww, 1, '#0c0b10');
  R(x, y, ww, 1, 'rgba(255,255,255,.25)');
}

// ---------- dynamic wall decor ----------
function stageOf(o) { return o.status === 'queued' ? 0 : ['working', 'revision', 'transfer'].includes(o.status) ? 1 : 2; }
function drawFaceDecor() {
  const g = wctx;
  windowAt(1, 0); windowAt(11, 0, 2); windowAt(21, 0); windowAt(43, 0);
  // founder: pipeline board (queued / working / review / done), one card per real order
  const bx = 3 * T + 4, by = 3, bw = 7 * T + 8;
  R(bx - 2, by - 1, bw + 4, 27, '#2a2018'); R(bx, by, bw, 24, '#efe8d8');
  const cols = ['QUEUED', 'WORKING', 'REVIEW', 'DONE'], cw = bw / 4;
  const orders = S?.orders || [], done = (S?.history || []).filter(h => h.verdict === 'accept').slice(0, 6);
  cols.forEach((c, i) => {
    text(c, bx + i * cw + 2, by + 2, '#6f685b'); if (i) R(bx + i * cw, by + 1, 1, 22, '#d6cdb9');
    const list = i < 3 ? orders.filter(o => stageOf(o) === i) : done;
    list.slice(0, 8).forEach((o, k) => {
      const cx = bx + i * cw + 2 + (k % 3) * 9, cy = by + 9 + Math.floor(k / 3) * 5;
      R(cx, cy, 8, 4, (LOOKS[o.maker] || DEFAULT_LOOK).shirt); R(cx, cy, 8, 1, 'rgba(255,255,255,.3)');
      if (i === 2 && o.status === 'founder' && Math.floor(now / 400) % 2) R(cx - 1, cy - 1, 10, 6, 'rgba(255,106,43,.5)');
    });
  });
  // founder clock (real time)
  const ck = [13 * T + 7, 10], d = new Date(), hr = (d.getHours() % 12 + d.getMinutes() / 60) / 12 * Math.PI * 2, mn = d.getMinutes() / 60 * Math.PI * 2;
  g.fillStyle = '#1a1612'; disc(g, ck[0], ck[1] + 8, 7); g.fillStyle = '#efe8d8'; disc(g, ck[0], ck[1] + 8, 6);
  R(ck[0] + Math.round(Math.sin(hr) * 3), ck[1] + 8 - Math.round(Math.cos(hr) * 3), 1, 1, '#1a1612'); R(ck[0], ck[1] + 8, 1, 1, '#1a1612');
  for (let i = 1; i <= 4; i++) R(ck[0] + Math.round(Math.sin(mn) * i), ck[1] + 8 - Math.round(Math.cos(mn) * i), 1, 1, C.orange);
  // front office: Atlas's routing board
  R(16 * T + 2, 5, 4 * T, 22, '#7a5a3a'); R(16 * T + 2, 5, 4 * T, 1, '#9a7a52'); text('ROUTING', 16 * T + 5, 7, C.bone);
  orders.slice(0, 10).forEach((o, i) => {
    const cx = 16 * T + 5 + (i % 5) * 11, cy = 14 + Math.floor(i / 5) * 7;
    R(cx, cy, 9, 6, o.status === 'founder' ? '#ffe2b0' : o.status === 'queued' ? '#d8d0ff' : C.bone);
    R(cx + 4, cy - 1, 2, 2, (LOOKS[o.maker] || DEFAULT_LOOK).shirt); R(cx + 1, cy + 3, 6, 1, '#8a8478');
  });
  // bank vault
  const vx = 26 * T, vy = 3;
  R(vx - 1, vy - 1, 20, 27, '#3a372e'); R(vx, vy, 18, 25, '#6f6c64'); R(vx + 2, vy + 2, 14, 21, '#8d8a80');
  g.fillStyle = C.gold; disc(g, vx + 9, vy + 12, 4); g.fillStyle = '#8d8a80'; disc(g, vx + 9, vy + 12, 2);
  const spin = now / 900; R(vx + 9 + Math.round(Math.cos(spin) * 3), vy + 12 + Math.round(Math.sin(spin) * 3), 1, 1, '#fff6c8');
  text('VAULT', 24 * T + 4, 8, C.gold);
  // hall: portraits of the top three earners
  const top = S?.hall?.top_earners || [];
  [31, 34, 36].forEach((tx, i) => {
    const x = tx * T, y = 5;
    R(x - 2, y - 2, 20, 25, C.goldDark); R(x - 1, y - 1, 18, 23, C.gold); R(x, y, 16, 21, '#24151a');
    const who = top[i]?.employee;
    if (who && people.get(who)) { g.save(); g.beginPath(); g.rect(x, y, 16, 21); g.clip(); portrait(people.get(who), g, x + 8, y + 28); g.restore(); }
    else text('?', x + 7, y + 8, C.goldDark);
    R(x + 4, y + 23, 8, 2, '#5a4020'); text(String(i + 1), x + 7, y + 23, C.gold);
  });
  // archive: rules board
  R(39 * T + 4, 5, 3 * T + 8, 22, '#1b2a50'); text('RULES', 39 * T + 7, 7, '#9fb4ff');
  (S?.rules || []).slice(0, 18).forEach((r, i) => R(39 * T + 7 + (i % 9) * 6, 14 + Math.floor(i / 9) * 6, 4, 4, r.status === 'proposed' ? '#ffd27a' : '#cdd8ff'));
  // servers: wall display with live numbers from the server
  const sv = S?.system;
  R(47 * T + 4, 4, 7 * T, 23, '#071012'); R(47 * T + 5, 5, 7 * T - 2, 21, '#0b1a1d');
  text('LEDGER', 47 * T + 8, 7, C.cyan);
  text(`EV ${sv?.events ?? 0}`, 47 * T + 8, 14, '#9ff0e6'); text(`TX ${sv?.tx ?? 0}`, 47 * T + 8, 20, '#9ff0e6');
  for (let i = 0; i < 18; i++) { const h1 = 2 + Math.floor((Math.sin(now / 400 + i * 0.8) * 0.5 + 0.5) * (4 + eventRate * 8)); R(50 * T + 4 + i * 3, 24 - h1, 2, h1, i % 4 ? '#2a8a80' : C.cyan); }
  // library: books along the wall
  for (let x = 1 * T + 2; x < 10 * T - 2; x += 3) { if (kind[14][Math.floor(x / T)] === 'D' || kind[14][Math.floor((x + 2) / T)] === 'D') continue; const s = hash(x); R(x, 14 * T + 6 + Math.floor(s * 4), 2, 10 - Math.floor(s * 4), ['#7b2f2f', '#2f4f7b', '#7b6a2f', '#2f6b4f', '#5a3a6b'][Math.floor(s * 5)]); }
  for (let x = 1 * T + 2; x < 10 * T - 2; x += 3) { if (kind[14][Math.floor(x / T)] === 'D' || kind[14][Math.floor((x + 2) / T)] === 'D') continue; const s = hash(x + 99); R(x, 14 * T + 19 + Math.floor(s * 3), 2, 9 - Math.floor(s * 3), ['#6b2f2f', '#2f3f6b', '#6b5a2f', '#2f5b3f'][Math.floor(s * 4)]); }
  for (const [a, b] of [[1, 4], [6, 10]]) { R(a * T, 14 * T + 16, (b - a) * T, 2, '#4b3322'); R(a * T, 14 * T + 28, (b - a) * T, 2, '#4b3322'); }
  // studio: pitch boards light up while someone works
  [[12, 'kai'], [14, 'zoya'], [20, 'sol']].forEach(([tx, who]) => {
    const x = tx * T + 2, y = 14 * T + 6, on = working.has(who);
    R(x, y, 28, 20, '#d8d2c4'); R(x + 1, y + 1, 26, 18, on ? '#2b2440' : '#e9e3d6');
    if (on) { R(x + 2, y + 9, 24, 9, who === 'zoya' ? '#c33a3a' : who === 'sol' ? '#3b5166' : C.orange); R(x + 4, y + 3, 12, 2, C.bone); R(x + 4, y + 6, 8, 1, C.boneDim); }
    else { R(x + 4, y + 4, 10, 1, '#b8b0a0'); R(x + 4, y + 7, 16, 1, '#c8c0b0'); }
  });
  // edit suite monitors with a running timeline when Juno works
  [27, 31].forEach(tx => {
    const x = tx * T + 4, y = 14 * T + 5, on = working.has('juno');
    R(x, y, 26, 18, '#0a0a0e'); R(x + 1, y + 1, 24, 16, on ? '#16142a' : '#111016');
    if (on) for (let i = 0; i < 4; i++) R(x + 2 + ((now / 30 + i * 13) % 18), y + 4 + i * 3, 6, 2, ['#8f6bff', '#ff6a2b', '#46c37b', '#2f5bff'][i]);
  });
  // back room: corkboard with string
  const kx = 34 * T + 2, ky = 14 * T + 5;
  R(kx, ky, 2 * T - 4, 20, '#8a6a42'); R(kx, ky, 2 * T - 4, 1, '#a88654');
  [[2, 3], [14, 11], [20, 2]].forEach(([dx, dy]) => { R(kx + dx, ky + dy, 7, 5, C.bone); R(kx + dx + 3, ky + dy, 1, 1, C.red); });
  g.strokeStyle = C.red; g.lineWidth = 1; g.beginPath(); g.moveTo(kx + 5.5, ky + 3.5); g.lineTo(kx + 17.5, ky + 11.5); g.lineTo(kx + 23.5, ky + 2.5); g.stroke();
  R(38 * T + 2, ky + 2, 2 * T - 4, 14, '#0a140f'); for (let l = 0; l < 4; l++) R(38 * T + 4, ky + 4 + l * 3, 6 + Math.floor(hash(l + Math.floor(now / 900)) * 16), 1, '#3fd08a');
  // courtroom crest
  const cx = 46 * T + 4, cy = 14 * T + 6;
  R(cx - 1, cy, 2, 20, C.gold); R(cx - 10, cy + 4, 20, 1, C.gold); R(cx - 11, cy + 5, 6, 3, C.goldDark); R(cx + 5, cy + 5, 6, 3, C.goldDark);
  if (fx.court && now < fx.court.until) { const a = 0.35 + 0.25 * Math.sin(now / 90); R(41 * T, 14 * T + 4, 7 * T, 3, fx.court.color); g.globalAlpha = a; R(cx - 12, cy - 2, 24, 24, fx.court.color); g.globalAlpha = 1; }
  // shop: item wall
  const items = S?.items || {}, bought = new Set((S?.purchases || []).map(p => p.item));
  Object.entries(items).filter(([, v]) => v.place !== 'vending').forEach(([k], i) => {
    const x = [49, 50, 53, 54][i % 4] * T + 3, y = 14 * T + 5 + Math.floor(i / 4) * 12;
    R(x - 1, y - 1, 12, 10, '#2a1d16'); drawItemIcon(g, k, x, y); if (bought.has(k)) R(x + 9, y - 1, 2, 2, C.gold);
  });
  // corridor: the Wall (every rejection) and lobby counters
  const wall = S?.wall || [];
  text('THE WALL', 30 * T + 2, 10 * T + 4, '#ff8a80');
  let wi = 0;
  for (let x = 30 * T + 36; x < (W - 1) * T - 6 && wi < wall.length; x += 8) {
    const tx = Math.floor(x / T), tx2 = Math.floor((x + 6) / T);
    if (kind[10][tx] === 'D' || kind[10][tx2] === 'D') continue;
    const w = wall[wi];
    R(x, 10 * T + 4, 6, 7, '#f2e6e4'); R(x + 1, 10 * T + 4, 4, 1, w.exact ? C.red : '#c08070'); R(x + 1, 10 * T + 7, 4, 1, '#b8a8a6'); R(x + 1, 10 * T + 9, 3, 1, '#d0c0be'); wi++;
  }
  const flash = now < fx.lobbyFlash && Math.floor(now / 200) % 2;
  R(15 * T + 2, 10 * T + 3, 3 * T + 12, 10, flash ? '#5a1418' : '#141219');
  text(`REPEATS ${S?.repeats_this_week ?? 0}`, 15 * T + 5, 10 * T + 5, (S?.repeats_this_week || flash) ? '#ff8a80' : C.green);
  R(19 * T + 4, 10 * T + 3, 4 * T + 2, 10, '#141219');
  const acc = String(S?.taste_accuracy || '').match(/^(\d+)%/);
  text(`TASTE ${acc ? acc[1] + '%' : '--'}`, 19 * T + 7, 10 * T + 5, '#9fb4ff');
  text('ENTRANCE', 4, 13 * T + 9, C.boneDim);
}
function portrait(p, g, x, y) { const save = { dir: p.dir, sleeping: p.sleeping }; p.dir = 'down'; p.sleeping = false; p.draw(g, x, y); Object.assign(p, save); }
function drawItemIcon(g, k, x, y) {
  const P = (dx, dy, w, h, c) => R(x + dx, y + dy, w, h, c, g);
  if (k === 'knowledge_pack') { P(1, 1, 8, 7, '#2f4f7b'); P(2, 2, 6, 5, '#e9e2d0'); P(4, 2, 1, 5, '#2f4f7b'); }
  else if (k === 'context_boost') { P(2, 1, 6, 7, '#46c37b'); P(3, 0, 4, 1, '#46c37b'); P(3, 2, 4, 2, '#c8ffe0'); }
  else if (k === 'consult') { P(1, 2, 3, 3, '#e0ac7e'); P(6, 2, 3, 3, '#c98d6a'); P(1, 5, 3, 3, '#2b3a67'); P(6, 5, 3, 3, '#c33a3a'); }
  else if (k === 'training') { P(1, 1, 8, 8, '#e0483e'); P(2, 2, 6, 6, '#efebe0'); P(3, 3, 4, 4, '#e0483e'); P(4, 4, 2, 2, '#efebe0'); }
  else if (k === 'model_pass') { P(4, 0, 2, 9, '#e8b84a'); P(1, 3, 8, 2, '#e8b84a'); P(2, 6, 2, 2, '#e8b84a'); P(6, 6, 2, 2, '#e8b84a'); }
  else if (k === 'desk_plant') { P(3, 5, 4, 3, '#a0522d'); P(2, 1, 6, 4, '#3f8f4f'); }
  else if (k === 'desk_poster') { P(1, 0, 8, 8, '#ff6a2b'); P(2, 1, 6, 4, '#14131a'); P(2, 6, 4, 1, '#efebe0'); }
  else if (k === 'coffee') { P(2, 3, 5, 5, '#efebe0'); P(7, 4, 2, 2, '#efebe0'); P(3, 3, 3, 1, '#5a3a22'); P(3, 0, 1, 2, '#c8c8d0'); P(5, 1, 1, 2, '#c8c8d0'); }
  else if (k === 'chai') { P(3, 2, 4, 6, '#d8c8a8'); P(3, 2, 4, 2, '#c0803a'); P(4, 0, 1, 2, '#c8c8d0'); }
  else if (k === 'snack') { P(1, 2, 8, 6, '#d9a441'); P(2, 3, 6, 1, '#e0483e'); P(3, 5, 4, 2, '#8a5a2a'); }
  else if (k === 'energy') { P(3, 0, 4, 9, '#2f5bff'); P(3, 0, 4, 1, '#c0c4cc'); P(4, 3, 2, 3, '#46c37b'); }
  else { P(2, 2, 6, 6, '#a9a497'); }
}
function drawLabels() {
  for (const r of ROOMS) {
    const y = (ROW[r.row].floor[0]) * T + 4, x = r.x0 * T + 4, w = textWidth(r.name) + 6;
    wctx.globalAlpha = 0.85; R(x - 3, y - 2, w, 9, 'rgba(10,9,14,.55)'); wctx.globalAlpha = 1;
    text(r.name, x, y, r.accent);
  }
}

// ---------- furniture drawing ----------
function shadow(x, y, w) { R(x + 1, y - 1, w - 2, 3, 'rgba(0,0,0,.28)'); R(x + 3, y + 2, w - 6, 1, 'rgba(0,0,0,.15)'); }
function currentOrder(id) { return (S?.orders || []).find(o => o.staff.includes(id) && ['working', 'revision', 'founder', 'queued'].includes(o.status)); }
function drawFurniture(f) {
  const x = f.x * T, y = f.y * T, w = f.w * T, g = wctx;
  switch (f.type) {
    case 'rug': {
      const h = f.h * T; R(x + 2, y + 2, w - 4, h - 4, f.color); R(x + 2, y + 2, w - 4, 1, f.trim); R(x + 2, y + h - 3, w - 4, 1, f.trim);
      R(x + 2, y + 2, 1, h - 4, f.trim); R(x + w - 3, y + 2, 1, h - 4, f.trim);
      for (let i = 6; i < w - 6; i += 6) R(x + i, y + h / 2, 2, 1, f.trim);
      break;
    }
    case 'desk': {
      const ord = currentOrder(f.owner), on = working.has(f.owner), queued = ord?.status === 'queued';
      shadow(x, y + 15, w);
      R(x + 1, y + 2, w - 2, 9, f.glass ? '#9fc4d0' : '#8a6a4a'); R(x + 1, y + 2, w - 2, 1, f.glass ? '#cfe8ef' : '#a8845e');
      R(x + 1, y + 11, w - 2, 4, f.glass ? '#6f97a6' : '#5e4630'); R(x + 2, y + 15, 2, 1, '#2a1d12'); R(x + w - 4, y + 15, 2, 1, '#2a1d12');
      const n = f.screens || 1;
      for (let i = 0; i < n; i++) {
        const mx = x + w / 2 - (n * 13) / 2 + i * 13 + 1;
        R(mx - 1, y - 8, 12, 10, '#0e0d12'); R(mx, y - 7, 10, 8, on ? (f.owner === 'hex' ? '#0f2a1d' : '#10243f') : queued ? '#2a2550' : '#1d2230');
        if (on) {
          const col = f.owner === 'hex' ? '#3fd08a' : f.owner === 'juno' ? '#8f6bff' : f.owner === 'sol' ? '#7fe0c8' : '#6fb4ff';
          for (let l = 0; l < 3; l++) R(mx + 1, y - 6 + l * 2, 2 + Math.floor(hash(l + i * 3 + Math.floor(now / 500)) * 7), 1, col);
          if (Math.floor(now / 500) % 2) R(mx + 8, y - 2, 1, 1, '#fff');
        } else if (queued && Math.floor(now / 600) % 2) R(mx + 4, y - 4, 2, 2, '#d8d0ff');
        R(mx + 4, y + 2, 2, 2, '#1b1a22'); R(mx, y - 7, 10, 1, 'rgba(255,255,255,.12)');
      }
      if (ord && (on || queued)) text(`#${ord.id}`, x + 2, y + 4, on ? '#fff6c8' : '#d8d0ff');
      R(x + w - 6, y - 3, 1, 6, '#2a2734'); R(x + w - 8, y - 4, 4, 2, on ? '#ffd27a' : '#3a3742');
      const plant = (S?.purchases || []).some(p => p.employee === f.owner && p.item === 'desk_plant');
      if (plant) { R(x + 3, y - 1, 4, 3, '#a0522d'); R(x + 2, y - 5, 6, 4, '#3f8f4f'); }
      else { R(x + 4, y + 3, 3, 3, '#efebe0'); R(x + 7, y + 4, 1, 1, '#efebe0'); }
      break;
    }
    case 'fdesk': {
      const waiting = (S?.orders || []).filter(o => o.status === 'founder').length;
      shadow(x, y + 15, w);
      R(x, y + 1, w, 10, '#5a2f1e'); R(x, y + 1, w, 2, '#7a4a30'); R(x, y + 11, w, 5, '#3c1f14'); R(x + 3, y + 12, w - 6, 1, C.gold);
      R(x + w / 2 - 9, y - 9, 18, 11, '#0e0d12'); R(x + w / 2 - 8, y - 8, 16, 9, waiting ? '#3a1a10' : '#14202f');
      if (waiting) { text(String(waiting), x + w / 2 - 2, y - 6, C.orange); if (Math.floor(now / 500) % 2) R(x + w / 2 - 8, y - 8, 16, 1, C.orange); }
      else R(x + w / 2 - 5, y - 5, 10, 1, '#3a5070');
      R(x + 6, y + 4, 8, 5, '#efe8d8'); R(x + 7, y + 5, 6, 1, '#a9a497'); R(x + 7, y + 7, 4, 1, '#a9a497');
      R(x + w - 12, y + 3, 4, 5, '#efebe0'); R(x + w - 8, y + 4, 1, 2, '#efebe0');
      text('YOU', x + w / 2 - 5, y + 13, '#d9b070');
      break;
    }
    case 'fchair': R(x + 9, y - 6, 14, 18, '#1a100c'); R(x + 10, y - 5, 12, 16, '#4a2a1e'); R(x + 11, y - 4, 10, 2, '#6a3a26'); R(x + 10, y + 1, 12, 1, C.gold); break;
    case 'dispatch': {
      const h = f.h * T, live = now < fx.dispatch;
      shadow(x, y + h, w);
      R(x, y + 2, w, h - 6, '#2b2a30'); R(x, y + 2, w, 2, '#4a4852'); R(x + 1, y + 4, w - 2, h - 9, '#1a2a2a');
      for (let i = 0; i < w - 4; i += 6) R(x + 2 + i, y + 4, 1, h - 9, 'rgba(95,224,208,.12)');
      const q = (S?.orders || []).filter(o => o.status === 'queued');
      q.slice(0, 6).forEach((o, i) => { const px = x + 4 + (i % 3) * 14, py = y + 7 + Math.floor(i / 3) * 9; R(px, py, 11, 7, '#efe8d8'); R(px, py, 11, 2, (LOOKS[o.maker] || DEFAULT_LOOK).shirt); });
      if (!q.length) text('ASSIGN', x + 12, y + 12, live ? '#fff' : C.cyan);
      if (live || !q.length) { g.globalAlpha = 0.3 + 0.2 * Math.sin(now / 200); R(x + 1, y + 4, w - 2, h - 9, C.cyan); g.globalAlpha = 1; }
      R(x + 2, y + h - 4, 3, 4, '#1a1a20'); R(x + w - 5, y + h - 4, 3, 4, '#1a1a20');
      break;
    }
    case 'lamp': R(x + 6, y - 6, 3, 20, '#2a2420'); R(x + 3, y - 10, 9, 5, '#e8c38a'); R(x + 4, y + 13, 7, 2, '#2a2420'); break;
    case 'bench': {
      shadow(x, y + 15, w);
      R(x, y - 6, w, 8, '#4a1a1e'); R(x, y + 2, w, 13, '#3a1216'); R(x, y - 6, w, 2, '#6a2a2e');
      R(x + w / 2 - 8, y - 4, 16, 3, C.gold);
      if (fx.courtCard && now - fx.courtCard.at < 12000) {
        const cx = x + 10, cy = y - 5, fl = fx.courtCard.flipped;
        R(cx, cy, 9, 7, fl == null ? '#3a3a7a' : C.bone);
        if (fl === true) R(cx + 2, cy + 3, 5, 1, C.green);
        if (fl === false) text('x', cx + 3, cy + 1, C.red);
      }
      R(x + w - 12, y - 8, 6, 3, '#6b4a32'); R(x + w - 10, y - 5, 2, 2, '#6b4a32');
      break;
    }
    case 'chair':
      if (f.face !== 'down') { R(x + 3, y + 4, 10, 7, '#2a2734'); R(x + 3, y + 4, 10, 1, '#3a3744'); R(x + 3, y + 11, 10, 2, '#1d1b25'); }
      else { R(x + 2, y - 6, 12, 12, '#5a1418'); R(x + 3, y - 5, 10, 2, C.gold); }
      break;
    case 'plant': {
      shadow(x + 2, y + 15, 12);
      const sway = Math.round(Math.sin(now / 900 + f.x) * 1);
      R(x + 4, y + 9, 8, 6, '#a0522d'); R(x + 4, y + 9, 8, 1, '#c06a3d'); R(x + 4, y + 14, 8, 1, '#6a3418');
      R(x + 3, y + 1, 10, 8, '#3f8f4f'); R(x + 5 + sway, y - 2, 6, 5, '#5fbf6f'); R(x + 7 + sway, y - 4, 2, 3, '#7fdf8f'); R(x + 2, y + 4, 2, 3, '#2f7f3f');
      break;
    }
    case 'sofa': shadow(x, y + 15, w); R(x, y + 2, w, 13, '#4a3f6a'); R(x, y + 2, w, 4, '#5a4f7a'); for (let i = 0; i < f.w; i++) R(x + 1 + i * T, y + 7, T - 2, 6, '#6a5f8a'); break;
    case 'couch': shadow(x, y + 15, w); R(x, y + 3, w, 12, '#3a2f4a'); R(x, y + 3, w, 3, '#4a3f5a'); break;
    case 'tv': {
      R(x - 2, y - 6, T + 4, 15, '#0c0b10'); R(x - 1, y - 5, T + 2, 11, '#14243a');
      text('UP', x + 2, y - 3, '#7fd1ff'); R(x + 1, y + 3, 12, 1, '#3a6a9a'); R(x + 6, y + 9, 4, 6, '#2a2734');
      break;
    }
    case 'counter':
      shadow(x, y + 15, w);
      R(x, y, w, 15, '#6b5a3a'); R(x, y, w, 4, '#8a7650'); R(x, y, w, 1, '#a89060');
      for (let i = 0; i < w; i += 16) R(x + i + 6, y + 6, 4, 6, '#5a4a2e');
      break;
    case 'coins': {
      R(x, y + 10, w, 5, '#3d3a2c'); R(x, y + 10, w, 1, '#5a5440');
      (S?.employees || []).forEach((e, i) => {
        const h = Math.max(1, Math.min(24, Math.round(e.coins / 14))), sx = x + 3 + i * 8;
        for (let k = 0; k < h; k++) R(sx, y + 10 - k, 6, 1, k % 2 ? C.gold : C.goldDark);
        R(sx, y + 10 - h, 6, 1, '#fff2b8');
        R(sx + 1, y + 12, 4, 2, (LOOKS[e.id] || DEFAULT_LOOK).shirt);
      });
      break;
    }
    case 'trophy': {
      R(x + 3, y + 7, 10, 8, '#5a3a2a'); R(x + 5, y + 1, 6, 6, C.gold); R(x + 4, y + 1, 1, 3, C.gold); R(x + 11, y + 1, 1, 3, C.gold); R(x + 7, y + 6, 2, 2, C.goldDark);
      if (Math.floor(now / 1200) % 4 === 0) R(x + 6, y + 2, 1, 1, '#fff');
      break;
    }
    case 'benchwood': shadow(x, y + 15, w); R(x, y + 6, w, 5, '#6b4a32'); R(x, y + 6, w, 1, '#8a6442'); R(x + 2, y + 11, 2, 4, '#4b3322'); R(x + w - 4, y + 11, 2, 4, '#4b3322'); break;
    case 'cabinet': {
      const hh = f.h * T; shadow(x, y + hh, w);
      R(x, y - 6, w, hh + 6, '#5a5f6a'); R(x, y - 6, w, 2, '#7a808c');
      for (let i = 0; i < hh; i += 6) { R(x + 2, y - 2 + i, w - 4, 4, '#4a4e58'); R(x + w / 2 - 1, y + i, 2, 1, '#c0c4cc'); }
      break;
    }
    case 'catalog': shadow(x, y + 15, w); R(x, y, w, 15, '#5e4630'); for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { R(x + 2 + i * 7, y + 2 + j * 6, 6, 5, '#6e5640'); R(x + 4 + i * 7, y + 4 + j * 6, 2, 1, C.gold); } break;
    case 'rack': {
      shadow(x, y + 2 * T, w);
      R(x + 1, y - 8, 14, 2 * T + 7, '#0b0b10'); R(x + 1, y - 8, 14, 1, '#2a2a34');
      for (let i = 0; i < 7; i++) {
        R(x + 3, y - 5 + i * 5, 10, 3, '#1a1a22');
        const speed = 120 + (1 - eventRate) * 400, on = Math.floor(now / speed + i * 3 + f.i * 7) % 3;
        const alarm = LIVE.sessions.some(z => z.status === 'disconnected') || (S?.scoreboard?.over_budget || []).length;
        R(x + 11, y - 4 + i * 5, 1, 1, alarm ? (Math.floor(now / 300 + i) % 2 ? '#ff4a3a' : '#3a0d0a') : on ? C.green : '#173a2a'); R(x + 9, y - 4 + i * 5, 1, 1, Math.floor(now / 900 + i) % 5 ? '#2a6aff' : '#0a1a3a');
      }
      break;
    }
    case 'terminal': {
      shadow(x, y + 15, w);
      R(x, y + 2, w, 12, '#2a2a33'); R(x, y + 2, w, 1, '#44444f');
      R(x + 6, y - 8, 20, 11, '#0a0a0e'); R(x + 7, y - 7, 18, 9, '#0b1a1d');
      for (let l = 0; l < 3; l++) R(x + 8, y - 6 + l * 3, 4 + Math.floor(hash(l + Math.floor(now / 700)) * 12), 1, C.cyan);
      break;
    }
    case 'shelf': {
      R(x, y - 12, w, 27, '#4b3322'); R(x + 1, y - 11, w - 2, 25, '#2a1d12');
      for (let i = 2; i < w - 2; i += 3) { const s = hash(i + f.seed * 17); R(x + i, y - 10 + Math.floor(s * 3), 2, 9 - Math.floor(s * 3), ['#7b2f2f', '#2f4f7b', '#7b6a2f', '#2f6b4f'][Math.floor(s * 4)]); }
      for (let i = 2; i < w - 2; i += 3) { const s = hash(i * 3 + f.seed); R(x + i, y + 2 + Math.floor(s * 3), 2, 10 - Math.floor(s * 3), ['#5a3a6b', '#2f4f7b', '#7b2f2f', '#6b5a2f'][Math.floor(s * 4)]); }
      R(x, y, w, 2, '#5b4332'); R(x, y - 12, w, 1, '#6b5342');
      break;
    }
    case 'readtable': shadow(x, y + 15, w); R(x, y + 3, w, 9, '#7a5a3a'); R(x, y + 3, w, 1, '#9a7a52'); R(x + 5, y + 4, 8, 5, '#efe8d8'); R(x + 9, y + 4, 1, 5, '#b8b0a0'); R(x + 20, y + 4, 4, 4, '#ffd27a'); break;
    case 'easel': {
      const on = working.has(f.who);
      R(x + 3, y - 12, 10, 13, C.bone); R(x + 4, y - 11, 8, 7, on ? (f.who === 'zoya' ? '#c33a3a' : C.orange) : '#d8d2c4');
      if (on) R(x + 5, y - 7, 5, 2, '#14131a');
      R(x + 7, y + 1, 2, 14, '#4b3322'); R(x + 3, y + 13, 2, 2, '#4b3322'); R(x + 11, y + 13, 2, 2, '#4b3322');
      break;
    }
    case 'whiteboard': R(x - 2, y - 10, 20, 14, '#e9e9ee'); R(x - 2, y - 10, 20, 1, '#a0a0aa'); R(x, y - 7, 9, 1, '#2f5bff'); R(x, y - 4, 13, 1, '#e0483e'); R(x + 3, y - 1, 6, 1, '#2f9e5f'); R(x + 7, y + 4, 2, 11, '#55555f'); break;
    case 'pew': shadow(x, y + 15, w); R(x, y + 3, w, 6, '#5e4630'); R(x, y + 1, w, 2, '#6b4a32'); R(x + 1, y + 9, 2, 6, '#3a2a1c'); R(x + w - 3, y + 9, 2, 6, '#3a2a1c'); break;
    case 'safe': shadow(x, y + 15, w); R(x + 1, y + 1, 14, 14, '#3a3d44'); R(x + 2, y + 2, 12, 12, '#4a4e57'); R(x + 9, y + 6, 3, 3, C.gold); break;
    case 'shopcounter': {
      shadow(x, y + 15, w);
      R(x, y + 1, w, 14, '#7a3a22'); R(x, y + 1, w, 3, '#ff6a2b'); R(x, y + 4, w, 1, '#c04a1a');
      R(x + 6, y - 6, 10, 8, '#e8e2d2'); R(x + 7, y - 5, 8, 3, '#2a2a33'); text('CR', x + 8, y - 5, C.gold);
      const last = (S?.purchases || [])[0]; if (last) drawItemIcon(g, last.item, x + w - 20, y - 8);
      break;
    }
    case 'display': R(x + 1, y - 10, 14, 25, '#2a1d16'); for (let i = 0; i < 3; i++) R(x + 2, y - 8 + i * 8, 12, 1, '#5a3a2a'); drawItemIcon(g, ['knowledge_pack', 'consult', 'model_pass'][f.x % 3], x + 3, y - 7); drawItemIcon(g, ['desk_plant', 'training', 'context_boost'][f.x % 3], x + 3, y + 2); break;
    case 'coffee': R(x + 1, y - 6, 14, 20, '#9a9aa2'); R(x + 1, y - 6, 14, 2, '#babac2'); R(x + 3, y - 2, 10, 6, '#2a2a30'); R(x + 11, y + 6, 2, 2, C.red); R(x + 6, y + 8, 4, 4, C.bone); break;
    case 'cooler': R(x + 4, y + 4, 8, 11, '#d8d8de'); R(x + 4, y - 7, 8, 11, '#6fb4ff'); R(x + 5, y - 6, 2, 9, '#a8d4ff'); if (Math.floor(now / 2600) % 5 === 0) R(x + 8, y - 3 + Math.floor(now / 200) % 6, 1, 1, '#fff'); break;
    case 'vending': {
      R(x, y - 12, 16, 27, '#1a2a4a'); R(x, y - 12, 16, 2, '#3a5a9a'); R(x + 2, y - 9, 9, 18, '#0a1020');
      const cols = ['#c0602a', '#d9a441', '#e0483e', '#46c37b'];
      for (let r = 0; r < 4; r++) for (let c = 0; c < 2; c++) R(x + 3 + c * 4, y - 8 + r * 4, 3, 3, cols[(r + c) % 4]);
      R(x + 12, y - 8, 3, 4, '#3fd0ff'); R(x + 12, y - 2, 3, 2, '#1a1a20'); R(x + 2, y + 10, 9, 3, '#05080f');
      g.globalAlpha = 0.18 + 0.06 * Math.sin(now / 300); R(x + 2, y - 9, 9, 18, '#7fd1ff'); g.globalAlpha = 1;
      break;
    }
  }
}

// ---------- lighting ----------
function darkness() {
  const h = hourNow();
  if (h >= 7 && h < 17) return 0.06;
  if (h >= 17 && h < 20) return 0.06 + (h - 17) / 3 * 0.56;
  if (h >= 5 && h < 7) return 0.62 - (h - 5) / 2 * 0.56;
  return 0.62; // base night: corridor and empty rooms; rooms with people get their own light (roomLight)
}
function lights() {
  const L = [];
  const occupied = new Set([...people.values()].map(p => roomOf[p.ty]?.[p.tx]).filter(Boolean));
  const evening = darkness() > 0.06; // daylight keeps its old look: only occupied rooms lit
  for (const r of ROOMS) {
    const lit = occupied.has(r.id) || r.id === 'founder' || r.id === 'servers' || (r.id === 'court' && fx.court && now < fx.court.until);
    if (!lit && !evening) continue;
    const fy = ROW[r.row].floor;
    // empty rooms keep a dim night-light so they stay readable, dimmer than occupied ones
    if (!lit) continue; // empty rooms stay dark; occupied ones are lit room-wide by roomLight()
    L.push({ x: ((r.x0 + r.x1 + 1) / 2) * T, y: ((fy[0] + fy[1] + 1) / 2) * T, r: Math.min(100, (r.x1 - r.x0 + 1) * T * 0.62), s: r.id === 'edit' || r.id === 'servers' ? 0.5 : 0.85 });
  }
  for (const x of [8, 20, 30, 40, 50]) L.push({ x: x * T, y: 12 * T, r: 40, s: 0.32 }); // the pathway stays dim at night
  for (const [id, d] of Object.entries(DESKS)) if (working.has(id)) L.push({ x: (d.desk[0] + d.desk[2] / 2) * T, y: d.desk[1] * T, r: 30, s: 1, warm: id === 'hex' ? '#3fd08a' : '#8fc4ff' });
  if ((S?.orders || []).some(o => o.status === 'founder')) L.push({ x: 6 * T, y: 4 * T, r: 30, s: 1, warm: C.orange });
  if (now < fx.dispatch || (S?.orders || []).some(o => o.status === 'queued')) L.push({ x: 10.5 * T, y: 7 * T, r: 26, s: 1, warm: C.cyan });
  L.push({ x: 1.5 * T, y: 4 * T - 6, r: 24, s: 0.9, warm: '#ffcf7a' });
  if (fx.court && now < fx.court.until) L.push({ x: 44 * T, y: 19 * T, r: 60, s: 1, warm: fx.court.color });
  L.push({ x: 5.5 * T, y: 11 * T, r: 16, s: 0.8, warm: '#7fd1ff' }, { x: 1.5 * T, y: 11 * T, r: 12, s: 0.8, warm: '#ff5a4a' });
  for (const x of [48.5, 50.5, 52.5, 54.5]) L.push({ x: x * T, y: 4 * T, r: 14, s: 0.7, warm: '#3fd08a' });
  if ((S?.wall || []).length) L.push({ x: 42 * T, y: 10.5 * T, r: 30, s: 0.4, warm: '#ff6a5a' });
  return L;
}
// Night: how much of the dark each room removes. A live session in the room lights it most, people present
// light it partly, the founder office and servers keep a low light, empty rooms and the corridor stay dark.
function roomLight() {
  const out = new Map();
  for (const p of people.values()) { const id = roomOf[p.ty]?.[p.tx]; if (id && ROOM[id]) out.set(id, Math.max(out.get(id) || 0, 0.5)); }
  for (const id of working) { const d = DESKS[id]; const rid = d && roomOf[d.seat[1]]?.[d.seat[0]]; if (rid && ROOM[rid]) out.set(rid, 0.72); }
  for (const id of ['founder', 'servers']) if (ROOM[id]) out.set(id, Math.max(out.get(id) || 0, 0.4));
  return out;
}
// Screens of live sessions are light sources: redrawn after the dark layer so they glow at night.
function drawScreens() {
  const g = wctx;
  for (const f of furniture) {
    if (f.type !== 'desk' || !working.has(f.owner)) continue;
    const st = liveOf(f.owner)?.status, x = f.x * T, y = f.y * T, w = f.w * T, n = f.screens || 1;
    const col = st === 'needs_you' ? '#ff8a4a' : st === 'shell' ? '#f5c542' : f.owner === 'hex' ? '#3fd08a' : f.owner === 'juno' ? '#a48bff' : f.owner === 'sol' ? '#7fe0c8' : '#7fbaff';
    const bg = st === 'needs_you' ? '#3a1608' : st === 'shell' ? '#2e2408' : '#0f2340';
    for (let i = 0; i < n; i++) {
      const mx = x + w / 2 - (n * 13) / 2 + i * 13 + 1;
      R(mx, y - 7, 10, 8, bg);
      if (st === 'shell') { const p = (now / 40 % 80) / 80; R(mx + 1, y - 3, 8, 1, '#5a4a1a'); R(mx + 1, y - 3, Math.max(1, Math.round(8 * p)), 1, col); }
      else if (st === 'needs_you') { if (Math.floor(now / 400) % 2) { R(mx + 4, y - 6, 2, 4, col); R(mx + 4, y - 1, 2, 1, col); } }
      else {
        // the last real steps on their screen, newest at the bottom: tool call, output, reply, edit
        const gl = (liveOf(f.owner)?.glance || []).slice(-3), GC = { tool: '#3fd08a', out: '#6f7f99', say: '#f1edf7', prompt: '#8c859c', edit: '#ff7b7b', write: '#7fe0a8', err: '#ff5f57', dm: '#ff9a4a', think: '#a48bff', notice: '#ff5f57' };
        for (let l = 0; l < 3; l++) { const k = gl[gl.length - 3 + l]; const c = k ? GC[k] || col : col;
          const wdt = k ? 3 + Math.floor(hash(l * 7 + i + gl.length) * 6) : 2 + Math.floor(hash(l + i * 3 + Math.floor(now / 380)) * 7);
          R(mx + 1, y - 6 + l * 2, wdt, 1, c); }
        if (Math.floor(now / 500) % 2) R(mx + 8, y - 2, 1, 1, '#fff'); // cursor
      }
      R(mx, y - 7, 10, 1, 'rgba(255,255,255,.25)');
    }
    g.globalCompositeOperation = 'lighter';
    const cx = x + w / 2, cy = y - 3, gr = g.createRadialGradient(cx, cy, 0, cx, cy, 34);
    gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = 0.1 + darkness() * 0.3; g.fillStyle = gr; g.fillRect(cx - 34, cy - 34, 68, 68);
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }
}
function drawLighting() {
  const a = darkness(), s = sky(), g = wctx;
  // daylight shafts from the windows
  if (!s.night) {
    g.globalCompositeOperation = 'lighter';
    const strength = s.sun ? 0.05 : 0.035, col = s.sun ? '255,240,200' : '255,150,90';
    for (const [tx, w] of [[1, 2], [11, 2], [21, 2], [43, 2]]) {
      const r = ROOM[roomOf[2][tx]];
      g.save(); g.beginPath(); g.rect(r.x0 * T, 2 * T, (r.x1 - r.x0 + 1) * T, 8 * T); g.clip();
      for (let k = 0; k < 3; k++) {
        g.fillStyle = `rgba(${col},${strength * (1 - k * 0.3)})`;
        g.beginPath(); g.moveTo(tx * T + 2 + k * 3, 2 * T); g.lineTo(tx * T + w * T - 2 - k * 3, 2 * T); g.lineTo(tx * T + w * T + 22 - k * 3, 7 * T - k * 8); g.lineTo(tx * T + 16 + k * 3, 7 * T - k * 8); g.closePath(); g.fill();
      }
      g.restore();
    }
    g.globalCompositeOperation = 'source-over';
  }
  dctx.globalCompositeOperation = 'source-over'; dctx.clearRect(0, 0, PW, PH);
  dctx.fillStyle = `rgba(8,10,30,${a})`; dctx.fillRect(0, 0, PW, PH);
  const L = lights();
  dctx.globalCompositeOperation = 'destination-out';
  if (a > 0.06) for (const [id, lv] of roomLight()) { const rm = ROOM[id], rw = ROW[rm.row]; dctx.fillStyle = `rgba(0,0,0,${lv})`; dctx.fillRect(rm.x0 * T, rw.face[0] * T, (rm.x1 - rm.x0 + 1) * T, (rw.floor[1] - rw.face[0] + 1) * T); }
  for (const l of L) { const gr = dctx.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r); gr.addColorStop(0, `rgba(0,0,0,${0.9 * l.s})`); gr.addColorStop(0.55, `rgba(0,0,0,${0.55 * l.s})`); gr.addColorStop(1, 'rgba(0,0,0,0)'); dctx.fillStyle = gr; dctx.fillRect(l.x - l.r, l.y - l.r, l.r * 2, l.r * 2); }
  g.drawImage(dark, 0, 0);
  g.globalCompositeOperation = 'lighter';
  for (const l of L) if (l.warm) { const gr = g.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r); gr.addColorStop(0, l.warm); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.globalAlpha = 0.1 + a * 0.22 + (a - 0.06) * 0.4 /* stronger pools at night, day unchanged */; g.fillRect(l.x - l.r, l.y - l.r, l.r * 2, l.r * 2); }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  if (s.dusk) { g.fillStyle = 'rgba(255,120,60,.05)'; g.fillRect(0, 0, PW, PH); }
}

// ---------- particles: coins, papers, steam, dust ----------
function drawHand(p) {
  const x = Math.round(p.x) + 6, sitting = p.pose === 'sit' || p.pose === 'sitfront', top = Math.round(p.y) - (sitting ? 26 : 29) + (Math.floor(now / 350) % 2);
  R(x - 1, top - 1, 4, 13, OUT); R(x, top + 4, 2, 7, p.look.shirt); R(x, top, 2, 4, p.look.skin);
}
// Waiting on a shell, drawn on the person: popcorn, arms crossed, cobwebs, then Zz.
function drawMood(p) {
  if (!p.head) return;
  const [hx, hy] = p.head, sitting = p.pose === 'sit' || p.pose === 'sitfront', front = p.pose !== 'sit' && p.dir !== 'up';
  const by = Math.round(p.y) + (sitting ? 3 : 0);
  if (p.mood === 'popcorn') {
    const bx = hx + 5, bt = by - 12;
    R(bx - 1, bt - 1, 7, 8, OUT); R(bx, bt + 1, 5, 6, '#f2eee6'); R(bx + 1, bt + 1, 1, 6, '#e0463a'); R(bx + 3, bt + 1, 1, 6, '#e0463a');
    R(bx, bt - 1, 5, 2, '#f5d76e'); R(bx + 1, bt - 2, 2, 1, '#fff3c4');
    const k = (now / 900 + hash(p.id.length)) % 1; if (k < 0.45) R(bx + 2 + Math.round(Math.sin(k * 9) * 2), bt - 3 - Math.round(k * 12), 1, 1, '#fff3c4');
  } else if (p.mood === 'arms') {
    if (front) { const ay = by - 9; R(hx - 5, ay - 1, 10, 4, OUT); R(hx - 4, ay, 8, 2, p.look.shirt); R(hx - 4, ay, 2, 2, p.look.skin); R(hx + 2, ay, 2, 2, p.look.skin); R(hx - 4, ay + 1, 8, 1, 'rgba(0,0,0,.2)'); }
    const t = Math.floor(now / 500) % 4; for (let i = 0; i < 3; i++) R(hx - 4 + i * 3, hy - 6, 2, 2, i < t ? '#efebe0' : 'rgba(239,235,224,.25)');
  } else if (p.mood === 'webs') {
    const wx = hx - 9, wy = hy - 7, c = 'rgba(220,220,232,.55)';
    for (let i = 0; i < 9; i++) { R(wx + i, wy, 1, 1, c); R(wx, wy + i, 1, 1, c); R(wx + i, wy + i, 1, 1, c); }
    for (const r of [3, 6]) for (let i = 0; i <= r; i++) R(wx + i, wy + r - i, 1, 1, c);
    const sy = wy + 6 + Math.round(Math.sin(now / 700) * 2); R(wx + 4, wy, 1, sy - wy, 'rgba(220,220,232,.35)'); R(wx + 3, sy, 3, 2, '#1a1820');
  } else if (p.mood === 'asleep') {
    const t = (now / 1400) % 1;
    for (let i = 0; i < 2; i++) { const q = (t + i * 0.5) % 1, s = i ? 4 : 3, zx = hx + 4 + Math.round(q * 8), zy = hy - 4 - Math.round(q * 12);
      g2z(zx, zy, s, `rgba(200,214,255,${(1 - q).toFixed(2)})`); }
  }
}
function g2z(x, y, s, c) { R(x, y, s, 1, c); R(x, y + s - 1, s, 1, c); for (let i = 1; i < s - 1; i++) R(x + s - 1 - i, y + i, 1, 1, c); }
// Shell finished: confetti on success, a small rain cloud on failure. Drawn in world space above the person.
const bursts = [];
function burst(id, ok) { const p = people.get(id); if (!p) return; bursts.push({ p, ok, born: now }); }
function drawBursts() {
  for (let i = bursts.length - 1; i >= 0; i--) {
    const b = bursts[i], t = (now - b.born) / 1000; if (t > 3.2) { bursts.splice(i, 1); continue; }
    const x = b.p.x, y = b.p.y - 34;
    if (b.ok) for (let k = 0; k < 18; k++) { const a = hash(k) * Math.PI * 2, v = 14 + hash(k + 9) * 18; R(x + Math.cos(a) * v * t, y + Math.sin(a) * v * t + 22 * t * t, 2, 2, ['#ff6a2b', '#f5c542', '#5fd38a', '#6aa8ff', '#f2eee6'][k % 5]); }
    else { R(x - 9, y - 4, 18, 5, '#5b6270'); R(x - 6, y - 7, 11, 4, '#6b7280'); for (let k = 0; k < 5; k++) R(x - 7 + k * 4, y + 3 + ((now / 60 + k * 7) % 12), 1, 3, '#6aa8ff'); }
  }
}
function drawParticles(dt) {
  const g = wctx;
  for (let i = particles.length - 1; i >= 0; i--) {
    const q = particles[i]; q.t += dt; if (q.t < 0) continue;
    const u = Math.min(1, q.t / q.dur), e = u * u * (3 - 2 * u);
    const x = q.a[0] + (q.b[0] - q.a[0]) * e, y = q.a[1] + (q.b[1] - q.a[1]) * e - Math.sin(u * Math.PI) * q.arc;
    R(x - 1, y - 1, 3, 3, q.color); R(x, y - 1, 1, 1, '#fff6c8');
    if (u >= 1) particles.splice(i, 1);
  }
  for (let i = papers.length - 1; i >= 0; i--) {
    const q = papers[i]; q.t += dt; if (q.t < 0) continue;
    const u = Math.min(1, q.t / q.dur), e = u * u * (3 - 2 * u);
    const x = q.a[0] + (q.b[0] - q.a[0]) * e, y = q.a[1] + (q.b[1] - q.a[1]) * e - Math.sin(u * Math.PI) * 40;
    const flip = Math.floor(q.t * 10) % 2;
    R(x - 3, y - 2, 7, flip ? 5 : 3, '#efe8d8'); R(x - 3, y - 2, 7, 1, (LOOKS[q.id] || DEFAULT_LOOK).shirt);
    if (u >= 1) { papers.splice(i, 1); floaters.push({ x: q.b[0], y: q.b[1] - 6, text: 'NEW ORDER', color: C.cyan, born: now }); }
  }
  if (Math.random() < 0.08) steam.push({ x: 1.5 * T + 2, y: 11 * T - 6, born: now });
  for (let i = steam.length - 1; i >= 0; i--) {
    const s = steam[i], age = (now - s.born) / 1000; if (age > 1.6) { steam.splice(i, 1); continue; }
    g.globalAlpha = 0.45 * (1 - age / 1.6); R(s.x + Math.sin(age * 5 + i) * 2, s.y - age * 12, 1, 2, '#e8e8f0'); g.globalAlpha = 1;
  }
  if (!sky().night) {
    while (motes.length < 40) motes.push({ x: Math.random() * PW, y: 30 + Math.random() * 110, v: 2 + Math.random() * 3, p: Math.random() * 6 });
    g.globalAlpha = 0.5;
    for (const m of motes) { m.y += m.v * dt * 0.6; m.x += Math.sin(now / 1500 + m.p) * 0.05; if (m.y > 145) { m.y = 28; m.x = Math.random() * PW; } if (Math.floor(now / 400 + m.p * 9) % 3) R(m.x, m.y, 1, 1, '#fff3d0'); }
    g.globalAlpha = 1;
  }
  for (let i = floaters.length - 1; i >= 0; i--) {
    const f = floaters[i], age = (now - f.born) / 1000;
    if (age > 2.2) { floaters.splice(i, 1); continue; }
    g.globalAlpha = Math.max(0, 1 - age / 2.2);
    R(f.x - textWidth(f.text) / 2 - 2, f.y - age * 12 - 2, textWidth(f.text) + 4, 9, C.ink);
    text(f.text, f.x - textWidth(f.text) / 2, f.y - age * 12, f.color);
    g.globalAlpha = 1;
  }
  eventRate = Math.max(0, eventRate - dt * 0.05);
}

// ---------- camera ----------
const cam = { x: PW / 2, y: PH / 2, z: 2, tz: null, tx: null, ty: null };
let sw = 0, sh = 0, dpr = 1, minZ = 1;
function resize() {
  dpr = Math.min(2, devicePixelRatio || 1); sw = innerWidth; sh = innerHeight;
  view.width = Math.round(sw * dpr); view.height = Math.round(sh * dpr);
  const top = sw < 760 ? 120 : 64;
  minZ = Math.min(sw / PW, (sh - top) / PH);
  if (!resize.done) { fitAll(true); resize.done = true; }
  clampCam();
}
function fitAll(instant = false) {
  const mobile = sw < 760;
  const z = mobile ? Math.max(minZ, (sh - 250) / PH) : Math.max(minZ, Math.min(sw / PW, (sh - 64) / PH));
  const ty = PH / 2 - (mobile ? 40 : 20) / z;
  if (instant) { cam.z = z; cam.x = mobile ? 7 * T : PW / 2; cam.y = ty; } else { cam.tz = z; cam.tx = mobile ? 7 * T : PW / 2; cam.ty = ty; }
}
function clampCam() {
  cam.z = Math.max(minZ * 0.9, Math.min(8, cam.z));
  const hw = sw / 2 / cam.z, hh = sh / 2 / cam.z;
  cam.x = PW <= hw * 2 ? PW / 2 : Math.max(hw - 40, Math.min(PW - hw + 40, cam.x));
  cam.y = PH <= hh * 2 ? PH / 2 - (sw < 760 ? 40 : 20) / cam.z : Math.max(hh - 140 / cam.z, Math.min(PH - hh + 100 / cam.z, cam.y));
}
const toWorld = (sx, sy) => [cam.x + (sx - sw / 2) / cam.z, cam.y + (sy - sh / 2) / cam.z];
const toScreen = (wx, wy) => [(wx - cam.x) * cam.z + sw / 2, (wy - cam.y) * cam.z + sh / 2];
function zoomAt(sx, sy, factor) {
  const [wx, wy] = toWorld(sx, sy);
  cam.z *= factor; cam.tz = null; clampCam();
  const [nx, ny] = toScreen(wx, wy); cam.x += (nx - sx) / cam.z; cam.y += (ny - sy) / cam.z; clampCam();
}
function focusRoom(id) {
  const r = ROOM[id]; if (!r) return;
  const rw = ROW[r.row], w = (r.x1 - r.x0 + 3) * T, h = (rw.floor[1] - rw.face[0] + 2) * T;
  cam.tz = Math.min(8, Math.min(sw / w, (sh - 100) / h) * 0.9); cam.tx = ((r.x0 + r.x1 + 1) / 2) * T; cam.ty = ((rw.face[0] + rw.floor[1] + 1) / 2) * T;
}
function stepCam(dt) {
  if (cam.tz == null) return;
  const k = 1 - Math.pow(0.0015, dt);
  cam.z += (cam.tz - cam.z) * k; cam.x += (cam.tx - cam.x) * k; cam.y += (cam.ty - cam.y) * k;
  if (Math.abs(cam.tz - cam.z) < 0.002 && Math.abs(cam.tx - cam.x) < 0.2) cam.tz = null;
  clampCam();
}

// ---------- DOM overlay: speech bubbles and name tags stay crisp at any zoom ----------
const bubbleEls = new Map();
let tagEl = null;
const chipEls = new Map();
function updateOverlay() {
  const sc = Math.max(0.75, Math.min(1, cam.z / 2.2));
  for (const p of people.values()) {
    const c = chipFor(p.id); let ce = chipEls.get(p.id);
    if (!c) { if (ce) { ce.remove(); chipEls.delete(p.id); } p.chipH = 0; }
    else {
      if (!ce) { ce = document.createElement('div'); overlay.appendChild(ce); chipEls.set(p.id, ce); ce.onclick = () => ce.dataset.click === 'needs' ? openPanel('needs') : openPanel('screen:' + p.id); }
      const key = c.cls + c.html; if (ce.dataset.k !== key) { ce.dataset.k = key; ce.className = 'hchip ' + c.cls; ce.innerHTML = c.html; ce.title = c.title || ''; ce.dataset.click = c.click || ''; }
      const [hx, hy] = p.head || [p.x, p.y - 22]; const [sx, sy] = toScreen(hx, hy - 4);
      ce.style.transform = `translate(${Math.round(sx - ce.offsetWidth / 2)}px, ${Math.round(sy - ce.offsetHeight * sc - 6)}px) scale(${sc})`;
      p.chipH = ce.offsetHeight * sc + 4;
    }
  }
  for (const p of people.values()) {
    const b = p.bubble && now < p.bubble.until ? p.bubble : null;
    let el = bubbleEls.get(p.id);
    if (!b) { if (el) { el.remove(); bubbleEls.delete(p.id); } continue; }
    if (!el) { el = document.createElement('div'); overlay.appendChild(el); bubbleEls.set(p.id, el); }
    const key = b.msg + b.tone + b.label;
    if (el.dataset.k !== key) { el.dataset.k = key; el.className = `bubble ${b.tone || ''}`; el.innerHTML = `${b.label ? `<small>${esc(b.label)}</small>` : ''}${esc(b.msg)}`; }
    const [hx, hy] = p.head || [p.x, p.y - 22];
    const [sx, sy] = toScreen(hx, hy - 4);
    const s = Math.max(0.75, Math.min(1, cam.z / 2.2));
    el.style.transform = `translate(${Math.round(sx - el.offsetWidth / 2)}px, ${Math.round(sy - el.offsetHeight * s - 8 - (p.chipH || 0))}px) scale(${s})`;
  }
  const target = hover || selectedPerson;
  if (target instanceof Person) {
    if (!tagEl) { tagEl = document.createElement('div'); tagEl.className = 'tag'; overlay.appendChild(tagEl); }
    const ord = currentOrder(target.id);
    const html = `${esc(target.data.name)} · ${esc(target.data.role.split('(')[0].trim())}${ord ? ` · <b>#${ord.id}</b>` : ''}`;
    if (tagEl.dataset.k !== html) { tagEl.dataset.k = html; tagEl.innerHTML = html; }
    const [sx, sy] = toScreen(target.x, target.y + 3);
    tagEl.style.transform = `translate(${Math.round(sx - tagEl.offsetWidth / 2)}px, ${Math.round(sy + 4)}px)`;
    tagEl.style.display = '';
  } else if (hover && hover.f) {
    if (!tagEl) { tagEl = document.createElement('div'); tagEl.className = 'tag'; overlay.appendChild(tagEl); }
    const label = describe(hover.f);
    if (tagEl.dataset.k !== label) { tagEl.dataset.k = label; tagEl.innerHTML = label; }
    const [sx, sy] = toScreen(hover.f.hit[0] + hover.f.hit[2] / 2, hover.f.hit[1]);
    // keep the label inside the part of the office you can see: not under the side panel, the top bar or off an edge
    const pr = panel.classList.contains('open') ? panel.getBoundingClientRect() : null, ov = overlay.getBoundingClientRect();
    const right = (pr && pr.left > ov.left + 40 ? pr.left - ov.left : ov.width) - 6, tw = tagEl.offsetWidth, th = tagEl.offsetHeight;
    const top = (document.getElementById('top')?.getBoundingClientRect().bottom || 0) - ov.top + 4;
    tagEl.style.maxWidth = Math.max(120, right - 12) + 'px';
    let tx = Math.min(Math.max(6, sx - tw / 2), right - tw), ty = sy - th - 8;
    if (ty < top) ty = toScreen(0, hover.f.hit[1] + hover.f.hit[3])[1] + 8;
    tagEl.style.transform = `translate(${Math.round(tx)}px, ${Math.round(ty)}px)`;
    tagEl.style.display = '';
  } else if (tagEl) tagEl.style.display = 'none';
}
function describe(f) {
  const nm = id => people.get(id)?.data.name || id;
  const pan = f.panel || '';
  if (pan.startsWith('screen:')) { const id = pan.slice(7), o = currentOrder(id); return `${esc(nm(id))}'s screen · ${o ? `<b>#${o.id}</b> ${esc(o.title)}` : 'idle'}`; }
  if (pan.startsWith('person:')) return `${esc(nm(pan.slice(7)))}'s chair`;
  if (pan.startsWith('board:')) { const t = screenData[pan.slice(6)]?.todos; return `${esc(nm(pan.slice(6)))}'s whiteboard · ${t ? `${t.items.filter(i => i.status === 'completed').length}/${t.items.length} done` : 'to-do list'}`; }
  const L = { 'founder:assign': '<b>Dispatch table</b> · assign work', 'founder:verdicts': '<b>Your desk</b> · verdicts', founder: 'Founder office', standup: 'Standup screen', bank: 'Bank · balances', hall: 'Hall of Fame',
    archive: 'Archive · rules and lessons', servers: 'Servers · ledger, stream, agents', library: 'Library · knowledge shelves', pitch: 'Pitch board', edit: 'Edit suite', back: 'Hex\u2019s case files',
    court: 'Courtroom · reviews and predictions', shop: 'Shop · what coins buy', vending: 'Vending machine', break: 'Break area · conversations', front: 'Front office' };
  return L[pan] || esc(pan);
}

// ---------- main loop ----------
let last = performance.now();
function frame(t) {
  now = t; const dt = Math.min(0.05, (t - last) / 1000); last = t;
  if (REPLAY) stepReplay(dt);
  const walk = REPLAY?.playing ? Math.min(4, 1 + REPLAY.speed / 120) : 1;
  for (const p of people.values()) { p.update(dt * walk); const shw = shellWait(p.id); p.mood = shw ? SHELL_MOOD(shw.ms)[2] : null; }
  stepCam(dt);
  wctx.drawImage(bg, 0, 0);
  drawFaceDecor();
  const items = [...furniture.map(f => ({ base: f.base, f })), ...[...people.values()].map(p => ({ base: p.y + (p.pose === 'sit' ? 2 : 0), p }))];
  items.sort((a, b) => a.base - b.base);
  for (const it of items) { if (it.f) drawFurniture(it.f); else { it.p.draw(wctx); if (liveOf(it.p.id)?.status === 'needs_you') drawHand(it.p); else if (it.p.mood) drawMood(it.p); } }
  drawLabels();
  drawLighting();
  drawScreens();
  drawParticles(dt);
  drawBursts();
  drawHighlight();
  // blit the world through the camera
  vctx.setTransform(1, 0, 0, 1, 0, 0);
  vctx.fillStyle = '#07060a'; vctx.fillRect(0, 0, view.width, view.height);
  vctx.imageSmoothingEnabled = false;
  vctx.setTransform(dpr * cam.z, 0, 0, dpr * cam.z, dpr * (sw / 2 - cam.x * cam.z), dpr * (sh / 2 - cam.y * cam.z));
  vctx.drawImage(world, 0, 0);
  vctx.setTransform(1, 0, 0, 1, 0, 0);
  const vg = vctx.createRadialGradient(view.width / 2, view.height / 2, view.height * 0.35, view.width / 2, view.height / 2, view.height * 0.95);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, `rgba(0,0,0,${0.45 + (darkness() - 0.06) * 0.35})`); // deeper edges at night, unchanged by day
  vctx.fillStyle = vg; vctx.fillRect(0, 0, view.width, view.height);
  updateOverlay();
  requestAnimationFrame(frame);
}
function drawHighlight() {
  const f = hover?.f; if (!f) return;
  const [x, y, w, h] = f.hit, a = 0.55 + 0.25 * Math.sin(now / 160);
  wctx.globalAlpha = a; wctx.strokeStyle = '#ffd9a8'; wctx.lineWidth = 1; wctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1); wctx.globalAlpha = 1;
}

// ---------- input ----------
let hover = null, selectedPerson = null;
function pickAt(sx, sy) {
  const [x, y] = toWorld(sx, sy);
  for (const p of [...people.values()].sort((a, b) => b.y - a.y)) if (x > p.x - 7 && x < p.x + 7 && y > p.y - 22 && y < p.y + 1) return p;
  const hits = furniture.filter(f => f.type !== 'rug' && x >= f.hit[0] && x < f.hit[0] + f.hit[2] && y >= f.hit[1] && y < f.hit[1] + f.hit[3]).sort((a, b) => b.base - a.base);
  if (hits[0]) return { f: hits[0] };
  const rug = furniture.find(f => f.type === 'rug' && x >= f.hit[0] && x < f.hit[0] + f.hit[2] && y >= f.hit[1] && y < f.hit[1] + f.hit[3]);
  const tx = Math.floor(x / T), ty = Math.floor(y / T);
  if (ty === 10 && tx >= 30) return { zone: 'wall' };
  if (ty === 10 && tx >= 15 && tx <= 23) return { zone: 'counters' };
  if (ty <= 1 && tx >= 3 && tx <= 10) return { zone: 'founder:pipeline' };
  if (ty <= 1 && tx >= 16 && tx <= 20) return { zone: 'front' };
  if (ty <= 1 && tx === 13) return { zone: 'founder:pipeline' };
  if (ty <= 1 && tx >= 24 && tx <= 28) return { zone: 'bank' };
  if (ty <= 1 && tx >= 30 && tx <= 37) return { zone: 'hall' };
  if (ty <= 1 && tx >= 39 && tx <= 45) return { zone: 'archive' };
  if (ty <= 1 && tx >= 47) return { zone: 'servers' };
  if (ty >= 14 && ty <= 15 && tx <= 9) return { zone: 'library' };
  if (ty >= 14 && ty <= 15 && tx >= 12 && tx <= 15) return { zone: tx < 14 ? 'pitch:kai' : 'pitch:zoya' };
  if (ty >= 14 && ty <= 15 && tx >= 20 && tx <= 21) return { zone: 'screen:sol' };
  if (ty >= 14 && ty <= 15 && tx >= 34 && tx <= 39) return { zone: 'back' };
  if (ty >= 14 && ty <= 15 && tx >= 41 && tx <= 47) return { zone: 'court' };
  if (ty >= 14 && ty <= 15 && tx >= 49) return { zone: 'shop' };
  if (rug) return { f: rug };
  const room = roomOf[ty]?.[tx];
  return room ? { zone: room === 'corridor' ? 'break' : room } : null;
}
function activate(h) {
  if (!h) return;
  if (h instanceof Person) return openPanel(`person:${h.id}`);
  if (h.f) {
    const p = h.f.panel;
    if (p === 'pitch') return openPanel(`pitch:${h.f.who}`);
    return openPanel(p);
  }
  openPanel(h.zone);
}
const pointers = new Map();
let drag = null, pinch = null;
view.addEventListener('pointerdown', e => {
  view.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
  if (pointers.size === 1) drag = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, moved: false };
  if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: cam.z }; drag = null; }
});
view.addEventListener('pointermove', e => {
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, [e.clientX, e.clientY]);
  if (pinch && pointers.size === 2) {
    const [a, b] = [...pointers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    zoomAt(mx, my, (pinch.z * d / pinch.d) / cam.z); return;
  }
  if (drag) {
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.hypot(dx, dy) > 5) { drag.moved = true; view.classList.add('drag'); }
    if (drag.moved) { cam.tz = null; cam.x = drag.cx - dx / cam.z; cam.y = drag.cy - dy / cam.z; clampCam(); }
    return;
  }
  hover = pickAt(e.clientX, e.clientY);
  view.classList.toggle('point', !!hover);
});
view.addEventListener('pointerup', e => {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinch = null;
  view.classList.remove('drag');
  if (drag && !drag.moved && e.button === 0) activate(pickAt(e.clientX, e.clientY));
  drag = null;
  hideHint();
});
view.addEventListener('pointerleave', () => { hover = null; });
view.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015)); hideHint(); }, { passive: false });
view.addEventListener('dblclick', e => { const [x, y] = toWorld(e.clientX, e.clientY); const id = roomOf[Math.floor(y / T)]?.[Math.floor(x / T)]; if (ROOM[id]) focusRoom(id); });
document.getElementById('z-in').onclick = () => zoomAt(sw / 2, sh / 2, 1.3);
document.getElementById('z-out').onclick = () => zoomAt(sw / 2, sh / 2, 1 / 1.3);
document.getElementById('z-fit').onclick = () => fitAll();
addEventListener('keydown', e => {
  if (e.target.matches('input, textarea, select')) return;
  if (e.key === 'Escape') closePanel();
  if (e.key === '+' || e.key === '=') zoomAt(sw / 2, sh / 2, 1.25);
  if (e.key === '-') zoomAt(sw / 2, sh / 2, 0.8);
  if (e.key === '0') fitAll();
  const pan = 40 / cam.z;
  if (e.key === 'ArrowLeft') { cam.x -= pan; clampCam(); } if (e.key === 'ArrowRight') { cam.x += pan; clampCam(); }
  if (e.key === 'ArrowUp') { cam.y -= pan; clampCam(); } if (e.key === 'ArrowDown') { cam.y += pan; clampCam(); }
});
addEventListener('resize', resize);
let hintGone = false;
function hideHint() { if (hintGone) return; hintGone = true; setTimeout(() => { document.getElementById('hint').style.opacity = 0; }, 1200); }

// ---------- panels ----------
const panel = document.getElementById('panel'), pb = document.getElementById('pb');
// the top bar wraps at narrow widths; everything placed under it follows its real height
new ResizeObserver(() => document.documentElement.style.setProperty('--top-h', Math.round(document.getElementById('top').getBoundingClientRect().height) + 'px')).observe(document.getElementById('top'));
let panelState = null;
panel.querySelector('.close').onclick = closePanel;
function closePanel() { panel.classList.remove('open'); document.body.classList.remove('panel-open'); panelState = null; selectedPerson = null; }
function openPanel(key, opts = {}) {
  lastPanelHtml = null;
  panelState = { key, ...opts };
  selectedPerson = key.startsWith('person:') ? people.get(key.slice(7)) : null;
  refreshPanel();
  panel.classList.add('open'); document.body.classList.add('panel-open');
  panel.scrollTop = 0;
}
// Background updates (stream events, the 15 s poll) never redraw a panel while you are typing in it;
// they wait until you leave the field.
let refreshWaiting = false;
const typing = () => { const a = document.activeElement; return a && pb.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName); };
function autoRefresh() { if (typing()) { refreshWaiting = true; return; } refreshPanel(); }
pb.addEventListener('focusout', () => setTimeout(() => { if (refreshWaiting && !typing()) { refreshWaiting = false; refreshPanel(); } }, 0));
const saidDraft = {};
const reacted = {}; let avoidOpen = null;
let lastPanelHtml = null;
function refreshPanel() {
  if (!panelState || !S) return;
  const { key } = panelState;
  const [kind1, arg] = key.split(':');
  const scroll = panel.scrollTop;
  panel.classList.toggle('wide', kind1 === 'founder' || key === 'founder' || kind1 === 'screen' || kind1 === 'limits' || kind1 === 'day');
  panel.classList.add('dark'); // one theme for every panel
  let html = '';
  try {
    html = kind1 === 'person' ? personPanel(arg) : kind1 === 'screen' ? screenPanel(arg) : kind1 === 'pitch' ? pitchPanel(arg) : kind1 === 'board' ? boardPanel(arg)
      : kind1 === 'founder' ? founderPanel(arg || panelState.tab || 'assign') : kind1 === 'needs' ? needsPanel() : kind1 === 'comms' ? commsPanel(arg || 'floor') : kind1 === 'limits' ? limitsPanel() : kind1 === 'day' ? dayPanel(arg) : kind1 === 'doc' ? '' : roomPanel(key);
  } catch (err) { html = `<div class="empty">Could not draw this panel: ${esc(err.message)}</div>`; }
  if (kind1 === 'doc') return;
  if (html === lastPanelHtml) return; // nothing changed: keep the DOM, so clicks and typed text are never lost
  lastPanelHtml = html;
  pb.innerHTML = html;
  panel.scrollTop = scroll;
  wirePanel();
}
const NAME = id => people.get(id)?.data.name || id;
const ava = (id, cls = 'ava-sm') => `<canvas class="${cls}" data-ava="${esc(id)}" width="24" height="29"></canvas>`;
function paintAvatars(root) {
  root.querySelectorAll('canvas[data-ava]').forEach(cv => {
    const p = people.get(cv.dataset.ava); if (!p) return;
    const g = cv.getContext('2d'); g.clearRect(0, 0, cv.width, cv.height);
    const room = ROOM[roomOf[p.desk.seat[1]]?.[p.desk.seat[0]]];
    if (cv.classList.contains('ava')) { g.fillStyle = room?.paper || '#2a2734'; g.fillRect(0, 0, 24, 29); g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(0, 22, 24, 7); }
    portrait(p, g, 12, 27);
  });
}
function wirePanel() {
  paintAvatars(pb);
  pb.querySelectorAll('[data-open]').forEach(el => el.onclick = () => { if (el.dataset.dmto) { dmWith = el.dataset.dmto; loadThread(dmWith); } openPanel(el.dataset.open); });
  paintScenes();
  pb.querySelectorAll('[data-doc]').forEach(el => el.onclick = () => openDoc(el.dataset.doc, panelState?.key));
  pb.querySelectorAll('[data-tab]').forEach(el => el.onclick = () => { panelState.key = 'founder:' + el.dataset.tab; refreshPanel(); });
  pb.querySelectorAll('[data-verdict]').forEach(b => b.onclick = async () => {
    const card = b.closest('.card'), said = card.querySelector('.said')?.value || '';
    b.disabled = true;
    const res = await fetch('/api/verdict', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ order: Number(b.dataset.order), verdict: b.dataset.verdict, said }) });
    const out = await res.json();
    if (res.ok) delete saidDraft[b.dataset.order];
    card.innerHTML = res.ok ? `<div class="${b.dataset.verdict === 'accept' ? 'ok' : 'out'}"><b>Order #${out.order}: ${esc(out.verdict)}ed.</b>${out.memory ? ` Your words went into ${esc(NAME(out.maker))}'s memory.` : ''}</div>` : `<div class="out">${esc(out.error)}</div>`;
    panelState.sticky = true; setTimeout(() => { if (panelState) panelState.sticky = false; }, 2500);
    await loadState();
  });
  pb.querySelectorAll('[data-sess]').forEach(b => b.onclick = () => { const id = panelState.key.slice(7); screenSel[id] = b.dataset.sess; loadScreen(id).then(() => { lastPanelHtml = null; refreshPanel(); }); });
  wireTerm();
  pb.querySelectorAll('[data-limview]').forEach(b => b.onclick = () => { limView = b.dataset.limview; refreshPanel(); });
  pb.querySelectorAll('[data-said]').forEach(i => i.oninput = () => { saidDraft[i.dataset.said] = i.value; });
  const form = pb.querySelector('#assign');
  if (form) wireAssign(form);
  pb.querySelectorAll('[data-approve]').forEach(b => b.onclick = async () => {
    const card = b.closest('.card'); b.disabled = true;
    try { const o = await post('/api/approve', { id: Number(b.dataset.approve), decision: b.dataset.d }); card.innerHTML = `<div class="${o.status === 'allow' ? 'ok' : 'out'}"><b>${o.status === 'allow' ? 'Allowed' : 'Denied'} once.</b> Only this call.</div>`; }
    catch (e) { card.insertAdjacentHTML('beforeend', `<div class="out">${esc(e.message)}</div>`); }
    panelState.sticky = true; setTimeout(() => { if (panelState) panelState.sticky = false; }, 2500);
  });
  pb.querySelectorAll('[data-ctab]').forEach(el => el.onclick = () => { panelState.key = 'comms:' + el.dataset.ctab; refreshPanel(); });
  pb.querySelectorAll('[data-dm]').forEach(el => el.onclick = async () => { dmWith = el.dataset.dm; await loadThread(dmWith); refreshPanel(); });
  const dmf = pb.querySelector('#dmform');
  if (dmf) {
    if (!dmThread[dmWith]) loadThread(dmWith).then(() => refreshPanel());
    const th = pb.querySelector('#thread'); if (th) th.scrollTop = th.scrollHeight;
    dmf.onsubmit = async e => { e.preventDefault(); const t = dmf.t.value.trim(); if (!t) return; dmf.t.value = '';
      try { await post('/api/dm', { employee: dmWith, text: t }); await loadThread(dmWith); } catch (err) { alert(err.message); }
      refreshPanel(); pb.querySelector('#dmform input')?.focus(); };
  }
  const sendReact = async (row, kind, line) => {
    try { const o = await post('/api/react', { event: Number(row.dataset.ev), kind, line }); reacted[row.dataset.ev] = `${kind === 'avoid' ? '🗑' : '👍'} proposed as ${o.id}`; avoidOpen = null; refreshPanel(); }
    catch (e) { row.querySelector('.react').insertAdjacentHTML('beforeend', ` <span class="out">${esc(e.message)}</span>`); }
  };
  pb.querySelectorAll('[data-react]').forEach(b => b.onclick = () => {
    const row = b.closest('[data-ev]');
    if (b.dataset.react === 'avoid') { avoidOpen = Number(row.dataset.ev); refreshPanel(); pb.querySelector(`[data-avoid="${avoidOpen}"] input`)?.focus(); return; }
    sendReact(row, 'exemplar', '');
  });
  pb.querySelectorAll('[data-avoid]').forEach(f => f.onsubmit = ev => { ev.preventDefault(); const line = f.why.value.trim(); if (line) sendReact(f.closest('[data-ev]'), 'avoid', line); else f.why.focus(); });
  pb.querySelectorAll('[data-avoid-cancel]').forEach(b => b.onclick = () => { avoidOpen = null; refreshPanel(); });
  if (panelState?.key?.startsWith('comms') && !floor.length) fetch('/api/floor').then(r => r.json()).then(f => { floor = f; refreshPanel(); });
}
const pill = s => `<span class="pill ${esc(s)}">${esc(s)}</span>`;
async function post(url, body) { const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); const j = await r.json(); if (!r.ok) throw new Error(j.error || 'failed'); return j; }
function needsPanel() {
  const list = LIVE.approvals;
  return `<div class="eyebrow">Needs you</div><h2>Permission requests</h2>
    <p class="lede">Each answer covers that one call only. Nothing here adds a standing rule. If you don't answer within about 25 seconds, Claude Code shows its own dialog in the terminal.</p>
    ${list.length ? list.map(a => `<div class="card"><div class="who">${ava(a.employee || 'atlas')}<div><div class="t">${esc(NAME(a.employee || 'atlas'))} wants to run ${esc(a.tool)}</div><div class="m">asked ${esc(localTime(a.at, false, true))} · session ${esc(a.session_id.slice(0, 8))}</div></div></div>
      <pre class="cmd">${esc(JSON.stringify(JSON.parse(a.input || '{}'), null, 1).slice(0, 600))}</pre>
      <div class="act"><button class="ok" data-approve="${a.id}" data-d="allow">Allow once</button><button class="no" data-approve="${a.id}" data-d="deny">Deny</button></div></div>`).join('') : `<div class="zero"><div class="zi">✓</div><b>Nobody is waiting on you</b><span>When a session asks for permission it appears here, and on the dock at the top of the office.</span></div>`}`;
}
let floor = [], dmWith = null; const dmThread = {};
async function loadThread(id) { try { dmThread[id] = await (await fetch('/api/thread?e=' + encodeURIComponent(id))).json(); } catch {} }
function commsPanel(tab) {
  const tabs = `<div class="tabs">${[['floor', '#floor'], ['watercooler', '#watercooler'], ['dm', 'DM']].map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-ctab="${k}">${l}</button>`).join('')}</div>`;
  let body = '';
  if (tab === 'floor') {
    const REACT = new Set(['sess_say', 'handoff', 'accepted', 'rejected', 'memory_updated', 'sess_ended', 'review_ready', 'claims_audited']);
    body = floor.length ? floor.slice().reverse().map(ev => { const w = ev.employee ? NAME(ev.employee) : 'Company';
      return `<div class="msg" data-ev="${ev.id}">${ev.employee ? ava(ev.employee) : '<i class="ava-sm"></i>'}<div><div class="m"><b>${esc(w)}</b> · ${esc(localTime(ev.at, true))}${ev.order_id ? ' · #' + ev.order_id : ''}</div><div>${esc(floorLine(ev))}</div>
        ${REACT.has(ev.type) ? `<div class="react">${reacted[ev.id] ? `<span class="m">${esc(reacted[ev.id])}</span>` : avoidOpen === ev.id ? `<form class="avoid" data-avoid="${ev.id}"><input type="text" name="why" maxlength="200" placeholder="Never this again, because… (your words)" aria-label="Why never this again" autocomplete="off"><button class="send">Propose rule</button><button type="button" data-avoid-cancel>Cancel</button></form>` : `<button data-react="exemplar" title="Shortlist as an example of what you want">👍</button><button data-react="avoid" title="Never this again: say why in one line">🗑</button>`}</div>` : ''}</div></div>`; }).join('')
      : '<div class="empty">Loading the work stream…</div>';
  }
  if (tab === 'watercooler') body = chatLog.length ? chatLog.map(c => `<div class="msg">${ava(c.from)}<div><div class="m"><b>${esc(NAME(c.from))}</b> → ${esc(NAME(c.to))} · ${c.at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div><div>${esc(c.a)}</div><div class="m">${esc(NAME(c.to))}: ${esc(c.b)}</div><div class="m">source: ${esc(c.source || '')}</div></div></div>`).join('') : `<div class="zero"><div class="zi">☕</div><b>Quiet at the watercooler</b><span>When two idle employees meet they talk. Every line comes from a real memory lesson or ledger row, never invented.</span></div>`;
  if (tab === 'dm') {
    const who = dmWith || (S.employees.find(e => liveOf(e.id)) || S.employees[0]).id; dmWith = who;
    const lv = liveOf(who), on = lv && ['running', 'shell', 'needs_you'].includes(lv.status);
    body = `<div class="dmpick">${S.employees.map(e => `<button class="${e.id === who ? 'on' : ''}" data-dm="${e.id}" title="${esc(e.name)}">${ava(e.id)}<span>${esc(e.name)}</span>${liveOf(e.id) && ['running', 'shell', 'needs_you'].includes(liveOf(e.id).status) ? '<i></i>' : ''}</button>`).join('')}</div>
      <div class="thread" id="thread">${(dmThread[who] || []).map(m => `<div class="bub ${m.kind}"><div>${esc(m.text)}</div><small>${m.kind === 'founder' ? 'You' : esc(NAME(who))} · ${esc(localTime(m.at))}${m.kind === 'founder' ? (m.delivered_at ? ' · delivered' : ' · waiting') : ''}</small></div>`).join('') || `<div class="empty">No messages with ${esc(NAME(who))} yet. Their progress updates from real sessions appear here too.</div>`}</div>
      <form id="dmform" class="dmform"><input name="t" autocomplete="off" placeholder="Message ${esc(NAME(who))}…" aria-label="Message"><button class="send">Send</button></form>
      <div class="m" style="margin-top:6px">${on ? `${esc(NAME(who))} is in a live session: your message reaches them at their next tool call.` : `${esc(NAME(who))} has no live session. The message waits and is delivered when they next work.`}</div>`;
  }
  return `<div class="eyebrow">Comms</div><h2>Work stream</h2><p class="lede">Every line is a row in company.db. 👍 shortlists an example; 🗑 plus one line proposes an avoid rule. Both go to ledger/proposed.json, not into the rules, until you confirm them.</p>${tabs}${body}`;
}
function floorLine(ev) { const d = document.createElement('div'); pushTicker(ev, d); return d.textContent; }
const quote = s => s ? `<blockquote>“${esc(s)}”</blockquote>` : '';
const day = s => String(s || '').slice(0, 10);
function meter(label, v, extra = '') { const cls = v >= 70 ? 'good' : v >= 50 ? 'mid' : 'low'; return `<div class="meter"><span>${esc(label)}</span><div class="bar ${cls}"><i style="width:${v}%"></i></div><small>${v}%${extra}</small></div>`; }
function orderCard(o, opts = {}) {
  return `<div class="card ${opts.cls || ''}"><div class="t">#${o.id} · ${esc(o.title)}</div>
    <div class="m">${pill(o.status)} ${esc(o.project)} · ${esc(o.task_type)} · ${o.staff ? 'team ' + esc(o.staff.map(NAME).join(', ')) : 'by ' + esc(NAME(o.maker))}${o.imported ? ' <span class="pill imp">imported</span>' : ''}</div>
    ${o.said ? quote(o.said) : ''}${opts.extra || ''}</div>`;
}
function personPanel(id) {
  const e = S.employees.find(x => x.id === id); if (!e) return '<div class="empty">Not hired.</div>';
  const ch = e.charter || {}, rec = e.record || {}, look = people.get(id)?.look || {};
  const mine = e.current || [];
  const lv = liveOf(id);
  const live = lv && lv.status !== 'ended';
  const state = live ? { needs_you: ['needs', 'Needs you'], shell: ['busy', 'Waiting on a shell'], running: ['busy', 'Working'], idle: ['idle', 'Session open'], disconnected: ['bad', 'Disconnected'] }[lv.status] : null;
  const [sc, st] = e.status === 'probation' ? ['bad', 'On probation'] : state || ['off', mine.length ? 'Assigned, not working' : 'Off shift'];
  const trustE = Object.entries(e.trust || {});
  const hist = (S.history || []).filter(h => h.maker === id);
  const best = hist.find(h => h.verdict === 'accept' && h.said), wall = hist.find(h => h.verdict === 'reject' && h.said);
  const bought = (S.purchases || []).filter(p => p.employee === id).slice(0, 12);
  const talk = chatLog.filter(c => c.from === id || c.to === id).slice(0, 4);
  const top = (S.hall?.top_earners || [])[0]?.employee === id;
  // badges: every one is computed from ledger rows, nothing decorative
  const badges = [
    rec.accepted ? ['ship', `${rec.accepted}`, `${rec.accepted} accepted by you`] : null,
    top ? ['crown', '1', 'Top earner in the Hall of Fame'] : null,
    ...trustE.filter(([, v]) => v.trust >= 70).map(([t, v]) => ['trust', `${v.trust}`, `Trusted at ${t}: ${v.trust}%`]),
    (e.memory || []).length ? ['book', `${e.memory.length}`, `${e.memory.length} lessons in memory, from your words`] : null,
    rec.rejected ? ['wall', `${rec.rejected}`, `${rec.rejected} rejected, on the Wall`] : null,
    e.status === 'probation' ? ['warn', '!', 'On probation'] : null,
    live ? ['live', '●', 'In a live Claude Code session'] : null,
  ].filter(Boolean);
  const ring = (t, v) => { const c = 2 * Math.PI * 19, col = v.trust >= 70 ? '#46c37b' : v.trust >= 50 ? '#e8b84a' : '#ff6a5a';
    return `<div class="ring" title="${esc(t)}: ${v.trust}% over ${v.orders} orders"><div class="rg"><svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="19" class="tr"/><circle cx="24" cy="24" r="19" class="fg" style="stroke:${col};stroke-dasharray:${(v.trust / 100 * c).toFixed(1)} ${c.toFixed(1)}"/></svg><b>${v.trust}</b></div><span>${esc(t)}</span><small>${v.orders} order${v.orders === 1 ? "" : "s"} · you review ${v.founder_reviews}</small></div>`; };
  const nowCard = live ? `<div class="pc-now ${sc}"><div class="k">${lv.status === 'needs_you' ? 'Waiting on you' : lv.status === 'shell' ? 'Waiting on a shell' : 'Right now'}</div>
      <div class="v">${lv.order_id ? `<b>#${lv.order_id}</b> ${esc((S.orders || []).find(o => o.id === lv.order_id)?.title || '')}` : 'Session open'}</div>
      <div class="d">${esc(lv.tool || (lv.last_tool ? 'last: ' + lv.last_tool : 'thinking'))} · ${ktok(lv.tokens)} tokens · since ${esc(localTime(lv.started_at))}</div></div>`
    : mine.length ? `<div class="pc-now off"><div class="k">Assigned</div><div class="v">${mine.map(o => `<b>#${o.id}</b> ${esc(o.title)}`).join('<br>')}</div><div class="d">No live session: nothing is running for this right now.</div></div>` : '';
  const lum = c => { const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(c || ''); return m ? (0.2126 * parseInt(m[1], 16) + 0.7152 * parseInt(m[2], 16) + 0.0722 * parseInt(m[3], 16)) / 255 : 0; };
  const accent = [look.ex, look.shirt, look.hair, '#ff6a2b'].find(c => lum(c) > 0.32 && lum(c) < 0.92) || '#ff6a2b';
  const base = lum(look.shirt) > 0.08 ? look.shirt : accent;
  return `<div class="pc" style="--a:${esc(base)};--b:${esc(accent)}">
    <div class="pc-banner"><canvas class="pc-scene" data-scene="${esc(id)}" width="480" height="150"></canvas><div class="pc-dept">${esc(ch.department || '')}</div></div>
    <div class="pc-head"><div class="pc-ava ${sc}">${ava(id, 'ava-xl')}<i title="${esc(st)}"></i></div>
      <div class="pc-badges">${badges.map(([k, n, t]) => `<span class="bdg ${k}" title="${esc(t)}"><i></i>${esc(n)}</span>`).join('')}</div></div>
    <div class="pc-card">
      <h2>${esc(e.name)}</h2><div class="pc-role">${esc(e.role)}</div>
      <div class="pc-state ${sc}"><i></i>${esc(st)}</div>
      ${(ch.tags || []).length ? `<div class="pc-tags">${ch.tags.map(t => `<span>${esc(t)}</span>`).join('')}</div>` : ''}
      ${nowCard}
      <div class="pc-stats"><div><b class="coin">${e.coins}</b><span>coins</span></div><div><b>${rec.accepted || 0}<small>/${(rec.accepted || 0) + (rec.rejected || 0)}</small></b><span>accepted</span></div><div><b>${rec.unrated || 0}</b><span>unrated past jobs</span></div><div><b>${lv ? ktok(lv.tokens) : '—'}</b><span>${lv ? 'tokens, last session' : 'no session yet'}</span></div></div>
      <div class="pc-sec"><h4>Trust by task type</h4>${trustE.length ? `<div class="rings">${trustE.map(([t, v]) => ring(t, v)).join('')}</div>` : '<p class="pc-empty">No reviewed orders yet, so you review everything they make.</p>'}</div>
      ${best || wall ? `<div class="pc-sec"><h4>Showcase</h4><div class="show">${best ? `<div class="sh win"><div class="k">Best work · #${best.id}</div><div class="t">${esc(best.title)}</div><q>${esc(best.said)}</q></div>` : ''}${wall ? `<div class="sh wall"><div class="k">On the Wall · #${wall.id}</div><div class="t">${esc(wall.title)}</div><q>${esc(wall.said)}</q></div>` : ''}</div></div>` : ''}
      <div class="pc-sec pc-cols"><div><h4>Strengths</h4><ul>${(ch.strengths || []).map(s => `<li>${esc(s)}</li>`).join('')}</ul></div>
        <div><h4>Likes · dislikes</h4><ul>${(ch.likes || []).map(s => `<li class="like">${esc(s)}</li>`).join('')}${(ch.dislikes || []).map(s => `<li class="dislike">${esc(s)}</li>`).join('')}</ul></div></div>
      <div class="pc-sec"><h4>What you told them</h4>${(e.memory || []).length ? e.memory.slice(0, 6).map(m => { const q = m.match(/“?"(.+)"”?$/); const head = m.replace(/:\s*".*$/, ''); return `<div class="mem ${/REJECTED/.test(m) ? 'wall' : 'win'}"><div class="k">${esc(head)}</div>${q ? `<q>${esc(q[1])}</q>` : ''}</div>`; }).join('') : '<p class="pc-empty">No lessons yet. Your next verdict with words lands here.</p>'}</div>
      <div class="pc-sec"><h4>Inventory</h4>${bought.length ? `<div class="inv">${bought.map(b => `<div class="slot" title="${esc(b.name)} · ${esc(b.rule)} · ${day(b.at)} · −${b.cost} CR">${itemGlyph(b.item)}</div>`).join('')}${Array.from({ length: Math.max(0, 6 - bought.length) }, () => '<div class="slot empty"></div>').join('')}</div>` : '<p class="pc-empty">Nothing bought yet. Coins buy knowledge packs, consults and Opus passes, never real spend.</p>'}</div>
      <div class="pc-sec"><h4>Recent work</h4>${hist.slice(0, 5).map(h => `<div class="rw">${(v => `<span class="pill ${esc(v)}">${esc(v)}</span>`)(!h.verdict || h.verdict === 'unknown' ? (h.status === 'closed' ? 'unrated' : h.status) : h.verdict)}<b>#${h.id}</b> ${esc(h.title)}<small>${esc(h.project)} · ${day(h.closed_at || h.created_at)}</small></div>`).join('') || '<p class="pc-empty">None yet.</p>'}</div>
      ${talk.length ? `<div class="pc-sec"><h4>Overheard</h4>${talk.map(c => `<div class="mem"><div class="k">${esc(NAME(c.from))} to ${esc(NAME(c.to))} · from ${esc(c.source)}</div><q>${esc(c.a)}</q></div>`).join('')}</div>` : ''}
      <div class="pc-sec"><h4>Desk card</h4><div class="kv"><span>Desk</span><b>${esc(ch.desk)}</b><span>Shelves</span><b>${(ch.shelves || []).map(s => `<a href="#" data-doc="shelves/${esc(s)}/README.md">${esc(s)}</a>`).join(', ')}</b>
        <span>Hands off to</span><b>${esc(String(ch.hands_off_to || '—').split(',').map(x => NAME(x.trim())).join(', '))}</b><span>Model</span><b>${esc(ch.model)}</b><span>Quirk</span><b>${esc(ch.quirk)}</b><span>Mandate</span><b>${esc(ch.mandate)}</b></div></div>
      <div class="pc-acts"><button data-open="comms:dm" data-dmto="${esc(id)}">Message ${esc(e.name)}</button><button data-open="screen:${esc(id)}">Open their screen</button></div>
    </div></div>`;
}
// Banner: a live crop of the office around their desk.
function paintScenes() {
  if (!panel.classList.contains('open')) return;
  pb.querySelectorAll('canvas[data-scene]').forEach(cv => {
    const d = DESKS[cv.dataset.scene]; if (!d) return;
    const g = cv.getContext('2d'); g.imageSmoothingEnabled = false;
    const w = 15 * T, h = w * cv.height / cv.width, cx = (d.desk[0] + 1.5) * T, cy = (d.desk[1] + 0.6) * T;
    const sx = Math.max(0, Math.min(PW - w, cx - w / 2)), sy = Math.max(0, Math.min(PH - h, cy - h * 0.62));
    g.drawImage(world, sx, sy, w, h, 0, 0, cv.width, cv.height);
  });
}
setInterval(paintScenes, 200);
function itemGlyph(k) { const c = document.createElement('canvas'); c.width = 10; c.height = 10; drawItemIcon(c.getContext('2d'), k, 0, 0); return `<img src="${c.toDataURL()}" width="20" height="20" style="image-rendering:pixelated" alt="">`; }
const STAGES = ['queued', 'working', 'review', 'founder', 'closed'];
// ---------- Their screen: the real Claude Code session, read from its transcript (no model calls, no tokens) ----------
const screenData = {}; const screenSel = {}; let screenTimer = null;
// The whiteboard by a desk: the to-do list from that employee's latest session, exactly as they wrote it.
function boardPanel(id) {
  const e = S.employees.find(x => x.id === id) || { name: id, role: '' }, d = screenData[id];
  if (!d) { loadScreen(id); return `<div class="eyebrow">Whiteboard</div><h2>${esc(e.name)}'s to-do list</h2><div class="empty">Reading their latest session…</div>`; }
  const t = d.todos, done = t ? t.items.filter(i => i.status === 'completed').length : 0;
  const mark = { completed: '✓', in_progress: '●', pending: '○' };
  return `<div class="who">${ava(id)}<div><div class="eyebrow">Whiteboard · ${esc(e.role)}</div><h2 style="margin:2px 0 0">${esc(e.name)}'s to-do list</h2></div></div>
    <p class="lede">The list ${esc(e.name)} keeps while working, copied from their latest Claude Code session. Nothing here is written by the office.</p>
    ${t ? `<div class="tboard"><div class="tb-head"><span>${done} of ${t.items.length} done</span><i><b style="width:${t.items.length ? Math.round(100 * done / t.items.length) : 0}%"></b></i>${t.at ? `<small>updated ${localTime(t.at.replace('T', ' ').slice(0, 19))}</small>` : ''}</div>
      ${t.items.map(i => `<div class="tb-item ${i.status}"><span class="tb-m">${mark[i.status]}</span><span>${esc(i.text)}</span></div>`).join('')}</div>`
      : `<div class="zero"><div class="zi">✎</div><b>The board is clean</b><span>${esc(e.name)}'s latest session has no to-do list. It appears here the moment they write one.</span></div>`}
    <div class="pc-acts" style="margin-top:14px"><button data-open="screen:${esc(id)}">Open their screen</button></div>`;
}
async function loadScreen(id) {
  try {
    const q = new URLSearchParams({ e: id }); if (screenSel[id]) q.set('s', screenSel[id]);
    const d = await (await fetch('/api/screen?' + q)).json(); const prev = screenData[id];
    screenData[id] = d;
    const sig = x => x ? JSON.stringify([x.session?.id, x.session?.status, x.session?.tool, x.session?.tokens, x.items.length, x.items[x.items.length - 1]]) : '';
    if (sig(prev) !== sig(d) && panelState?.key === 'screen:' + id) paintTerm(id);
    if (panelState?.key === 'board:' + id && (!prev || JSON.stringify(prev.todos) !== JSON.stringify(d.todos))) refreshPanel();
  } catch { /* keep the last screen */ }
}
function watchScreen(id) {
  clearInterval(screenTimer); termStick = true;
  loadScreen(id);
  screenTimer = setInterval(() => { if (panelState?.key !== 'screen:' + id) { clearInterval(screenTimer); return; } loadScreen(id); }, 1500);
}
const mdl = s => esc(s).replace(/`([^`\n]+)`/g, '<code>$1</code>').replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/^#{1,4} (.+)$/gm, '<b>$1</b>').replace(/\n/g, '<br>');
function termHtml(id) {
  const d = screenData[id];
  if (!d) return '<div class="t-dim">Connecting to their screen…</div>';
  if (!d.session) return `<div class="t-dim">${esc(NAME(id))} has not opened a Claude Code session yet. When they work, every step shows here as it happens.</div>`;
  const s = d.session, liveNow = ['running', 'shell', 'needs_you'].includes(s.status);
  const results = new Map(d.items.filter(i => i.k === 'result').map(i => [i.id, i]));
  const out = []; const last = d.items[d.items.length - 1];
  for (const i of d.items) {
    if (i.k === 'prompt') out.push(`<div class="t-prompt"><span>›</span><div>${mdl(i.text)}</div></div>`);
    else if (i.k === 'dm') out.push(`<div class="t-dm">✉ Your message reached them · “${esc(i.text)}”</div>`);
    else if (i.k === 'say') out.push(`<div class="t-say"><i>●</i><div>${mdl(i.text)}</div></div>`);
    else if (i.k === 'notice') out.push(`<div class="t-notice">⚠ ${esc(i.text)}</div>`);
    else if (i.k === 'think') { if (i === last && liveNow) out.push('<div class="t-think">✻ Thinking…</div>'); }
    else if (i.k === 'tool') {
      const res = results.get(i.id), state = res ? (res.error ? 'err' : 'ok') : liveNow ? 'run' : 'ok';
      let body = '';
      if (i.diff) body = `<div class="t-diff">${i.diff.old.split('\n').map(l => `<div class="del">- ${esc(l)}</div>`).join('')}${i.diff.new.split('\n').map(l => `<div class="add">+ ${esc(l)}</div>`).join('')}</div>`;
      else if (i.write != null) body = `<div class="t-diff">${i.write.split('\n').map(l => `<div class="add">+ ${esc(l)}</div>`).join('')}</div>`;
      const resLine = res && i.name === 'Read' && !res.error ? `<div class="t-out">⎿ Read ${res.lines || (res.text.match(/^\s*\d+\t/gm) || []).length} lines</div>` : res ? (i.diff || i.write != null ? (res.error ? `<div class="t-out err">⎿ ${esc(res.text)}</div>` : '') : `<div class="t-out ${res.error ? 'err' : ''}">⎿ ${esc(res.text) || '<span class="t-dim">(no output)</span>'}${res.more ? '<span class="t-dim"> … more</span>' : ''}</div>`)
        : state === 'run' ? `<div class="t-out"><span class="t-run">⎿ running…</span></div>` : '';
      out.push(`<div class="t-tool"><div class="t-call"><i class="${state}">●</i><b>${esc(i.name)}</b>(<span>${esc(i.arg || '')}</span>)${i.desc ? `<em> · ${esc(i.desc)}</em>` : ''}</div>${body}${resLine}</div>`);
    }
  }
  const since = s.tool_at || s.last_at, el = since ? Math.max(0, Date.now() + skew - ts(since)) : 0;
  const foot = s.status === 'running' ? `<div class="t-foot run"><span class="spin">✻</span> Working… · ${dur(el)} · ${ktok(s.tokens)} tokens</div>`
    : s.status === 'needs_you' ? `<div class="t-foot need">✋ Waiting for your permission · <a href="#" data-open="needs">answer here</a> or in the terminal</div>`
    : s.status === 'shell' ? `<div class="t-foot shell">⏳ Waiting on a shell · ${dur(el)}</div>`
    : s.status === 'idle' ? '<div class="t-foot">Session open · waiting for a prompt</div>'
    : s.status === 'disconnected' ? '<div class="t-foot err">Disconnected · the session stopped reporting</div>'
    : `<div class="t-foot">Session ended · ${ktok(s.tokens)} tokens</div>`;
  return (out.join('') || '<div class="t-dim">Session started. Nothing on screen yet.</div>') + foot;
}
// the terminal follows new lines while you are at the bottom; scroll up to read and it stays put
let termStick = true, termTop = 0;
function wireTerm() {
  const t = pb.querySelector('#term'); if (!t) return;
  t.scrollTop = termStick ? t.scrollHeight : termTop;
  t.onscroll = () => { termStick = t.scrollHeight - t.scrollTop - t.clientHeight < 40; termTop = t.scrollTop; };
  t.querySelectorAll('[data-open]').forEach(a => a.onclick = ev => { ev.preventDefault(); openPanel(a.dataset.open); });
}
function paintTerm(id) {
  const t = pb.querySelector('#term'); if (!t) return;
  t.innerHTML = termHtml(id); lastPanelHtml = null;
  const h = pb.querySelector('#termhead'); if (h) h.innerHTML = termHead(id);
  wireTerm();
}
function termHead(id) {
  const s = screenData[id]?.session; if (!s) return '<span class="t-dim">no session</span>';
  const liveNow = ['running', 'shell', 'needs_you'].includes(s.status);
  return `<span class="dot ${liveNow ? 'on' : ''}"></span>${liveNow ? 'LIVE' : esc(s.status)} · ${s.agent_type ? esc(s.agent_type) + ' agent' : 'main session'}${s.order_id ? ' · #' + s.order_id : ''} · ${ktok(s.tokens)} tok · ${s.tools || 0} tools`;
}
function screenPanel(id) {
  const e = S.employees.find(x => x.id === id); if (!e) return '';
  if (!screenData[id] || !screenTimer) setTimeout(() => watchScreen(id), 0);
  const mine = e.current || [], d = screenData[id];
  const tabs = (d?.recent || []).length > 1 ? `<div class="t-tabs">${d.recent.map((r, n) => `<button data-sess="${esc(r.id)}" class="${(screenSel[id] ? screenSel[id] === r.id : d.session?.id === r.id) ? 'on' : ''}">${n === 0 ? 'Latest' : localTime(r.started_at)}${r.agent_type ? ' · agent' : ''}${['running', 'shell', 'needs_you'].includes(r.status) ? ' ●' : ''}</button>`).join('')}</div>` : '';
  const orders = mine.map(o => `<div class="card"><div class="t">#${o.id} · ${esc(o.title)}</div><div class="m">${pill(o.status)} ${esc(o.project)} · ${esc(o.task_type)} · ${o.maker === id ? 'maker' : 'support'}${o.status === 'queued' ? ` · type “start #${o.id}” in Claude Code here` : ''}</div></div>`).join('');
  return `<div class="who">${ava(id)}<div><div class="eyebrow">${esc(e.role)}</div><h2 style="margin:2px 0 0">${esc(e.name)}'s screen</h2></div></div>
    <div class="term-wrap"><div class="term-bar"><i></i><i></i><i></i><span id="termhead">${termHead(id)}</span></div>${tabs}<div class="term" id="term">${termHtml(id)}</div></div>
    <p class="m" style="margin:8px 0 0">Read straight from their Claude Code transcript on this computer: no model calls, no tokens spent.</p>
    ${orders ? '<h3>On their desk</h3>' + orders : ''}
    <div class="row2" style="margin-top:16px"><button class="send" data-open="comms:dm" data-dmto="${esc(id)}">Message ${esc(e.name)}</button><button class="send" data-open="person:${esc(id)}">Open ${esc(e.name)}'s profile</button></div>`;
}
function pitchPanel(id) {
  const designs = (S.history || []).filter(h => h.maker === id && ['design', 'motion'].includes(h.task_type));
  return `<div class="eyebrow">Studio · pitch board</div><h2>${esc(NAME(id))}'s pitches</h2><p class="lede">Every direction ${esc(NAME(id))} showed you, with your verdict.</p>
    <h3>On the board</h3>${designs.map(h => orderCard(h, { cls: h.verdict === 'reject' ? 'wall' : h.verdict === 'accept' ? 'win' : '' })).join('') || '<div class="empty">No pitches yet.</div>'}`;
}
function founderPanel(tab) {
  const orders = S.orders || [];
  const tabs = `<div class="tabs">${[['assign', 'Assign work'], ['verdicts', `Verdicts (${orders.filter(o => ['founder', 'review'].includes(o.status)).length})`], ['pipeline', 'Pipeline'], ['history', 'History']].map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-tab="${k}">${l}</button>`).join('')}</div>`;
  let body = '';
  if (tab === 'assign') body = assignForm();
  if (tab === 'verdicts') {
    const list = orders.filter(o => ['review', 'founder'].includes(o.status));
    const busy = orders.filter(o => !['review', 'founder', 'queued'].includes(o.status));
    const wait = busy.length ? `<div class="vwait"><h4>Still in progress · ${busy.length}</h4>${busy.map(o => `<div class="vw">${ava(o.maker)}<div><b>#${o.id} ${esc(o.title)}</b><small>${esc(NAME(o.maker))} · ${o.status === 'submitted' ? 'work still running' : 'no handoff yet'}</small></div>${pill(o.status)}</div>`).join('')}</div>` : '';
    body = (list.length ? list.map(o => `<div class="card"><div class="t">#${o.id} · ${esc(o.title)}</div><div class="m">${pill(o.status)} ${esc(o.project)} · maker ${esc(NAME(o.maker))}${o.prediction ? ` · Vex predicts <b>${esc(o.prediction)}</b>` : ''}</div>
      <input type="text" class="said" data-said="${o.id}" value="${esc(saidDraft[o.id] || '')}" placeholder="Your exact words (they go into ${esc(NAME(o.maker))}'s memory)" aria-label="Your verdict in your own words">
      <div class="act"><button class="ok" data-verdict="accept" data-order="${o.id}">Accept</button><button class="no" data-verdict="reject" data-order="${o.id}">Reject</button></div></div>`).join('')
      : `<div class="zero"><div class="zi">✓</div><b>You're clear</b><span>Nothing is waiting for your verdict. A job lands here once its maker hands off with evidence.</span></div>`) + wait;
  }
  if (tab === 'pipeline') {
    const done = (S.history || []).filter(h => h.status === 'closed').slice(0, 6);
    const col = (title, list) => `<div><h5>${title} · ${list.length}</h5>${list.map(o => `<div class="card"><div class="who">${ava(o.maker)}<div><div class="t">#${o.id} ${esc(o.title)}</div><div class="m">${esc(o.project)}</div></div></div></div>`).join('') || '<div class="empty">—</div>'}</div>`;
    body = `<div class="pipe">${col('Queued', orders.filter(o => o.status === 'queued'))}${col('Working', orders.filter(o => ['working', 'revision', 'transfer'].includes(o.status)))}${col('Review', orders.filter(o => o.status === 'founder'))}${col('Done', done)}</div>`;
  }
  if (tab === 'history') {
    const h = S.history || [];
    const rated = h.filter(x => x.verdict === 'accept' || x.verdict === 'reject');
    body = `<p class="lede">${h.length} orders, ${rated.length} with your verdict in your words. Past sessions were imported with the session id; unrated ones earned no coins.</p>` + h.map(o => orderCard(o, { cls: o.verdict === 'reject' ? 'wall' : o.verdict === 'accept' ? 'win' : '', extra: o.source ? `<div class="m" style="margin-top:6px">source: ${esc(o.source)} · ${day(o.created_at)}</div>` : '' })).join('');
  }
  return `<div class="eyebrow">Founder office</div><h2>Dispatch</h2><p class="lede">Write the task once. Atlas routes it by trust and workload; each employee reads only their order, their shelves and your past words.</p>${tabs}${body}`;
}
const TYPES = ['design', 'research', 'motion', 'engineering', 'security', 'writing', 'review', 'ops'];
const SUGGEST = { design: ['kai', 'zoya', 'mira'], research: ['mira', 'hex'], motion: ['juno', 'kai'], engineering: ['sol', 'hex'], security: ['hex', 'sol'], writing: ['noor', 'zoya'], review: ['vex'], ops: ['atlas', 'sol'] };
let draft = { title: '', project: '', type: 'design', staff: [], base: 100 }, lastQueued = '';
function assignForm() {
  const projects = [...new Set([...(S.library?.projects || []).map(p => p.id), ...(S.history || []).map(h => h.project)])].sort();
  const t = draft.type;
  const cards = S.employees.map(e => {
    const tr = e.trust?.[t], on = draft.staff.includes(e.id), sug = (SUGGEST[t] || []).includes(e.id);
    return `<button type="button" class="pick ${on ? 'on' : ''}" data-pick="${e.id}" aria-pressed="${on}" aria-label="${esc(e.name)}, ${esc(e.role.split('(')[0].trim())}${draft.staff[0] === e.id ? ', maker' : ''}">${sug ? '<span class="sug">FITS</span>' : ''}${draft.staff[0] === e.id ? '<span class="mk">MAKER</span>' : ''}${ava(e.id)}<div><div class="nm">${esc(e.name)}</div><div class="rl">${esc(e.role.split('(')[0])}</div><div class="tr">${tr ? `${tr.trust}% ${esc(t)}` : `new to ${esc(t)}`} · ${e.coins} CR</div></div></button>`;
  }).join('');
  return `<form id="assign" autocomplete="off">
    <label class="f" for="a-title">What needs doing</label><textarea id="a-title" maxlength="140" placeholder="e.g. Redesign the onboarding screen around one hero image" required>${esc(draft.title)}</textarea>
    <div class="row2"><div><label class="f" for="a-proj">Project</label><input type="text" id="a-proj" list="a-projects" value="${esc(draft.project)}" placeholder="my-app" required><datalist id="a-projects">${projects.map(p => `<option value="${esc(p)}">`).join('')}</datalist></div>
      <div><label class="f" for="a-type">Task type</label><select id="a-type">${TYPES.map(x => `<option ${x === t ? 'selected' : ''}>${x}</option>`).join('')}</select></div></div>
    <label class="f">Team · first pick is the maker</label><div class="staff">${cards}</div>
    <label class="f" for="a-base">Escrow · <span id="a-base-v">${draft.base}</span> CR paid on acceptance</label><input type="range" id="a-base" min="50" max="300" step="25" value="${draft.base}" style="width:100%">
    <button class="send" id="a-send" type="submit">Queue order for ${draft.staff.length ? esc(draft.staff.map(NAME).join(', ')) : '…'}</button>
    <div id="a-out">${lastQueued}</div>
    <div class="note">Nothing runs from this page. The order waits on the dispatch table until a Claude Code session in this company's folder starts it (say “start the queue”). That keeps model use and spend in your hands.</div></form>`;
}
function wireAssign(form) {
  const sync = () => { draft.title = form.querySelector('#a-title').value; draft.project = form.querySelector('#a-proj').value; draft.base = Number(form.querySelector('#a-base').value); };
  form.querySelector('#a-title').oninput = sync; form.querySelector('#a-proj').oninput = sync;
  form.querySelector('#a-type').onchange = e => { sync(); draft.type = e.target.value; refreshPanel(); };
  form.querySelector('#a-base').oninput = e => { form.querySelector('#a-base-v').textContent = e.target.value; };
  form.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => {
    sync(); const id = b.dataset.pick;
    draft.staff = draft.staff.includes(id) ? draft.staff.filter(x => x !== id) : [...draft.staff, id];
    refreshPanel();
  });
  form.onsubmit = async ev => {
    ev.preventDefault(); sync();
    const out = form.querySelector('#a-out');
    if (!draft.staff.length) { out.innerHTML = '<div class="note">Pick at least one employee.</div>'; return; }
    const btn = form.querySelector('#a-send'); btn.disabled = true;
    const res = await fetch('/api/order', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: draft.title, project: draft.project.trim().toLowerCase(), type: draft.type, staff: draft.staff, base: draft.base }) });
    const r = await res.json();
    if (!res.ok) { out.innerHTML = `<div class="note">${esc(r.error)}</div>`; btn.disabled = false; return; }
    lastQueued = `<div class="note"><b>Queued as #${r.order}:</b> ${esc(r.title)}. ${esc(NAME(r.maker))} makes it (trust ${r.maker_trust.trust}% on ${esc(draft.type)}, you review ${esc(r.maker_trust.founder_reviews)}).${(r.purchases || []).length ? ` Bought for it: ${r.purchases.map(p => esc(NAME(p.by)) + ' → ' + esc(S.items[p.item]?.name)).join(', ')}.` : ''} Start it in Claude Code with <code>start #${r.order}</code>.</div>`;
    draft = { title: '', project: '', type: draft.type, staff: [], base: 100 };
    await loadState();
    refreshPanel();
  };
}
async function openDoc(path, back) {
  lastPanelHtml = null;
  panelState = { key: 'doc:' + path, sticky: true, back };
  panel.classList.add('open'); panel.classList.remove('wide');
  pb.innerHTML = '<div class="muted">Opening…</div>';
  const res = await fetch('/api/doc?path=' + encodeURIComponent(path)); const d = await res.json();
  pb.innerHTML = `<button class="back" data-open="${esc(back || 'library')}">← Back</button><div class="eyebrow" style="margin-top:12px">${esc(d.path || path)}</div><div class="doc">${res.ok ? md(d.text) : `<p class="empty">${esc(d.error)}</p>`}</div>`;
  pb.querySelectorAll('[data-open]').forEach(el => el.onclick = () => openPanel(el.dataset.open));
  panel.scrollTop = 0;
}
function md(src) {
  const lines = String(src).split('\n'); let out = '', list = false, code = false;
  const inline = s => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  for (const l of lines) {
    if (l.startsWith('```')) { out += code ? '</pre>' : '<pre>'; code = !code; continue; }
    if (code) { out += esc(l) + '\n'; continue; }
    if (/^\s*[-*] /.test(l)) { if (!list) { out += '<ul>'; list = true; } out += `<li>${inline(l.replace(/^\s*[-*] /, ''))}</li>`; continue; }
    if (list) { out += '</ul>'; list = false; }
    const h = l.match(/^(#{1,3}) (.+)/);
    if (h) out += `<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`;
    else if (l.startsWith('|')) out += `<div style="font:12.5px var(--num);white-space:pre-wrap">${esc(l)}</div>`;
    else if (l.trim()) out += `<p>${inline(l)}</p>`;
  }
  return out + (list ? '</ul>' : '') + (code ? '</pre>' : '');
}
function roomPanel(key) {
  const orders = S.orders || [];
  const head = (eyebrow, title, lede) => `<div class="eyebrow">${esc(eyebrow)}</div><h2>${esc(title)}</h2>${lede ? `<p class="lede">${esc(lede)}</p>` : ''}`;
  const empBy = (sorter) => S.employees.slice().sort(sorter);
  switch (key) {
    case 'founder': case 'founder:pipeline': return founderPanel(key === 'founder' ? 'assign' : 'pipeline');
    case 'wall': return head('Corridor', 'The Wall', 'Every direction you rejected, in your words. Proposing any of these again costs 50 CR.') +
      `${(S.wall || []).map(e => `<div class="card wall"><div class="m">${esc(e.project)} · ${esc(e.domain)} · ${esc(e.scope)}${e.exact ? '' : ' · summary, not your exact words'} · ${esc(e.date)}</div>${quote(e.said)}${(e.avoid || []).length ? `<div class="m" style="margin-top:6px">avoid: ${esc(e.avoid.join(' · '))}</div>` : ''}</div>`).join('')}`;
    case 'archive': return head('Archive · Noor', 'Rules and lessons', 'Approved directions, rules and proposals waiting for your yes. Every rejection lives on the Wall outside.') +
      `${(S.rules || []).map(e => `<div class="card rule"><div class="m">${pill(e.status === 'proposed' ? 'proposed' : e.verdict)} ${esc(e.project === '*' ? 'company' : e.project)} · ${esc(e.scope)} · ${esc(e.date)}</div>${quote(e.said)}${e.note ? `<div class="m" style="margin-top:6px">${esc(e.note)}</div>` : ''}${(e.prefer || []).length ? `<div class="m" style="margin-top:6px">prefer: ${esc(e.prefer.join(' · '))}</div>` : ''}</div>`).join('')}
      <h3>Company documents</h3>${(S.library?.company || []).map(p => `<div class="card click" data-doc="${esc(p)}"><div class="t">${esc(p)}</div></div>`).join('')}`;
    case 'bank': {
      const max = Math.max(...S.employees.map(e => e.coins), 1), total = S.employees.reduce((a, e) => a + e.coins, 0);
      return head('Bank', 'Balances', 'Fictional coins from the append-only ledger. They can never trigger real spend, publishing or permissions.') +
        `<div class="grid3"><div class="tile"><span>In circulation</span><strong>${total}</strong></div><div class="tile"><span>Transactions</span><strong>${S.system?.tx || 0}</strong></div><div class="tile"><span>On probation</span><strong>${S.employees.filter(e => e.status === 'probation').length}</strong></div></div>
        <h3>Who holds what</h3>${empBy((a, b) => b.coins - a.coins).map(e => `<div class="tx" data-open="person:${e.id}" style="cursor:pointer">${ava(e.id)}<div>${esc(e.name)}<div class="bar" style="height:6px;background:var(--paper-3);margin-top:4px"><i style="display:block;height:100%;width:${Math.round(e.coins / max * 100)}%;background:var(--gold)"></i></div></div><b>${e.coins}</b></div>`).join('')}
        <h3>Latest transactions</h3>${(S.tx || []).slice(0, 25).map(t => `<div class="tx">${ava(t.employee)}<div>${esc(NAME(t.employee))} · ${esc(t.kind)}<div class="muted" style="font-size:12px">${esc(t.note)} · ${day(t.at)}</div></div><b class="${t.amount >= 0 ? 'pos' : 'neg'}">${t.amount >= 0 ? '+' : ''}${t.amount}</b></div>`).join('')}`;
    }
    case 'hall': return head('Hall of Fame', 'Hall of Fame', 'Earned only through accepted work. Signing coins do not count.') +
      `<h3>Top earners</h3>${(S.hall.top_earners || []).map((t, i) => `<div class="tx" data-open="person:${t.employee}" style="cursor:pointer">${ava(t.employee)}<div><b>#${i + 1}</b> ${esc(NAME(t.employee))}</div><b class="pos">${t.earned} CR</b></div>`).join('') || '<div class="empty">Empty until the first accepted order.</div>'}
      <h3>Work you accepted</h3>${(S.hall.best_work || []).map(h => `<div class="card win"><div class="who">${ava(h.maker)}<div><div class="t">#${h.id} ${esc(h.title)}</div><div class="m">${esc(NAME(h.maker))} · ${day(h.closed_at)}</div></div></div>${quote(h.said)}</div>`).join('') || '<div class="empty">None yet.</div>'}
      <h3>First-pass wins</h3>${(S.hall.first_pass_wins || []).map(t => `<div class="tx">${ava(t.employee)}<div>${esc(NAME(t.employee))}</div><b>${t.n}</b></div>`).join('') || '<div class="empty">None yet.</div>'}`;
    case 'front': return head('Front office · Atlas', 'Routing board', 'Every open order and who holds it. Atlas routes by trust per task type, then by workload.') +
      (orders.map(o => orderCard(o)).join('') || '<div class="empty">No open orders. Use Assign work.</div>') + `<button class="send" data-open="founder:assign">Assign work</button>`;
    case 'counters': return head('Corridor', 'Lobby counters', '') + `<div class="grid3"><div class="tile"><span>Repeats this week</span><strong>${S.repeats_this_week}</strong></div><div class="tile"><span>Vex prediction accuracy</span><strong>${esc(S.taste_accuracy)}</strong></div><div class="tile"><span>Wall entries</span><strong>${(S.wall || []).length}</strong></div></div><p class="lede" style="margin-top:14px">A repeat means you had to say something the company already knew. Each one costs the responsible employee 25 CR.</p>`;
    case 'servers': {
      const sv = S.system || {}, maxT = Math.max(...(sv.agents || []).map(a => a.tokens), 1);
      return head('Servers', 'Machine room', 'Local only. One SQLite ledger, one server, one stream. Nothing here calls a model.') +
        `<div class="grid3"><div class="tile"><span>Ledger events</span><strong>${sv.events}</strong></div><div class="tile"><span>Transactions</span><strong>${sv.tx}</strong></div><div class="tile"><span>DB size</span><strong>${Math.round((sv.db_bytes || 0) / 1024)} KB</strong></div>
        <div class="tile"><span>Uptime</span><strong>${Math.floor((sv.uptime_s || 0) / 60)}m</strong></div><div class="tile"><span>Live viewers</span><strong>${sv.clients}</strong></div><div class="tile"><span>Node</span><strong style="font-size:15px">${esc(sv.node)}</strong></div></div>
        <h3>Agent files · tokens each employee loads</h3>${(sv.agents || []).map(a => `<div class="meter"><span>${esc(NAME(a.id))}</span><div class="bar"><i style="width:${Math.round(a.tokens / maxT * 100)}%"></i></div><small>~${a.tokens}</small></div>`).join('')}
        <div class="kv" style="margin-top:16px"><span>Database</span><b>${esc(sv.db)}</b><span>Stream</span><b>Server-sent events, polled every second</b></div>`;
    }
    case 'library': return head('Library', 'Knowledge shelves', 'Each employee loads only the shelves their order needs. Click a shelf to read it.') +
      `<h3>Shelves</h3>${(S.library?.shelves || []).map(s => `<div class="card click" data-doc="${esc(s.path)}"><div class="t">${esc(s.title)}</div><div class="m">${esc(s.id)} · used by ${esc(S.employees.filter(e => (e.charter?.shelves || []).includes(s.id)).map(e => e.name).join(', ') || 'nobody yet')}</div></div>${(s.docs || []).map(d => `<div class="card click sub" data-doc="${esc(d.path)}" style="margin-left:18px"><div class="t">${esc(d.title)}</div><div class="m">${esc(d.path)}</div></div>`).join('')}`).join('')}
      <h3>Project passports</h3>${(S.library?.projects || []).map(p => `<div class="card click" data-doc="${esc(p.path)}"><div class="t">${esc(p.title)}</div><div class="m">${esc(p.path)}</div></div>`).join('')}
      <h3>Company</h3>${(S.library?.company || []).map(p => `<div class="card click" data-doc="${esc(p)}"><div class="t">${esc(p)}</div></div>`).join('')}`;
    case 'back': return head('Back room · Hex', 'Case files', 'Research and security work. Hex verifies before believing and never runs untrusted code.') +
      `<div class="card click" data-doc="RESEARCH.md"><div class="t">Research dossier: papers behind this company</div><div class="m">RESEARCH.md</div></div>
      ${['osint-method', 'github-forensics', 'security'].map(s => `<div class="card click" data-doc="shelves/${s}/README.md"><div class="t">${esc(s)}</div><div class="m">shelf</div></div>`).join('')}
      <h3>Hex's cases</h3>${(S.history || []).filter(h => h.maker === 'hex' || ['security'].includes(h.task_type)).map(h => orderCard(h)).join('') || '<div class="empty">None.</div>'}`;
    case 'court': {
      const rated = (S.history || []).filter(h => h.verdict === 'accept' || h.verdict === 'reject');
      return head('Courtroom · Vex', 'Reviews and predictions', 'Vex reviews every deliverable and seals a guess of your verdict before you see it. A wrong “accept” costs Vex 20 CR.') +
        `<div class="grid3"><div class="tile"><span>Prediction accuracy</span><strong style="font-size:15px">${esc(S.taste_accuracy)}</strong></div><div class="tile"><span>Your verdicts</span><strong>${rated.length}</strong></div><div class="tile"><span>Accepted</span><strong>${rated.filter(h => h.verdict === 'accept').length}</strong></div></div>
        <h3>Sealed now</h3>${orders.filter(o => o.prediction).map(o => orderCard(o, { extra: `<div class="m" style="margin-top:6px">Vex predicts: <b>${esc(o.prediction)}</b></div>` })).join('') || '<div class="empty">No sealed predictions.</div>'}
        <h3>Verdict record</h3>${rated.map(h => orderCard(h, { cls: h.verdict === 'reject' ? 'wall' : 'win' })).join('')}`;
    }
    case 'shop': case 'vending': {
      const place = key === 'vending' ? ['vending'] : ['shop', 'desk'];
      const items = Object.entries(S.items || {}).filter(([, v]) => place.includes(v.place));
      const log = (S.purchases || []).filter(p => place.includes(p.place));
      return head(key === 'vending' ? 'Corridor' : 'Shop', key === 'vending' ? 'Vending machine' : 'Shop', key === 'vending' ? 'Morale only. Employees buy these after verdicts.' : 'Coins buy capability for a work order. Rules, not whims: an unproven employee buys a knowledge pack for a new order if they can afford it.') +
        `<h3>On sale</h3>${items.map(([k, v]) => `<div class="card"><div class="item"><div class="who">${itemGlyph(k)}<div><div class="t">${esc(v.name)}</div><div class="m">${esc(v.does)}</div></div></div><div class="price">${v.cost} CR</div></div></div>`).join('')}
        <h3>Who bought what</h3>${log.map(b => `<div class="tx">${ava(b.employee)}<div>${esc(NAME(b.employee))} · ${esc(b.name)}<div class="muted" style="font-size:12px">${esc(b.rule)}${b.order_id ? ` · order #${b.order_id}` : ''} · ${day(b.at)}</div></div><b class="neg">−${b.cost}</b></div>`).join('') || '<div class="empty">Nothing bought yet.</div>'}`;
    }
    case 'break': {
      const drinks = (S.purchases || []).filter(p => p.place === 'vending').slice(0, 8);
      return head('Corridor', 'Break area', 'When two idle employees meet they talk. Every line comes from a real memory lesson, order or purchase, never invented.') +
        `<h3>Overheard this session</h3>${chatLog.map(c => `<div class="card"><div class="who">${ava(c.from)}<div class="m">${esc(NAME(c.from))} to ${esc(NAME(c.to))} · ${c.at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · from ${esc(c.source)}</div></div>${quote(c.a)}<div class="muted" style="margin-top:4px">${esc(NAME(c.to))}: ${esc(c.b)}</div></div>`).join('') || '<div class="empty">Quiet so far. Give it a minute.</div>'}
        <h3>Drinks</h3>${drinks.map(b => `<div class="tx">${ava(b.employee)}<div>${esc(NAME(b.employee))} · ${esc(b.name)}<div class="muted" style="font-size:12px">${esc(b.rule)}</div></div><b class="neg">−${b.cost}</b></div>`).join('') || '<div class="empty">None.</div>'}`;
    }
    case 'standup': {
      const today = new Date().toISOString().slice(0, 10);
      const h = (S.history || []).filter(x => day(x.closed_at || x.created_at) === today);
      return head('Front office', 'Standup', 'What moved today, from the ledger.') +
        `<div class="grid3"><div class="tile"><span>Open</span><strong>${orders.length}</strong></div><div class="tile"><span>Queued</span><strong>${orders.filter(o => o.status === 'queued').length}</strong></div><div class="tile"><span>Awaiting you</span><strong>${orders.filter(o => o.status === 'founder').length}</strong></div></div>
        <h3>Today</h3>${h.map(o => orderCard(o)).join('') || '<div class="empty">No verdicts today.</div>'}
        <h3>Who is on what</h3>${S.employees.map(e => `<div class="tx" data-open="screen:${e.id}" style="cursor:pointer">${ava(e.id)}<div>${esc(e.name)}<div class="muted" style="font-size:12px">${(e.current || []).map(o => '#' + o.id + ' ' + esc(o.title)).join(' · ') || 'idle'}</div></div><b>${(e.current || []).length}</b></div>`).join('')}`;
    }
  }
  const r = ROOM[key];
  if (!r) return head('Office', 'Corridor', '');
  const here = [...people.values()].filter(p => roomOf[p.ty]?.[p.tx] === key);
  const staff = Object.entries(DESKS).filter(([, d]) => roomOf[d.seat[1]]?.[d.seat[0]] === key).map(([id]) => id);
  return head('Room', r.name.charAt(0) + r.name.slice(1).toLowerCase(), r.about) +
    `<h3>Works here</h3>${staff.map(id => `<div class="tx" data-open="person:${id}" style="cursor:pointer">${ava(id)}<div>${esc(NAME(id))}<div class="muted" style="font-size:12px">${(currentOrder(id) ? '#' + currentOrder(id).id + ' ' + esc(currentOrder(id).title) : 'idle')}</div></div><b></b></div>`).join('') || '<div class="empty">Nobody has a desk here.</div>'}
    <h3>Here right now</h3><div>${here.map(p => esc(p.data.name)).join(', ') || '<span class="empty">Empty.</span>'}</div>`;
}

// ---------- HUD + ticker ----------
// ---------- Usage limits (5-hour and weekly), from Claude Code's status line. Reading them costs no tokens. ----------
// within a day: just the time ("02:47"); later this week: day and time ("Sat 00:47")
const whenLocal = s => { if (!s) return ''; const d = new Date(String(s).replace(' ', 'T') + 'Z'); const t = localTime(s);
  return d - Date.now() < 864e5 ? t : d.toLocaleDateString([], { weekday: 'short' }) + ' ' + t; };
const limCls = p => p >= 95 ? 'crit' : p >= 80 ? 'warn' : '';
function renderLimits() {
  const u = LIVE.usage, stale = u?.at && srvNow() - ts(u.at) > 30 * 60e3;
  for (const [key, id, label] of [['five_hour', '5h', '5-hour'], ['seven_day', 'wk', 'Week']]) {
    const w = u?.[key], st = document.getElementById('st-' + id); if (!st) continue;
    st.className = 'meter ' + (w ? limCls(w.pct) : '') + (stale ? ' stale' : '');
    document.getElementById('s-' + id).textContent = w ? Math.round(w.pct) + '%' : u?.[key + '_reset'] ? 'new' : '—';
    document.getElementById('b-' + id).style.width = w ? Math.min(100, w.pct) + '%' : '0';
    document.getElementById('l-' + id).textContent = w?.resets_at ? `${label} · ${whenLocal(w.resets_at)}` : u?.[key + '_reset'] ? `${label} · reset` : label;
  }
  document.getElementById('g-lim').title = u ? `Claude usage as of ${localTime(u.at)}. Click for details.` : 'From the Claude app\'s usage card, recorded when work starts and ends. Click for details.';
  if (panelState?.key === 'limits' && !typing()) refreshPanel();
}
// The Limits panel: two gauges, a burn chart with the projection, and who spent the window.
const EMP_COL = { atlas: '#7fbaff', hex: '#3fd08a', juno: '#a48bff', kai: '#ff9a4a', mira: '#ff7eb6', noor: '#5fd4e0', sol: '#7fe0c8', vex: '#ff5f57', zoya: '#f5c542' };
let limView = 'five_hour';
const left = s => { const ms = Math.max(0, ts(s) - srvNow()), h = Math.floor(ms / 3600e3), m = Math.floor(ms / 60e3) % 60;
  return h >= 24 ? `${Math.floor(h / 24)}d ${h % 24}h` : h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`; };
function limState(w) {
  if (!w) return { cls: 'idle', pill: 'No reading yet' };
  if (w.pct >= 100) return { cls: 'crit', pill: 'Limit reached' };
  if (w.full_at) return { cls: w.pct >= 80 ? 'crit' : 'warn', pill: `Runs out ~${localTime(w.full_at)}` };
  if (w.pct >= 80) return { cls: 'warn', pill: 'Close to the limit' };
  return { cls: 'ok', pill: (w.series || []).length > 1 ? 'On pace' : 'Plenty left' };
}
function ring(w, id) {
  const r = 52, c = 2 * Math.PI * r, p = w ? Math.min(100, w.pct) : 0, st = limState(w).cls;
  const g = { ok: ['#3fd08a', '#7fe0c8'], warn: ['#f5c542', '#ff9a4a'], crit: ['#ff5f57', '#ff2d78'], idle: ['#3a3546', '#3a3546'] }[st];
  return `<svg class="lring ${st}" viewBox="0 0 128 128" aria-hidden="true"><defs><linearGradient id="lg-${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${g[0]}"/><stop offset="1" stop-color="${g[1]}"/></linearGradient></defs>
    <circle cx="64" cy="64" r="${r}" class="trk"/><circle cx="64" cy="64" r="${r}" class="val" stroke="url(#lg-${id})" stroke-dasharray="${(c * p / 100).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 64 64)"/></svg>`;
}
function gauge(w, id, label, sub, reset) {
  const st = !w && reset ? { cls: 'idle', pill: 'New window' } : limState(w);
  return `<div class="lgauge ${st.cls}"><div class="lring-wrap">${ring(w, id)}<div class="lring-num"><strong>${w ? Math.round(w.pct) : '—'}<small>${w ? '%' : ''}</small></strong><span>used</span></div></div>
    <div class="lg-meta"><div class="lg-label">${label}</div>
      <div class="lg-left">${w?.resets_at ? `<b data-left="${esc(w.resets_at)}">${left(w.resets_at)}</b> until it resets` : reset ? `<b>Reset ${whenLocal(reset)}</b> a fresh window started` : w ? '<b>Not started</b> the window opens with your next message' : 'Waiting for a reading'}</div>
      <div class="lg-reset">${w?.resets_at ? `Resets ${whenLocal(w.resets_at)} · ${sub}` : sub}</div>
      <span class="lpill ${st.cls}"><i></i>${esc(st.pill)}</span></div></div>`;
}
function burnChart(w, key) {
  if (!w?.resets_at || !w.start) return '<div class="lchart-empty">The chart fills in as Claude Code reports usage during the window.</div>';
  const W = 640, H = 190, L = 34, R = 14, T = 16, B = 28, t0 = ts(w.start), t1 = ts(w.resets_at), nowT = srvNow();
  const X = t => L + (Math.min(Math.max(t, t0), t1) - t0) / (t1 - t0) * (W - L - R), Y = v => T + (1 - Math.min(100, v) / 100) * (H - T - B);
  const pts = (w.series || []).slice(); if (!pts.length) pts.push([nowT, w.pct]);
  if (pts[pts.length - 1][0] < nowT - 60e3) pts.push([nowT, w.pct]);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(' ');
  const area = `${line} L${X(pts[pts.length - 1][0]).toFixed(1)},${Y(0)} L${X(pts[0][0]).toFixed(1)},${Y(0)} Z`;
  const last = pts[pts.length - 1]; let proj = '', projDot = '';
  if (w.full_at) { const fx = X(ts(w.full_at)); proj = `M${X(last[0]).toFixed(1)},${Y(last[1]).toFixed(1)} L${fx.toFixed(1)},${Y(100)}`;
    projDot = `<circle cx="${fx.toFixed(1)}" cy="${Y(100)}" r="4" class="pdot"/><text x="${Math.min(fx, W - R - 4).toFixed(1)}" y="${Y(100) - 8}" text-anchor="end" class="plab">runs out ${localTime(w.full_at)}</text>`; }
  else if (pts.length > 1) { const a = pts[0], rate = (last[1] - a[1]) / Math.max(1, last[0] - a[0]); if (rate > 0) { const end = Math.min(100, last[1] + rate * (t1 - last[0])); proj = `M${X(last[0]).toFixed(1)},${Y(last[1]).toFixed(1)} L${X(t1).toFixed(1)},${Y(end).toFixed(1)}`; } }
  const st = limState(w).cls, col = { ok: '#3fd08a', warn: '#f5c542', crit: '#ff5f57', idle: '#8c859c' }[st];
  const tick = t => key === 'five_hour' ? localTime(new Date(t).toISOString().replace('T', ' ')) : new Date(t).toLocaleDateString([], { weekday: 'short' });
  const ticks = [0, .25, .5, .75, 1].map(f => t0 + f * (t1 - t0));
  return `<svg class="lchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Usage over the window: ${Math.round(w.pct)}% used">
    <defs><linearGradient id="la-${key}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity=".35"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></linearGradient></defs>
    ${[25, 50, 75].map(v => `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end" class="ax">${v}</text>`).join('')}
    <line x1="${L}" x2="${W - R}" y1="${Y(100)}" y2="${Y(100)}" class="cap"/><text x="${L - 8}" y="${Y(100) + 4}" text-anchor="end" class="ax capl">100</text>
    <line x1="${L}" x2="${W - R}" y1="${Y(0)}" y2="${Y(0)}" class="base"/>
    ${ticks.map((t, i) => `<text x="${X(t)}" y="${H - 8}" text-anchor="${i === 0 ? 'start' : i === 4 ? 'end' : 'middle'}" class="ax">${i === 4 ? 'reset ' : ''}${tick(t)}</text>`).join('')}
    <line x1="${X(nowT)}" x2="${X(nowT)}" y1="${T - 4}" y2="${Y(0)}" class="now"/><text x="${X(nowT) + 5}" y="${T + 6}" class="nowl">now</text>
    <path d="${area}" fill="url(#la-${key})"/>${proj ? `<path d="${proj}" class="proj" stroke="${col}"/>` : ''}
    <path d="${line}" class="ln" stroke="${col}"/><circle cx="${X(last[0]).toFixed(1)}" cy="${Y(last[1]).toFixed(1)}" r="4.5" fill="${col}" class="ldot"/>${projDot}</svg>`;
}
function limitsPanel() {
  const u = LIVE.usage, fresh = u?.at && srvNow() - ts(u.at) < 10 * 60e3;
  const spent = (LIVE.spent || []).filter(x => x.t > 0), total = spent.reduce((a, x) => a + x.t, 0);
  const w = u?.[limView];
  return `<div class="lhead"><div><div class="eyebrow">Claude usage</div><h2>Limits</h2></div>
      <span class="llive ${fresh ? 'on' : ''}"><i></i>${u?.at ? (fresh ? 'Live' : 'Last reading') + ' · ' + localTime(u.at) : 'No reading yet'}</span></div>
    <p class="lede lsub">A rolling 5-hour window and a weekly window, exactly as the Claude app's usage card shows them. Atlas records the card when work starts and ends; a terminal session here updates it on every reply. There is no daily limit.</p>
    <div class="lgauges">${gauge(u?.five_hour, 'f', '5-hour window', 'rolling', u?.five_hour_reset)}${gauge(u?.seven_day, 'w', 'Weekly window', 'all models', u?.seven_day_reset)}</div>
    <div class="lcard"><div class="lcard-h"><span>Burn</span><div class="lseg">${[['five_hour', '5 hours'], ['seven_day', 'Week']].map(([k, l]) => `<button data-limview="${k}" class="${limView === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
      ${burnChart(w, limView)}
      <div class="llegend"><span><i class="sw ln"></i>used</span><span><i class="sw pr"></i>at this pace</span><span><i class="sw cp"></i>limit</span></div></div>
    <div class="lcard"><div class="lcard-h"><span>Who spent the last 5 hours</span><b>${total ? ktok(total) + ' tokens' : ''}</b></div>
      ${total ? `<div class="lstack">${spent.map(x => `<i style="flex:${x.t};background:${EMP_COL[x.employee] || '#8c859c'}" title="${esc(NAME(x.employee))} · ${ktok(x.t)}"></i>`).join('')}</div>
        <div class="lwho">${spent.map(x => `<div>${ava(x.employee)}<span class="dot" style="background:${EMP_COL[x.employee] || '#8c859c'}"></span><b>${esc(NAME(x.employee))}</b><em>${ktok(x.t)}</em><small>${Math.round(100 * x.t / total)}%</small></div>`).join('')}</div>`
        : '<div class="lchart-empty">No company sessions in the last 5 hours. Your own Claude use outside the company still counts against these limits.</div>'}</div>
    <p class="lfoot">Company tokens are fresh input, output and cache writes. When a window runs out, the office shows who stopped and what paused, and clears as soon as any session works again.</p>`;
}
function renderStats() {
  const o = S.orders || [];
  const set = (id, v) => { document.getElementById(id).textContent = v; };
  set('s-orders', o.length); const aw = o.filter(x => x.status === 'founder').length; set('s-await', aw); document.getElementById('st-await').classList.toggle('hot', aw > 0);
  set('s-repeat', S.repeats_this_week); document.getElementById('st-repeat').classList.toggle('bad', S.repeats_this_week > 0);
  const vn = o.filter(x => ['founder', 'review'].includes(x.status)).length; set('s-verdicts', vn); document.getElementById('s-verdicts').classList.toggle('zero', vn === 0);
  const b = S.baseline || {}, rated = (S.history || []).filter(h => h.verdict === 'accept' || h.verdict === 'reject');
  set('s-rate', rated.length ? `${Math.round(100 * rated.filter(h => h.verdict === 'accept').length / rated.length)}%` : '—');
  set('s-coins', S.employees.reduce((a, e) => a + e.coins, 0));
  const w = S.scoreboard?.week; if (w) {
    set('s-false', w.hallucinations.false_claims); document.getElementById('st-false').classList.toggle('bad', w.hallucinations.false_claims > 0);
    document.getElementById('st-false').title = `${w.hallucinations.audited_handoffs} audited handoffs, ${w.hallucinations.unsupported_claims_refused} unsupported claims refused at handoff`;
    set('s-tpa', w.tokens_per_accepted_order == null ? '—' : ktok(w.tokens_per_accepted_order));
  }
}
const tick = () => { document.querySelectorAll('[data-left]').forEach(el => { el.textContent = left(el.dataset.left); }); (document.getElementById('s-clock') || {}).textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); };
tick(); setInterval(tick, 1000);
document.getElementById('b-verdicts').onclick = () => openPanel('founder:verdicts');
document.getElementById('b-assign').onclick = () => openPanel('founder:assign');
document.getElementById('b-comms').onclick = () => openPanel('comms:floor');
{ const g = document.getElementById('g-lim'); g.onclick = () => openPanel('limits'); g.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPanel('limits'); } }; }
const needsEl = document.getElementById('needs');
function renderNeeds() {
  const a = LIVE.approvals, L = LIVE.limit;
  needsEl.hidden = !a.length && !L;
  needsEl.classList.toggle('limit', !a.length && !!L);
  if (!a.length && L) {
    const k = 'limit:' + L.at; if (needsEl.dataset.k === k) return; needsEl.dataset.k = k;
    const left = L.until ? Math.max(0, ts(L.until) - srvNow()) : null;
    const resume = L.orders.length ? L.orders.map(o => `“start #${o.id}”`).join(' or ') : 'your next message';
    needsEl.innerHTML = `<b>🔋 Out of tokens</b><span>Claude Code comes back at ${esc(limitBack())}${left != null ? ` (in ${Math.floor(left / 3600e3) ? Math.floor(left / 3600e3) + 'h ' : ''}${Math.floor(left / 60e3) % 60}m)` : ''}. ${L.orders.length ? `Paused: ${L.orders.map(o => '#' + o.id + ' ' + esc(o.title)).join(', ')}. ` : ''}Nothing is lost: after the reset, type ${esc(resume)}.</span><button class="ghost" data-a="screen">See where they stopped</button>`;
    needsEl.querySelector('button').onclick = () => openPanel('screen:' + (L.employees[0] || 'atlas'));
    return;
  }
  if (!a.length) return;
  const first = a[0];
  const k = a.map(x => x.id).join(',');
  if (needsEl.dataset.k === k) return; needsEl.dataset.k = k;
  needsEl.innerHTML = `<b>✋ ${esc(NAME(first.employee || 'atlas'))} needs you</b><span>${esc(first.tool)}${shortInput(first.input) ? ': ' + esc(shortInput(first.input)) : ''}${a.length > 1 ? ` · +${a.length - 1} more` : ''}</span>
    <button class="ok" data-a="allow">Allow once</button><button class="no" data-a="deny">Deny</button><button class="ghost" data-a="open">Details</button>`;
  needsEl.querySelectorAll('button').forEach(b => b.onclick = async () => {
    if (b.dataset.a === 'open') return openPanel('needs');
    b.disabled = true;
    try { await post('/api/approve', { id: first.id, decision: b.dataset.a }); } catch (e) { needsEl.querySelector('span').textContent = e.message; }
  });
}
// ---------- Ctrl+K: jump anywhere ----------
const pal = document.getElementById('palette'), palIn = pal.querySelector('input'), palList = pal.querySelector('ul');
let palItems = [], palSel = 0;
function palSource() {
  const rooms = { court: 'Courtroom', library: 'Library', servers: 'Servers', bank: 'Bank', hall: 'Hall of Fame', shop: 'Shop', archive: 'Archive', break: 'Break area', founder: 'Founder office' };
  return [
    ['Assign work', () => openPanel('founder:assign'), 'action'], ['Verdicts', () => openPanel('founder:verdicts'), 'action'], ['Comms · #floor', () => openPanel('comms:floor'), 'action'],
    ['Needs you · permission requests', () => openPanel('needs'), 'action'], ['My day · where the time went', () => openPanel('day:0'), 'action'], ['Replay today', () => startReplay(0), 'action'], ['Fit the whole office', () => fitAll(), 'view'],
    ...(S?.employees || []).map(e => [`${e.name} · ${e.role.split('(')[0].trim()}`, () => { const p = people.get(e.id); if (p) { cam.tx = p.x; cam.ty = p.y - 10; cam.tz = 5; } openPanel('person:' + e.id); }, 'person']),
    ...(S?.orders || []).map(o => [`#${o.id} ${o.title}`, () => openPanel('screen:' + o.maker), o.status]),
    ...Object.entries(rooms).map(([k, l]) => [`Go to ${l}`, () => { focusRoom(k); openPanel(k); }, 'room']),
    ...(S?.library?.shelves || []).flatMap(sh => [[sh.title, () => openDoc(sh.path, 'library'), 'shelf'], ...(sh.docs || []).map(d => [d.title, () => openDoc(d.path, 'library'), 'doc'])]),
  ];
}
function palRender() {
  const q = palIn.value.toLowerCase().trim();
  palItems = palSource().filter(([l]) => !q || q.split(/\s+/).every(w => l.toLowerCase().includes(w))).slice(0, 12);
  palSel = Math.min(palSel, Math.max(0, palItems.length - 1));
  palList.innerHTML = palItems.map(([l, , k], i) => `<li class="${i === palSel ? 'on' : ''}" data-i="${i}"><span>${esc(l)}</span><small>${esc(k)}</small></li>`).join('') || '<li class="muted">Nothing matches.</li>';
  palList.querySelectorAll('li[data-i]').forEach(li => li.onclick = () => palRun(Number(li.dataset.i)));
}
function palRun(i) { const it = palItems[i]; palClose(); if (it) it[1](); }
function palOpen() { pal.hidden = false; palIn.value = ''; palSel = 0; palRender(); palIn.focus(); }
function palClose() { pal.hidden = true; }
palIn.oninput = () => { palSel = 0; palRender(); };
palIn.onkeydown = e => {
  if (e.key === 'ArrowDown') { palSel = Math.min(palItems.length - 1, palSel + 1); palRender(); e.preventDefault(); }
  else if (e.key === 'ArrowUp') { palSel = Math.max(0, palSel - 1); palRender(); e.preventDefault(); }
  else if (e.key === 'Enter') palRun(palSel);
  else if (e.key === 'Escape') palClose();
};
pal.onclick = e => { if (e.target === pal) palClose(); };
addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); pal.hidden ? palOpen() : palClose(); } });
document.getElementById('b-k').onclick = palOpen;
const ticker = document.getElementById('ticker');
const feedEl = document.getElementById('feed'), fcount = document.getElementById('fcount');
let unseen = 0, feedQuiet = null;
function flashFeed(n = 0) {
  unseen += n; fcount.hidden = !unseen; fcount.textContent = unseen > 99 ? '99+' : unseen;
  feedEl.setAttribute('aria-label', `Open the floor${unseen ? `, ${unseen} new` : ''}`);
  feedEl.classList.remove('quiet'); clearTimeout(feedQuiet); feedQuiet = setTimeout(() => feedEl.classList.add('quiet'), 6000);
}
feedEl.onclick = () => { unseen = 0; fcount.hidden = true; openPanel('comms:floor'); };
function pushTicker(ev, into = null) {
  const d = ev.data || {}, who = people.get(ev.employee)?.data.name || ev.employee || '';
  const line = {
    coins_in: [`${who} +${d.amount} CR · ${d.kind}${d.note ? ': ' + d.note : ''}`, 'in'], coins_out: [`${who} ${d.amount} CR · ${d.kind}${d.note ? ': ' + d.note : ''}`, 'out'],
    accepted: [`#${ev.order_id} accepted · ${who}${d.said ? ` · “${d.said}”` : ''}`, 'ok'], rejected: [`#${ev.order_id} rejected · ${who}${d.said ? ` · “${d.said}”` : ''}`, 'out'],
    order_opened: [`#${ev.order_id} ${d.status === 'queued' ? 'queued' : 'opened'}: ${d.title} → ${(d.staff || []).map(s => people.get(s)?.data.name || s).join(', ')}`, ''],
    order_started: [`#${ev.order_id} started`, 'ok'], prediction: [`Vex sealed a prediction on #${ev.order_id}`, ''],
    prediction_scored: [`Vex was ${d.correct ? 'right' : 'wrong'} on #${ev.order_id}`, d.correct ? 'ok' : 'out'], probation: [`${who} on probation (${d.reason})`, 'out'],
    founder_repeat: [`You had to repeat yourself: “${d.what}” (${who})`, 'out'], hired: [`${who} hired`, 'ok'], transferred: [`#${ev.order_id} transferred to ${who}`, ''],
    sess_say: [`${who}: ${String(d.text).replace(/\s+/g, ' ')}`, ''], dm_sent: [`You → ${who}: “${d.text}”${d.live ? '' : ' (waits for their next session)'}`, ''], dm_delivered: [`${who} received your message`, 'ok'],
    sess_started: [`${who} opened a session${d.agent_type ? ' (' + d.agent_type + ')' : ''}`, ''], sess_ended: [d.reason === 'lost' ? `${who}: session lost (silent too long) · closed · ${ktok(d.tokens)} tok` : `${who}: session ended · ${ktok(d.tokens)} tok`, d.reason === 'lost' ? 'out' : ''], sess_foreign: [`${who}: session on a different Claude account · prompts blocked`, 'out'], usage_warn: [`Claude usage: ${d.window} window at ${Math.round(d.pct)}% · resets ${whenLocal(d.resets_at)}`, d.threshold >= 95 ? 'out' : ''], usage_limit: [`${who} ran out of tokens · back ${d.until ? localTime(d.until) : 'after the reset'}`, 'out'], sess_notice: [`${who}'s session: ${String(d.text || '').split('\n')[0].slice(0, 120)}`, 'out'], sess_needs_you: [`${who} needs you: ${d.tool || d.message || 'permission'}`, 'out'],
    sess_disconnected: [`${who} went silent (${dur(d.silent_min * 60e3)})`, 'out'], shell_started: [`${who} waiting on shell: ${d.command}`, ''], shell_completed: [`${who}: shell done · ${d.command}`, 'ok'], shell_failed: [`${who}: shell failed · ${d.command}`, 'out'], shell_ended: [`${who}: shell finished · ${d.command}`, ''],
    handoff: [`#${ev.order_id} handed off · ${d.claims} claims, all with evidence`, 'ok'], handoff_refused: [`#${ev.order_id} handoff refused · ${d.unsupported}/${d.of} claims had no evidence`, 'out'], review_ready: [`#${ev.order_id} ready for ${d.status === 'founder' ? 'your verdict' : 'review'}`, 'ok'],
    claims_audited: [`#${ev.order_id} audited · ${d.false} false of ${d.of}`, d.false ? 'out' : 'ok'], approval_allow: [`You allowed one ${d.tool} call`, 'ok'], approval_deny: [`You denied one ${d.tool} call`, 'out'], reaction: [`You reacted ${d.kind === 'avoid' ? '🗑' : '👍'}${d.said ? ': “' + d.said + '”' : ''} (proposed, not a rule yet)`, ''],
    purchase: [`${who} bought ${d.name} · −${d.cost} CR (${d.rule})`, 'in'], memory_updated: [`Noor filed a lesson for ${who}: “${d.lesson}”`, 'ok'],
  }[ev.type] || [ev.type, ''];
  if (into) { into.textContent = line[0]; return; }
  const div = document.createElement('div');
  if (ev.employee) div.dataset.emp = ev.employee;
  div.innerHTML = `<span class="t">${esc(localTime(ev.at, true))}</span><span class="${line[1]}">${esc(line[0])}</span>`;
  ticker.prepend(div);
  while (ticker.children.length > 4) ticker.lastChild.remove();
}

// ---------- boot ----------
async function boot() {
  buildBackground();
  resize();
  await loadState(true);
  // one bad row must never blank the rest of the feed
  try { for (const ev of await (await fetch('/api/recent')).json()) try { pushTicker(ev); } catch (err) { console.warn('feed line skipped', ev.type, err); } } catch { /* feed stays empty */ }
  const live = document.getElementById('live');
  const es = new EventSource('/api/stream');
  es.addEventListener('hello', () => { live.classList.add('on'); live.querySelector('span').textContent = 'live · ledger connected'; });
  es.addEventListener('events', async m => {
    const evs = JSON.parse(m.data).filter(e => e.id > lastEvent);
    if (!evs.length) return;
    lastEvent = evs[evs.length - 1].id;
    await loadState();
    if (!REPLAY) evs.forEach(onEvent);
    floor.push(...evs); if (floor.length > 200) floor = floor.slice(-200);
    flashFeed(panelState?.key === 'comms:floor' ? 0 : evs.length);
    if (panelState?.key?.startsWith('comms') && !panelState.sticky) autoRefresh();
  });
  es.addEventListener('live', m => { const l = JSON.parse(m.data); if (REPLAY) REPLAY.real = l; else setLive(l); });
  es.onerror = () => { live.classList.remove('on'); live.querySelector('span').textContent = 'reconnecting'; };
  setInterval(() => loadState().catch(() => { /* server restarting: next poll retries */ }), 15000);
  requestAnimationFrame(frame);
  // Deep links: /#limits, /#person:kai, /#founder:pipeline open that panel; the hash follows what is open.
  const fromHash = () => { const h = decodeURIComponent(location.hash.slice(1)); if (/^[a-z]+(:[a-z0-9-]+)?$/.test(h) && panelState?.key !== h) openPanel(h); };
  window.addEventListener('hashchange', fromHash); fromHash();
}
// ---------- My day and the day replay: both read what the ledger already recorded, no tokens ----------
const WORK_COL = '#4f8fe8', WAIT_COL = '#e06a2c'; // validated pair (dataviz validator, dark surface)
const isoUTC = ms => new Date(ms).toISOString().replace('T', ' ').slice(0, 19);
const dayCache = {};
function dayRange(off) { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - off); const from = d.getTime(); return [from, Math.min(from + 864e5, Date.now())]; }
const dayName = off => off === 0 ? 'Today' : off === 1 ? 'Yesterday' : new Date(dayRange(off)[0]).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' });
async function loadDay(off, force = false) {
  if (dayCache[off] && !force && (off > 0 || Date.now() - dayCache[off].fetched < 30000)) return dayCache[off];
  const [from, to] = dayRange(off);
  const d = await (await fetch(`/api/day?from=${encodeURIComponent(new Date(from).toISOString())}&to=${encodeURIComponent(new Date(to).toISOString())}`)).json();
  if (d.error) throw new Error(d.error);
  const T = x => x ? ts(x) : null;
  for (const s of d.sessions) { s.a = T(s.started_at); s.b = T(s.ended_at) ?? (s.status === 'ended' ? T(s.last_at) : Date.now()); }
  for (const w of d.waits) { w.a = T(w.started_at); w.b = T(w.ended_at) ?? Date.now(); }
  // background shells from the shells table, long foreground commands from their finishing event
  d.sh = d.shells.map(x => ({ session_id: x.session_id, employee: x.employee, command: x.command, a: T(x.started_at), b: T(x.ended_at) ?? Date.now(), status: x.status }))
    .concat(d.events.filter(e => /^shell_(completed|failed)$/.test(e.type) && e.data.foreground).map(e => ({ session_id: e.data.session, employee: e.employee, command: e.data.command, a: T(e.at) - e.data.ms, b: T(e.at), status: e.type.slice(6), fg: true })));
  for (const e of d.events) e.t = T(e.at);
  Object.assign(d, { off, from, to, fetched: Date.now() });
  return dayCache[off] = d;
}

// ----- My day -----
const clipTo = (a, b, from, to) => Math.max(0, Math.min(b, to) - Math.max(a, from));
const hm = ms => { const m = Math.round(ms / 60e3); return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`; };
const desk = s => !s.agent_type && !s.parent; // the founder's own conversation: the front desk, not an employee working
function dayStats(d) {
  const { from, to } = d, emp = {};
  const E = id => emp[id] ??= { id, work: 0, wait: 0, tokens: 0, sessions: 0, shells: 0 };
  let work = 0, deskOpen = 0;
  for (const s of d.sessions) { const t = clipTo(s.a, s.b, from, to); if (!t) continue; if (desk(s)) { deskOpen += t; continue; } work += t; const e = E(s.employee || 'atlas'); e.work += t; e.tokens += s.tokens || 0; e.sessions++; }
  const waits = d.waits.map(w => ({ ...w, ms: clipTo(w.a, w.b, from, to) })).filter(w => w.ms > 0);
  for (const w of waits) E(w.employee || 'atlas').wait += w.ms;
  const shells = d.sh.filter(x => clipTo(x.a, x.b, from, to) > 0);
  for (const x of shells) E(x.employee || 'atlas').shells++;
  const hours = Array.from({ length: 24 }, (_, h) => { const a = from + h * 3600e3, b = a + 3600e3; return {
    h, a, work: d.sessions.reduce((t, s) => t + (desk(s) ? 0 : clipTo(s.a, s.b, a, b)), 0), wait: waits.reduce((t, w) => t + clipTo(w.a, w.b, a, b), 0) }; });
  return { work, deskOpen, wait: waits.reduce((t, w) => t + w.ms, 0), waits: waits.sort((x, y) => y.ms - x.ms), shells, emp: Object.values(emp).sort((x, y) => (y.wait - x.wait) || (y.work - x.work)), hours,
    tokens: d.sessions.reduce((t, s) => t + (s.tokens || 0), 0) };
}
function hourChart(st, d) {
  const W = 640, H = 170, L = 46, B = 22, top = 10, cw = (W - L - 6) / 24, bw = Math.max(4, cw - 2);
  const max = Math.max(60e3 * 60, ...st.hours.map(h => h.work + h.wait)), y = v => (H - B) - (v / max) * (H - B - top);
  const nowH = d.off === 0 ? (Date.now() - d.from) / 3600e3 : null;
  const bars = st.hours.map(h => { const x = L + h.h * cw + (cw - bw) / 2, yw = y(h.work), yt = y(h.work + h.wait), hw = (H - B) - yw, hwt = yw - yt;
    const label = `${String(new Date(h.a).getHours()).padStart(2, '0')}:00 · ${hm(h.work)} working · ${hm(h.wait)} waiting on you`;
    const r = (x0, y0, hh, c, round) => hh <= 0 ? '' : round ? `<path d="M${x0},${y0 + hh} V${y0 + Math.min(4, hh)} q0,-${Math.min(4, hh)} ${Math.min(4, bw / 2)},-${Math.min(4, hh)} H${x0 + bw - Math.min(4, bw / 2)} q${Math.min(4, bw / 2)},0 ${Math.min(4, bw / 2)},${Math.min(4, hh)} V${y0 + hh} Z" fill="${c}"/>` : `<rect x="${x0}" y="${y0}" width="${bw}" height="${hh}" fill="${c}"/>`;
    // waiting sits on top of working with a 2px surface gap; the topmost segment gets the rounded end
    return `<g class="hb"><title>${esc(label)}</title><rect x="${L + h.h * cw}" y="${top}" width="${cw}" height="${H - B - top}" fill="transparent"/>${r(x, yw, hw, WORK_COL, !h.wait)}${r(x, yt, Math.max(0, hwt - (h.work ? 2 : 0)), WAIT_COL, true)}</g>`; }).join('');
  const ticks = [0, 3, 6, 9, 12, 15, 18, 21].map(h => `<text class="ax" x="${L + h * cw + cw / 2}" y="${H - 6}" text-anchor="middle">${String(new Date(d.from + h * 3600e3).getHours()).padStart(2, '0')}</text>`).join('');
  const ylab = `<text class="ax" x="${L - 6}" y="${y(max) + 4}" text-anchor="end">${hm(max)}</text><text class="ax" x="${L - 6}" y="${H - B + 4}" text-anchor="end">0</text>`;
  const nowLine = nowH != null && nowH < 24 ? `<line class="now" x1="${L + nowH * cw}" x2="${L + nowH * cw}" y1="${top}" y2="${H - B}"/>` : '';
  return `<svg class="lchart dchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Agent time per hour, split into working and waiting on you">
    <line class="grid" x1="${L}" x2="${W}" y1="${y(max)}" y2="${y(max)}"/><line class="base" x1="${L}" x2="${W}" y1="${H - B}" y2="${H - B}"/>${ylab}${ticks}${nowLine}${bars}</svg>`;
}
function dayPanel(arg) {
  const off = Math.max(0, Math.min(6, Number(arg) || 0)), d = dayCache[off];
  const pick = `<div class="lseg dpick">${[0, 1, 2, 3, 4, 5, 6].map(o => `<button data-day="${o}" class="${o === off ? 'on' : ''}">${esc(dayName(o))}</button>`).join('')}</div>`;
  const head = `<div class="lhead"><div><div class="eyebrow">My day</div><h2>Where the day went</h2></div><button class="btn ghost" data-replay="${off}">⟲ Replay ${esc(dayName(off).toLowerCase())}</button></div>
    <p class="lede lsub">How long the team worked, and how long they sat waiting on you: a permission, a question, a verdict. Counted from the hooks while sessions ran in this folder.</p>${pick}`;
  if (!d || d.fetched < Date.now() - (off ? 1e9 : 30000)) { loadDay(off).then(() => panelState?.key === `day:${off}` && refreshPanel()).catch(e => { dayCache[off] = { error: e.message, off, fetched: Date.now() }; refreshPanel(); }); if (!d) return head + '<div class="lchart-empty">Reading the ledger…</div>'; }
  if (d.error) return head + `<div class="empty">Could not read this day: ${esc(d.error)}</div>`;
  const st = dayStats(d), lw = st.waits[0];
  const verdicts = (d.verdicts || []).map(v => ({ ...v, ms: Date.now() - ts(v.since) }));
  if (!st.work && !st.wait && !st.deskOpen && !verdicts.length) return head + `<div class="zero"><div class="zi">☀</div><b>Nothing ran ${off ? 'that day' : 'yet today'}</b><span>No company sessions were open. Give Atlas a task in Claude Code, or assign work from the office.</span></div>`;
  const stat = (cls, k, v, sub) => `<div class="dstat ${cls}"><span>${k}</span><b>${v}</b><small>${sub}</small></div>`;
  const maxEmp = Math.max(1, ...st.emp.map(e => e.work));
  const shellLong = st.shells.slice().sort((a, b) => (b.b - b.a) - (a.b - a.a))[0];
  return head + `<div class="dstats">
      ${stat('warn', 'Waiting on you', hm(st.wait), st.waits.length ? `${st.waits.length} time${st.waits.length > 1 ? 's' : ''} · longest ${hm(lw.ms)}` : 'Nobody waited on you')}
      ${stat('', 'Agent time', hm(st.work), `${st.emp.reduce((t, e) => t + e.sessions, 0)} sessions${st.deskOpen ? ` · front desk open ${hm(st.deskOpen)}` : ''}`)}
      ${stat('', 'Shell waits', String(st.shells.length), shellLong ? `longest ${hm(shellLong.b - shellLong.a)} · ${st.shells.filter(x => x.status === 'failed').length} failed` : 'No long commands')}
      ${stat('', 'Tokens', st.tokens ? ktok(st.tokens) : '—', st.tokens ? 'fresh input, output, cache writes' : 'no transcript counts yet')}
    </div>
    ${lw ? `<div class="dlong">${ava(lw.employee)}<div><span>Longest wait</span><b>${esc(NAME(lw.employee))} waited ${hm(lw.ms)}</b><small>${esc(lw.kind === 'question' ? 'A question' : 'Permission')}: ${esc(String(lw.what || '').replace(/^AskUserQuestion:\s*/, ''))} · ${esc(localTime(lw.started_at))}${lw.order_id ? ` · #${lw.order_id}` : ''}</small></div></div>` : ''}
    <div class="lcard"><div class="lcard-h"><span>Hour by hour</span><b>agent time; two agents for an hour count as two hours</b></div>${hourChart(st, d)}
      <div class="llegend"><span><i class="dsw" style="background:${WORK_COL}"></i>working</span><span><i class="dsw" style="background:${WAIT_COL}"></i>waiting on you</span></div>
      <details class="dtable"><summary>Show as a table</summary><table><tr><th>Hour</th><th>Working</th><th>Waiting on you</th></tr>${st.hours.filter(h => h.work || h.wait).map(h => `<tr><td>${String(new Date(h.a).getHours()).padStart(2, '0')}:00</td><td>${hm(h.work)}</td><td>${hm(h.wait)}</td></tr>`).join('')}</table></details></div>
    ${st.waits.length ? `<div class="lcard"><div class="lcard-h"><span>Who waited on you</span><b>${hm(st.wait)} in all</b></div>${st.waits.slice(0, 6).map(w => `<div class="drow">${ava(w.employee)}<div><b>${esc(NAME(w.employee))}</b><small>${esc(String(w.what || '').replace(/^AskUserQuestion:\s*/, ''))} · ${esc(localTime(w.started_at))}</small></div><i class="dbar"><b style="width:${Math.max(3, 100 * w.ms / lw.ms)}%;background:${WAIT_COL}"></b></i><em>${hm(w.ms)}</em></div>`).join('')}</div>` : ''}
    ${st.emp.length ? `<div class="lcard"><div class="lcard-h"><span>By employee</span><b>working · waiting</b></div>${st.emp.map(e => `<div class="drow">${ava(e.id)}<div><b>${esc(NAME(e.id))}</b><small>${e.sessions} session${e.sessions === 1 ? '' : 's'}${e.shells ? ` · ${e.shells} shell${e.shells > 1 ? 's' : ''}` : ''}${e.tokens ? ` · ${ktok(e.tokens)} tok` : ''}</small></div><i class="dbar"><b style="width:${100 * e.work / maxEmp}%;background:${WORK_COL}"></b></i><em>${hm(e.work)}${e.wait ? ` · <span class="dw">${hm(e.wait)}</span>` : ''}</em></div>`).join('')}</div>` : ''}
    ${verdicts.length ? `<div class="lcard"><div class="lcard-h"><span>Waiting on your verdict</span><button class="btn ghost sm" data-open="founder:verdicts">Open verdicts</button></div>${verdicts.map(v => `<div class="drow">${ava(v.maker)}<div><b>#${v.id} ${esc(v.title)}</b><small>${esc(NAME(v.maker))} handed it off ${esc(localTime(v.since, true))}</small></div><em class="dw">${hm(v.ms)}</em></div>`).join('')}</div>` : ''}
    <p class="lfoot">Waits start when a session asks for a permission or a question and end when it moves again. Only what happened while hooks ran is counted. Reading this costs no tokens.</p>`;
}

// ----- Day replay -----
let rpEl = null;
function replayUI() {
  if (rpEl) return rpEl;
  rpEl = document.createElement('div'); rpEl.id = 'replay'; rpEl.className = 'hud'; rpEl.hidden = true;
  rpEl.innerHTML = `<span class="rp-badge">Replay <b id="rp-time">--:--</b></span>
    <button class="rp-play" id="rp-play" aria-label="Pause">❚❚</button>
    <div class="lseg rp-speed">${[60, 180, 600].map(v => `<button data-sp="${v}">${v}×</button>`).join('')}</div>
    <div class="rp-track" id="rp-track"><canvas id="rp-chart" height="56"></canvas><input type="range" id="rp-range" min="0" max="1000" step="1" aria-label="Time of day"><div class="rp-tip" id="rp-tip" hidden></div></div>
    <select id="rp-day" aria-label="Day"></select>
    <button class="btn primary rp-live" id="rp-live">Back to live</button>`;
  document.body.appendChild(rpEl);
  const range = rpEl.querySelector('#rp-range'), tip = rpEl.querySelector('#rp-tip'), track = rpEl.querySelector('#rp-track');
  range.oninput = () => { if (!REPLAY) return; REPLAY.t = REPLAY.from + (range.value / 1000) * (REPLAY.to - REPLAY.from); REPLAY.lastT = REPLAY.t; REPLAY.dirty = true; };
  rpEl.querySelector('#rp-play').onclick = () => { if (!REPLAY) return; if (REPLAY.t >= REPLAY.to) REPLAY.t = REPLAY.from; REPLAY.playing = !REPLAY.playing; replayControls(); };
  rpEl.querySelectorAll('[data-sp]').forEach(b => b.onclick = () => { REPLAY.speed = Number(b.dataset.sp); replayControls(); });
  rpEl.querySelector('#rp-day').onchange = e => startReplay(Number(e.target.value));
  rpEl.querySelector('#rp-live').onclick = stopReplay;
  track.onmousemove = e => { if (!REPLAY?.buckets) return; const r = track.getBoundingClientRect(), f = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    const bk = REPLAY.buckets[Math.min(REPLAY.buckets.length - 1, Math.floor(f * REPLAY.buckets.length))], t = REPLAY.from + f * (REPLAY.to - REPLAY.from);
    tip.hidden = false; tip.style.left = `${f * 100}%`; tip.textContent = `${new Date(t).toTimeString().slice(0, 5)} · ${bk.work} working${bk.wait ? ` · ${bk.wait} waiting on you` : ''}`; };
  track.onmouseleave = () => { tip.hidden = true; };
  return rpEl;
}
function replayControls() {
  if (!REPLAY) return;
  rpEl.querySelector('#rp-play').textContent = REPLAY.playing ? '❚❚' : '▶';
  rpEl.querySelector('#rp-play').setAttribute('aria-label', REPLAY.playing ? 'Pause' : 'Play');
  rpEl.querySelectorAll('[data-sp]').forEach(b => b.classList.toggle('on', Number(b.dataset.sp) === REPLAY.speed));
}
function drawReplayChart() {
  const c = rpEl.querySelector('#rp-chart'), w = c.clientWidth || 400, dprr = Math.min(2, devicePixelRatio || 1);
  c.width = w * dprr; c.height = 56 * dprr; const g = c.getContext('2d'); g.scale(dprr, dprr); g.clearRect(0, 0, w, 56);
  const n = REPLAY.buckets.length, bw = w / n, max = Math.max(1, ...REPLAY.buckets.map(b => b.work + b.wait));
  REPLAY.buckets.forEach((b, i) => { const hw = (b.work / max) * 44, ht = (b.wait / max) * 44;
    g.fillStyle = WORK_COL; g.globalAlpha = .75; g.fillRect(i * bw, 52 - hw, Math.max(1, bw - 1), hw);
    g.fillStyle = WAIT_COL; g.globalAlpha = 1; if (ht) g.fillRect(i * bw, 52 - hw - ht - (hw ? 1 : 0), Math.max(1, bw - 1), ht); });
  g.globalAlpha = 1; g.fillStyle = '#2a2636'; g.fillRect(0, 52, w, 1);
}
async function startReplay(off = 0) {
  const d = await loadDay(off, true);
  replayUI();
  const sel = rpEl.querySelector('#rp-day'); sel.innerHTML = [0, 1, 2, 3, 4, 5, 6].map(o => `<option value="${o}" ${o === off ? 'selected' : ''}>${esc(dayName(o))}</option>`).join('');
  const first = Math.min(d.to, ...d.sessions.map(s => s.a).filter(a => a >= d.from), ...d.events.map(e => e.t));
  const N = 144, span = d.to - d.from;
  const buckets = Array.from({ length: N }, (_, i) => { const t = d.from + (i + 0.5) * span / N;
    return { work: new Set(d.sessions.filter(s => !desk(s) && s.a <= t && s.b > t).map(s => s.employee)).size, wait: d.waits.filter(w => w.a <= t && w.b > t).length }; });
  const real = REPLAY?.real || LIVE;
  REPLAY = { off, from: d.from, to: d.to, t: Math.max(d.from, first - 5 * 60e3), lastT: 0, playing: true, speed: REPLAY?.speed || 180, data: d, real, buckets, dirty: true, applied: 0 };
  REPLAY.lastT = REPLAY.t;
  document.body.classList.add('replaying'); rpEl.hidden = false;
  drawReplayChart(); replayControls();
  for (const p of people.values()) p.bubble = null;
}
function stopReplay() {
  if (!REPLAY) return;
  const real = REPLAY.real; REPLAY = null;
  document.body.classList.remove('replaying'); if (rpEl) rpEl.hidden = true;
  for (const p of people.values()) { p.bubble = null; p.mood = null; }
  bursts.length = 0;
  if (real) setLive(real);
  fetch('/api/live', { cache: 'no-store' }).then(r => r.json()).then(l => { if (!REPLAY) setLive(l); }).catch(() => {});
}
// The office as it was at time t, built from the day's sessions, waits and shells, in the same shape as the live stream.
function replayLive(d, t) {
  const on = x => x.a <= t && x.b > t;
  const waits = d.waits.filter(on), shells = d.sh.filter(on);
  const sessions = d.sessions.filter(on).map(s => {
    const w = waits.find(x => x.session_id === s.id), sh = shells.find(x => x.session_id === s.id);
    const kids = d.sessions.some(k => k.parent === s.id && on(k));
    const status = w ? 'needs_you' : sh ? (sh.fg ? 'running' : 'shell') : desk(s) && !kids ? 'idle' : 'running';
    return { ...s, status, wait: w?.what, tool: sh?.fg ? `Bash: ${sh.command}` : null, tool_at: sh?.fg ? isoUTC(sh.a) : null, last_tool: null, last_at: isoUTC(t), open: null };
  });
  const shellRows = d.sh.filter(x => !x.fg && x.a <= t && x.b > t - 120e3).map(x => ({ session_id: x.session_id, employee: x.employee, command: x.command, started_at: isoUTC(x.a), status: x.b > t ? 'running' : x.status }));
  return { sessions, shells: shellRows, approvals: [], limit: null, usage: REPLAY.real?.usage ?? LIVE.usage, spent: [], now: isoUTC(t) };
}
const REPLAY_EVENTS = new Set(['sess_say', 'shell_completed', 'shell_failed', 'sess_ended', 'sess_needs_you', 'handoff', 'handoff_refused', 'order_opened', 'order_started', 'accepted', 'rejected', 'prediction', 'purchase', 'memory_updated', 'founder_repeat', 'transferred']);
function stepReplay(dt) {
  const R0 = REPLAY;
  if (R0.playing) { R0.t = Math.min(R0.to, R0.t + dt * 1000 * R0.speed); if (R0.t >= R0.to) { R0.playing = false; replayControls(); } }
  // events that the playhead just crossed animate as they did live; a jump (scrubbing) skips them
  if (R0.t > R0.lastT && R0.t - R0.lastT < 20 * 60e3) for (const e of R0.data.events) if (e.t > R0.lastT && e.t <= R0.t && REPLAY_EVENTS.has(e.type)) try { onEvent(e); } catch { /* a replayed animation must not stop the replay */ }
  R0.lastT = R0.t;
  if (R0.dirty || now - R0.applied > 200) {
    R0.dirty = false; R0.applied = now;
    setLive(replayLive(R0.data, R0.t));
    rpEl.querySelector('#rp-time').textContent = new Date(R0.t).toTimeString().slice(0, 5);
    const range = rpEl.querySelector('#rp-range'); if (document.activeElement !== range) range.value = Math.round(1000 * (R0.t - R0.from) / Math.max(1, R0.to - R0.from));
  }
}
addEventListener('keydown', e => {
  if (typing() || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) return;
  if (e.key === 'l' || e.key === 'L') REPLAY ? stopReplay() : startReplay(0);
  else if (e.key === 'm' || e.key === 'M') openPanel('day:0');
  else if (e.key === ' ' && REPLAY) { e.preventDefault(); rpEl.querySelector('#rp-play').click(); }
});
pb.addEventListener('click', e => {
  const b = e.target.closest('[data-day],[data-replay]'); if (!b) return;
  if (b.dataset.day != null) openPanel('day:' + b.dataset.day);
  else { closePanel(); startReplay(Number(b.dataset.replay)); }
});
document.getElementById('b-replay').onclick = () => REPLAY ? stopReplay() : startReplay(0);
document.getElementById('b-day').onclick = () => openPanel('day:0');
boot();

// handy from the browser console: office.openPanel("person:kai"), office.focusRoom("court")
window.office = { openPanel, focusRoom, fitAll, palOpen, startReplay, stopReplay, replay: () => REPLAY, live: () => LIVE, people: () => [...people.values()].map(p => [p.id, p.tx, p.ty, p.pose, p.working, !!p.sleeping]) };
