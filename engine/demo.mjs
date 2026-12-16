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
const { commands: c } = await import('./ledger.mjs');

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
// A usage reading so the Limits panel has something to draw.
c.usage({ opt: { five: 41, 'five-reset': new Date(Date.now() + 3.2 * 3600e3).toISOString(), week: 63, 'week-reset': new Date(Date.now() + 2.6 * 864e5).toISOString() } });

console.log(`Demo company ready: ${process.env.COMPANY_DB}`);
console.log('Open it with: node world/server.mjs --db .demo/company.db --port 4680');
