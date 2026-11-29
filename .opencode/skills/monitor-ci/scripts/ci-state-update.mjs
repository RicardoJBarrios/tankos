#!/usr/bin/env node

/**
 * CI State Update Script
 *
 * Deterministic state management for CI monitor actions.
 * Three commands: gate, post-action, cycle-check.
 *
 * Usage:
 *   node ci-state-update.mjs gate --gate-type <local-fix|env-rerun> [counter args]
 *   node ci-state-update.mjs post-action --action <type> [--cipe-url <url>] [--commit-sha <sha>]
 *   node ci-state-update.mjs cycle-check --code <code> [--agent-triggered] [counter args]
 */

// --- Arg parsing ---

const args = process.argv.slice(2);
const command = args[0];

function getFlag(name) {
  return args.includes(name);
}

function getArg(name) {
  const idx = args.indexOf(name);
  return idx !== -1 && idx + 1 < args.length ? args[idx + 1] : null;
}

function nonNegativeInteger(name, defaultValue) {
  if (!args.includes(name)) return defaultValue;
  const value = getArg(name);
  if (value === null || !/^\d+$/.test(value)) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number < Number.MAX_SAFE_INTEGER ? number : null;
}

function output(result) {
  console.log(JSON.stringify(result));
}

function validIdentifier(value) {
  return Boolean(value?.trim()) && !value.startsWith('--');
}

// --- gate ---
// Check if an action is allowed and return incremented counter.
// Called before any local fix attempt or environment rerun.

function budgetResult(count, max, counterKey, exhaustedMessage) {
  if (count === null || max === null) return { allowed: false, error: 'Invalid numeric argument' };
  const exhausted = count >= max;
  return {
    allowed: !exhausted,
    [counterKey]: exhausted ? count : count + 1,
    message: exhausted ? exhaustedMessage : null,
  };
}

function gate() {
  const gateType = getArg('--gate-type');

  if (gateType === 'local-fix') {
    const count = nonNegativeInteger('--local-verify-count', 0);
    const max = nonNegativeInteger('--local-verify-attempts', 3);
    return output(budgetResult(count, max, 'localVerifyCount', `Local fix budget exhausted (${count}/${max} attempts)`));
  }

  if (gateType === 'env-rerun') {
    const count = nonNegativeInteger('--env-rerun-count', 0);
    return output(budgetResult(count, 2, 'envRerunCount', `Environment issue persists after ${count} reruns. Manual investigation needed.`));
  }

  output({ allowed: false, message: `Unknown gate type: ${gateType}` });
}

// --- post-action ---
// Compute next state after an action is taken.
// Returns wait mode params and whether the action was agent-triggered.

function postAction() {
  const action = getArg('--action');
  const cipeUrl = getArg('--cipe-url');
  const commitSha = getArg('--commit-sha');

  // MCP-triggered or auto-applied: track by cipeUrl
  const cipeUrlActions = ['fix-auto-applying', 'apply-mcp', 'env-rerun'];
  // Local push: track by commitSha
  const commitShaActions = [
    'apply-local-push',
    'reject-fix-push',
    'local-fix-push',
    'auto-fix-push',
    'empty-commit-push',
  ];

  const trackByCipeUrl = cipeUrlActions.includes(action);
  const trackByCommitSha = commitShaActions.includes(action);

  if (!trackByCipeUrl && !trackByCommitSha) {
    return output({ error: `Unknown action: ${action}` });
  }

  const trackingFlag = trackByCipeUrl ? '--cipe-url' : '--commit-sha';
  const trackingValue = trackByCipeUrl ? cipeUrl : commitSha;
  if (!validIdentifier(trackingValue)) {
    return output({ error: `Missing tracking identifier: ${trackingFlag}` });
  }
  if (trackByCommitSha && getFlag('--cipe-url') && !validIdentifier(cipeUrl)) {
    return output({ error: 'Missing tracking identifier: --cipe-url' });
  }

  // fix-auto-applying: self-healing did it, NOT the monitor
  const agentTriggered = action !== 'fix-auto-applying';

  output({
    waitMode: true,
    pollCount: 0,
    lastCipeUrl: cipeUrl || null,
    expectedCommitSha: trackByCommitSha ? commitSha : null,
    agentTriggered,
  });
}

// --- cycle-check ---
// Cycle classification + counter resets when a new "done" code is received.
// Called at the start of handling each actionable code.

function cycleCheck() {
  const status = getArg('--code');
  const wasAgentTriggered = getFlag('--agent-triggered');
  let cycleCount = nonNegativeInteger('--cycle-count', 0);
  const maxCycles = nonNegativeInteger('--max-cycles', 10);
  let envRerunCount = nonNegativeInteger('--env-rerun-count', 0);
  if (cycleCount === null || maxCycles === null || envRerunCount === null) {
    return output({ limitReached: true, error: 'Invalid numeric argument' });
  }

  // Cycle classification: if previous cycle was agent-triggered, count it
  if (wasAgentTriggered) cycleCount++;

  // Reset env_rerun_count on non-environment status
  if (status !== 'environment_issue') envRerunCount = 0;

  // Cycle limit gates. limitReached is a terminal stop; approachingLimit is an
  // advisory warning emitted in the two cycles before the cap.
  const limitReached = cycleCount >= maxCycles;
  const approachingLimit = cycleCount >= maxCycles - 2;

  output({
    cycleCount,
    agentTriggered: false,
    envRerunCount,
    approachingLimit,
    limitReached,
    message: limitReached
      ? `Cycle limit reached (${cycleCount}/${maxCycles}). Stopping.`
      : approachingLimit
        ? `Approaching cycle limit (${cycleCount}/${maxCycles})`
        : null,
  });
}

// --- Dispatch ---

switch (command) {
  case 'gate':
    gate();
    break;
  case 'post-action':
    postAction();
    break;
  case 'cycle-check':
    cycleCheck();
    break;
  default:
    output({ error: `Unknown command: ${command}` });
}
