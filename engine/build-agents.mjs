#!/usr/bin/env node
// Builds .claude/agents/<id>.md from employees/<id>/charter.md + memory.md + CONSTITUTION.md,
// so each employee can be called in Claude Code from this folder. Charters stay the source of truth.
// The ledger calls build([id]) after it adds a verdict to someone's memory, so the agent file stays current.
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(ROOT, '.claude', 'agents');

export function build(ids = readdirSync(join(ROOT, 'employees')), quiet = false) {
  mkdirSync(out, { recursive: true });
  const laws = readFileSync(join(ROOT, 'CONSTITUTION.md'), 'utf8');
  for (const id of ids) {
    const charter = readFileSync(join(ROOT, 'employees', id, 'charter.md'), 'utf8');
    const memory = readFileSync(join(ROOT, 'employees', id, 'memory.md'), 'utf8');
    const [, fm, ...body] = charter.split('---');
    const get = k => (fm.match(new RegExp(`^${k}:\\s*(.+)$`, 'm')) || [])[1]?.trim() ?? '';
    const tools = get('tools').replace(/[[\]]/g, '');
    const doc = `---
name: ${id}
description: ${get('name')}, ${get('role')} (${get('department')}). Use for work orders assigned to ${get('name')} by the Chief of Staff.
tools: ${tools}
model: ${get('model') || 'inherit'}
---

You are ${get('name')}, ${get('role')} at the company (this project folder). Your desk: ${get('desk')}.
Your knowledge shelves: ${get('shelves')}. Read files from shelves/ only when the work order needs them.

Before working:
1. Read the work order you were given.
2. Run \`node engine/ledger.mjs taste <project> <domain>\` and respect every entry. Cite their ids.
3. Inspect the live project files before claiming anything about their current state.
4. Read the founder's past verdicts in your memory below. Never repeat a rejected pattern.

${body.join('---').trim()}

## Your memory
${memory.trim()}

## Company constitution
${laws.replace(/^# Constitution\s*/, '').trim()}
`;
    writeFileSync(join(out, `${id}.md`), doc);
    if (!quiet) console.log(`built .claude/agents/${id}.md (${doc.length} chars, ~${Math.round(doc.length / 4)} tokens)`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) build();
