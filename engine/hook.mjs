#!/usr/bin/env node
// Claude Code hook -> company ledger. Reads the hook JSON on stdin, records the session state.
// Never blocks or breaks a session: every failure is swallowed and the hook exits 0.
//
// PermissionRequest is the only blocking event. If the office is open (heartbeat file fresh),
// the hook waits up to COMPANY_APPROVAL_WAIT seconds (default 25) for the founder to allow or
// deny that one request in the office; otherwise it returns nothing and Claude Code's normal
// permission dialog appears. A decision covers that single request only, never future ones.
import { readFileSync, statSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ALIVE = join(HERE, '.office-alive');
const WAIT = Math.min(120, Number(process.env.COMPANY_APPROVAL_WAIT || 25));

let input = {};
try { input = JSON.parse(readFileSync(0, 'utf8') || '{}'); } catch { process.exit(0); }

try {
  const { sessionHook, approvalStatus, expireApproval } = await import('./ledger.mjs');
  const out = sessionHook(input);
  if (out.block && input.hook_event_name === 'UserPromptSubmit') { process.stdout.write(JSON.stringify({ decision: 'block', reason: out.block })); process.exit(0); }
  if (out.context && ['PostToolUse', 'PostToolUseFailure', 'UserPromptSubmit'].includes(input.hook_event_name))
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: input.hook_event_name, additionalContext: out.context } }));
  if (input.hook_event_name === 'PermissionRequest' && out.approval) {
    const officeOpen = existsSync(ALIVE) && Date.now() - statSync(ALIVE).mtimeMs < 12000;
    if (officeOpen) {
      const until = Date.now() + WAIT * 1000; let done = false;
      while (Date.now() < until && !done) {
        const a = approvalStatus(out.approval);
        if (a && a.status !== 'pending') {
          if (a.status === 'allow' || a.status === 'deny') {
            const decision = a.status === 'allow' ? { behavior: 'allow' } : { behavior: 'deny', message: a.note || 'Denied by the founder in the office.' };
            process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PermissionRequest', decision } }));
          }
          done = true; break;
        }
        await new Promise(r => setTimeout(r, 500));
      }
      if (!done) expireApproval(out.approval); // fall back to Claude Code's own dialog
    } else expireApproval(out.approval); // no office open: nobody can answer there, so no dead Allow buttons later
  }
} catch { /* the office must never break a real session */ }
process.exit(0);
