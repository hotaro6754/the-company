#!/usr/bin/env node
// Status line for Claude Code sessions in this folder. Claude Code runs it on each update and passes session
// data on stdin, including the account's usage limits (5-hour window and 7-day window). It saves those to a
// small file the office reads, and prints one line. Runs locally: no model calls, no tokens.
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const LIMITS_FILE = process.env.COMPANY_DB ? join(dirname(process.env.COMPANY_DB), 'limits.json') : join(HERE, '.limits.json');
const utc = ms => new Date(ms).toISOString().replace('T', ' ').slice(0, 19);
const hm = ms => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const bar = p => '▓'.repeat(Math.round(p / 10)) + '░'.repeat(10 - Math.round(p / 10));

let input = {};
try { input = JSON.parse(readFileSync(0, 'utf8') || '{}'); } catch { /* print what we can */ }
const rl = input.rate_limits || {};
const win = w => (w && typeof w.used_percentage === 'number') ? { pct: Math.round(w.used_percentage * 10) / 10, resets_at: w.resets_at ? utc(w.resets_at * 1000) : null } : null;
const five = win(rl.five_hour), week = win(rl.seven_day);

if (five || week) {
  let prev = {};
  try { prev = JSON.parse(readFileSync(LIMITS_FILE, 'utf8')); } catch { /* first snapshot */ }
  // a short history of changes, so the office can tell how fast the window is filling
  const hist = (prev.history || []).filter(h => Date.now() - h.t < 8 * 864e5);
  const last = hist[hist.length - 1];
  if (!last || last.f !== five?.pct || last.w !== week?.pct) hist.push({ t: Date.now(), f: five?.pct ?? null, fr: five?.resets_at ?? null, w: week?.pct ?? null });
  const snap = { at: utc(Date.now()), session: input.session_id || null, five_hour: five, seven_day: week, history: hist.slice(-200) };
  try { const tmp = LIMITS_FILE + '.tmp'; writeFileSync(tmp, JSON.stringify(snap)); renameSync(tmp, LIMITS_FILE); } catch { /* the line still prints */ }
}

const parts = ['The Company'];
if (five) parts.push(`5h ${bar(five.pct)} ${Math.round(five.pct)}%${five.resets_at ? ' · resets ' + hm(Date.parse(five.resets_at + 'Z')) : ''}`);
if (week) parts.push(`week ${Math.round(week.pct)}%`);
const ctx = input.context_window?.used_percentage;
if (typeof ctx === 'number') parts.push(`ctx ${Math.round(ctx)}%`);
if (input.model?.display_name) parts.push(input.model.display_name);
process.stdout.write(parts.join('  ·  '));
