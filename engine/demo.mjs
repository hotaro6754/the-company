#!/usr/bin/env node
// Demo company: a fictional founder's week, played through the real ledger commands into .demo/company.db.
// Nothing here touches your own company: memory files are not written while COMPANY_DB is set.
//   node engine/demo.mjs            build the demo database (again)
//   npm run demo                    build it and open the office on http://localhost:4680
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(ROOT, '.demo');
rmSync(DIR, { recursive: true, force: true });
mkdirSync(DIR, { recursive: true });
process.env.COMPANY_DB = join(DIR, 'company.db');
const { commands: c, sessionHook } = await import('./ledger.mjs');

const quiet = f => { try { return f(); } catch (e) { return { error: e.message }; } };
const claimsFile = (name, claims) => { const p = join(DIR, `${name}.json`); writeFileSync(p, JSON.stringify(claims)); return p; };
const ev = [
  { claim: 'The ledger records every handoff with its evidence', evidence: 'engine/ledger.mjs:1' },
  { claim: 'The office reads the ledger over a local stream', evidence: 'world/server.mjs:1' },
];
const idOf = r => r?.id ?? r?.order ?? r?.order_id;

c.init({ pos: [], opt: {} });

// Each job: title, project, task type, staff (maker first), verdict and the founder's own words.
const jobs = [
  ['Landing page hero: one image world, no stock 3D', 'lumen-notes', 'design', ['kai', 'vex'], 'accept', 'Yes. One world, one light source. Ship it.'],
  ['Pricing page copy pass', 'lumen-notes', 'design', ['zoya'], 'reject', 'Too many exclamation marks and it still sounds like every other SaaS.'],
  ['Pricing page copy, second attempt', 'lumen-notes', 'design', ['zoya'], 'accept', 'Much better. Plain words, real numbers.'],
  ['Competitor teardown: five note apps', 'lumen-notes', 'research', ['mira', 'hex'], 'accept', 'Useful. The screenshots with sources are what I wanted.'],
  ['Fix sync conflict on offline edits', 'lumen-notes', 'engineering', ['sol'], 'accept', 'Reproduced, fixed, tested. Good.'],
  ['Launch film storyboard, 30 seconds', 'orbit-coffee', 'video', ['juno', 'kai'], 'reject', 'The camera never stops moving. Give me one still moment.'],
  ['Menu board redesign for the cafe screens', 'orbit-coffee', 'design', ['kai'], 'accept', 'Readable from across the room. Accepted.'],
];
for (const [title, project, type, staff, verdict, said] of jobs) {
  const id = idOf(c.order({ pos: [title], opt: { project, type, staff: staff.join(','), maker: staff[0] } }));
  quiet(() => c.submit({ pos: [String(id)], opt: { claims: claimsFile(`claims-${id}`, ev), root: ROOT } }));
  if (staff.length > 1) quiet(() => c.predict({ pos: [String(id), verdict] }));
  quiet(() => c.verdict({ pos: [String(id), verdict], opt: { said } }));
}
// A refused handoff: a claim with no evidence never reaches the founder.
const open = idOf(c.order({ pos: ['Onboarding checklist animation'], opt: { project: 'lumen-notes', type: 'design', staff: 'kai,vex', maker: 'kai' } }));
quiet(() => c.submit({ pos: [String(open)], opt: { claims: claimsFile('claims-bad', [{ claim: 'It feels smooth on every phone', evidence: '' }]), root: ROOT } }));
// Work waiting on the dispatch table and one in progress.
c.order({ pos: ['Weekly metrics digest for the founder'], opt: { project: 'lumen-notes', type: 'research', staff: 'noor', queued: true } });
c.order({ pos: ['App Store screenshots, six frames'], opt: { project: 'lumen-notes', type: 'design', staff: 'zoya,kai', maker: 'zoya' } });
// A finished job waiting on the founder's verdict.
const waiting = idOf(c.order({ pos: ['Empty states for the notes list'], opt: { project: 'lumen-notes', type: 'design', staff: 'zoya', maker: 'zoya' } }));
quiet(() => c.submit({ pos: [String(waiting)], opt: { claims: claimsFile('claims-wait', ev), root: ROOT } }));
// A usage reading so the Limits panel has something to draw.
c.usage({ opt: { five: 41, 'five-reset': new Date(Date.now() + 3.2 * 3600e3).toISOString(), week: 63, 'week-reset': new Date(Date.now() + 2.6 * 864e5).toISOString() } });

// A simulated working day, sent through the same hook handler real Claude Code sessions use: who worked when,
// shells, permissions and questions that waited on the founder. It feeds My day and the day replay.
const end = Date.now() - 6 * 60e3, start = end - 9 * 3600e3;
const at = min => new Date(start + min * 60e3).toISOString().replace('T', ' ').slice(0, 23);
const main = 'demo-main';
const hook = (min, h) => quiet(() => sessionHook({ session_id: main, cwd: ROOT, ...h }, at(min)));
hook(0, { hook_event_name: 'SessionStart' });
hook(1, { hook_event_name: 'UserPromptSubmit', prompt: 'start the queue' });
const FILES = ['index.html', 'styles.css', 'hero.tsx', 'pricing.md', 'sync.ts', 'notes.md', 'storyboard.md', 'claims.json'];
// [employee, from, to, extras]: extras are [minute, kind, detail, length]
const blocks = [
  ['kai', 10, 95, [[40, 'permission', 'Write hero.tsx', 7], [60, 'fg', 'npm run build', 3]]],
  ['zoya', 30, 140, [[70, 'question', 'Which headline tone: calm or bold?', 22]]],
  ['sol', 120, 300, [[150, 'bg', 'npm test -- --watch=false', 25], [200, 'permission', 'Bash: git push', 3], [240, 'fgfail', 'npm run e2e', 6]]],
  ['mira', 200, 280, []],
  ['hex', 210, 262, [[230, 'permission', 'WebFetch competitor pricing', 12]]],
  ['vex', 300, 332, []],
  ['juno', 320, 460, [[350, 'bg', 'ffmpeg -i storyboard.mp4 frames/%03d.png', 60]]],
  ['vex', 470, 505, []],
  ['noor', 480, 522, []],
];
blocks.forEach(([emp, from, to, extras], n) => {
  const agent = { agent_id: `a${n}`, agent_type: emp };
  hook(from, { hook_event_name: 'SubagentStart', ...agent });
  const busy = new Set(); for (const [m, kind, , len] of extras) if (kind !== 'bg') for (let x = m; x <= m + len; x++) busy.add(x);
  for (let m = from + 2, i = 0; m < to - 1; m += 5, i++) if (!busy.has(m) && !busy.has(m + 1)) {
    const tool = i % 3 ? ['Read', { file_path: FILES[(n + i) % FILES.length] }] : ['Edit', { file_path: FILES[(n + i) % FILES.length] }];
    hook(m, { hook_event_name: 'PreToolUse', tool_name: tool[0], tool_input: tool[1], ...agent });
    hook(m + 0.4, { hook_event_name: 'PostToolUse', tool_name: tool[0], tool_input: tool[1], ...agent });
  }
  for (const [m, kind, detail, len] of extras) {
    if (kind === 'permission' || kind === 'question') {
      const [tool, input] = kind === 'question' ? ['AskUserQuestion', { description: detail }] : detail.startsWith('Bash') ? ['Bash', { command: detail.slice(6) }] : [detail.split(' ')[0], { description: detail.split(' ').slice(1).join(' ') }];
      hook(m, { hook_event_name: 'PreToolUse', tool_name: tool, tool_input: input, ...agent });
      hook(m + 0.1, { hook_event_name: 'PermissionRequest', tool_name: tool, tool_input: input, ...agent });
      hook(m + len, { hook_event_name: 'PostToolUse', tool_name: tool, tool_input: input, ...agent });
    } else if (kind === 'fg' || kind === 'fgfail') {
      hook(m, { hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: detail }, ...agent });
      hook(m + len, { hook_event_name: kind === 'fg' ? 'PostToolUse' : 'PostToolUseFailure', tool_name: 'Bash', tool_input: { command: detail }, ...agent });
    } else if (kind === 'bg') {
      hook(m, { hook_event_name: 'Stop', background_tasks: [{ id: `sh${n}`, type: 'bash', command: detail, status: 'running' }], ...agent });
      hook(m + len, { hook_event_name: 'Stop', background_tasks: [{ id: `sh${n}`, type: 'bash', command: detail, status: 'completed' }], ...agent });
    }
  }
  hook(to, { hook_event_name: 'SubagentStop', ...agent });
});
hook(530, { hook_event_name: 'Stop' });
hook(535, { hook_event_name: 'SessionEnd', reason: 'other' });

console.log(`Demo company ready: ${process.env.COMPANY_DB}`);
console.log('Open it with: node world/server.mjs --db .demo/company.db --port 4680');
