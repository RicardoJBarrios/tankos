import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const copies = ['.agents', '.github', '.opencode'].map((directory) =>
  fileURLToPath(new URL(`../${directory}/skills/monitor-ci/scripts/ci-poll-decide.mjs`, import.meta.url)),
);

const scenarios = [
  { name: 'all tasks verified', failed: ['app:test'], verified: ['app:test'], code: 'fix_apply_ready' },
  { name: 'only E2E tasks remain', failed: ['web:e2e', 'api:e2e-ci:chromium'], verified: [], code: 'fix_apply_ready' },
  { name: 'mixed tasks retain non-E2E order', failed: ['web:e2e', 'app:lint', 'app:test'], verified: [], code: 'fix_needs_local_verify', tasks: ['app:lint', 'app:test'] },
  { name: 'verified tasks are excluded', failed: ['app:test', 'web:e2e', 'app:lint'], verified: ['app:test'], code: 'fix_needs_local_verify', tasks: ['app:lint'] },
  { name: 'unqualified and project-name-only matches remain verifiable', failed: ['e2e', 'e2e-project:test', 'web:E2E'], verified: [], code: 'fix_needs_local_verify', tasks: ['e2e', 'e2e-project:test', 'web:E2E'] },
];

const decisions = [
  { name: 'success beats environment classification', ci: { cipeStatus: 'SUCCEEDED', failureClassification: 'ENVIRONMENT_STATE' }, code: 'ci_success' },
  { name: 'canceled attempt', ci: { cipeStatus: 'CANCELED' }, code: 'cipe_canceled' },
  { name: 'timed-out attempt', ci: { cipeStatus: 'TIMED_OUT' }, code: 'cipe_timed_out' },
  { name: 'failed attempt without tasks', ci: { cipeStatus: 'FAILED' }, code: 'cipe_no_tasks' },
  { name: 'environment rerun allowed', ci: { failureClassification: 'ENVIRONMENT_STATE' }, code: 'environment_issue' },
  { name: 'environment rerun capped', ci: { failureClassification: 'environment_state' }, args: ['--env-rerun-count', '2'], code: 'environment_rerun_cap' },
  { name: 'throttling beats running', ci: { cipeStatus: 'IN_PROGRESS', selfHealingSkippedReason: 'THROTTLED' }, code: 'self_healing_throttled' },
  { name: 'running CI', ci: { cipeStatus: 'IN_PROGRESS' }, action: 'poll', code: 'ci_running', delay: 90 },
  { name: 'not-started CI', ci: { cipeStatus: 'NOT_STARTED' }, action: 'poll', code: 'ci_running' },
  { name: 'running CI precedes self-healing', ci: { cipeStatus: 'NOT_STARTED', selfHealingStatus: 'IN_PROGRESS' }, action: 'poll', code: 'ci_running' },
  { name: 'running self-healing', ci: { selfHealingStatus: 'IN_PROGRESS' }, action: 'poll', code: 'sh_running' },
  { name: 'not-started self-healing', ci: { selfHealingStatus: 'NOT_STARTED' }, action: 'poll', code: 'sh_running' },
  { name: 'skipped self-healing does not report running', ci: { selfHealingStatus: 'NOT_STARTED', selfHealingSkippedReason: 'OTHER' }, action: 'poll', code: 'fallback' },
  { name: 'flaky rerun', ci: { failureClassification: 'FLAKY_TASK' }, action: 'poll', code: 'flaky_rerun' },
  { name: 'automatically applied fix', ci: { userAction: 'APPLIED_AUTOMATICALLY' }, action: 'poll', code: 'fix_auto_applied' },
  { name: 'auto-apply skipped', ci: { couldAutoApplyTasks: true, autoApplySkipped: true, autoApplySkipReason: 'reason', verificationStatus: 'COMPLETED' }, code: 'fix_auto_apply_skipped', extra: { autoApplySkipReason: 'reason' } },
  { name: 'skipped auto-apply without verification needs review', ci: { couldAutoApplyTasks: true, autoApplySkipped: true }, code: 'fix_needs_review' },
  { name: 'skipped auto-apply waits for pending verification', ci: { couldAutoApplyTasks: true, autoApplySkipped: true, verificationStatus: 'IN_PROGRESS' }, action: 'poll', code: 'verification_pending' },
  { name: 'auto-apply verification pending', ci: { couldAutoApplyTasks: true, verificationStatus: 'IN_PROGRESS' }, action: 'poll', code: 'verification_pending' },
  { name: 'auto-apply verification not started', ci: { couldAutoApplyTasks: true, verificationStatus: 'NOT_STARTED' }, action: 'poll', code: 'verification_pending' },
  { name: 'auto-apply verified', ci: { couldAutoApplyTasks: true, verificationStatus: 'COMPLETED' }, code: 'fix_auto_applying' },
  { name: 'auto-apply takes precedence over completed fix classification', ci: { selfHealingStatus: 'COMPLETED', couldAutoApplyTasks: true, verificationStatus: 'COMPLETED', failedTaskIds: ['app:test'], verifiedTaskIds: ['app:test'] }, code: 'fix_auto_applying' },
  { name: 'pending auto-apply takes precedence over completed fix review', ci: { selfHealingStatus: 'COMPLETED', couldAutoApplyTasks: true, verificationStatus: 'IN_PROGRESS' }, action: 'poll', code: 'verification_pending' },
  { name: 'failed auto-apply verification falls through to review', ci: { couldAutoApplyTasks: true, selfHealingStatus: 'COMPLETED', verificationStatus: 'FAILED' }, code: 'fix_needs_review' },
  { name: 'non-executable auto-apply verification falls through to review', ci: { couldAutoApplyTasks: true, selfHealingStatus: 'COMPLETED', verificationStatus: 'NOT_EXECUTABLE' }, code: 'fix_needs_review' },
  { name: 'failed verification needs review', ci: { selfHealingStatus: 'COMPLETED', verificationStatus: 'FAILED' }, code: 'fix_needs_review' },
  { name: 'unknown verification needs review', ci: { selfHealingStatus: 'COMPLETED', verificationStatus: 'FUTURE_STATUS' }, code: 'fix_needs_review' },
  { name: 'missing auto-apply verification needs review', ci: { selfHealingStatus: 'COMPLETED', couldAutoApplyTasks: true }, code: 'fix_needs_review' },
  { name: 'missing verification needs review', ci: { selfHealingStatus: 'COMPLETED' }, code: 'fix_needs_review' },
  { name: 'non-auto pending verification needs review', ci: { selfHealingStatus: 'COMPLETED', verificationStatus: 'IN_PROGRESS' }, code: 'fix_needs_review' },
  { name: 'missing task lists need review', ci: { selfHealingStatus: 'COMPLETED', verificationStatus: 'COMPLETED' }, code: 'fix_needs_review' },
  { name: 'missing failed tasks need review', ci: { selfHealingStatus: 'COMPLETED', verificationStatus: 'COMPLETED', verifiedTaskIds: ['app:test'] }, code: 'fix_needs_review' },
  { name: 'missing verified tasks need review', ci: { selfHealingStatus: 'COMPLETED', verificationStatus: 'COMPLETED', failedTaskIds: ['app:test'] }, code: 'fix_needs_review' },
  { name: 'empty failed task list needs review', ci: { selfHealingStatus: 'COMPLETED', verificationStatus: 'COMPLETED', failedTaskIds: [], verifiedTaskIds: [] }, code: 'fix_needs_review' },
  { name: 'failed self-healing', ci: { selfHealingStatus: 'FAILED' }, code: 'fix_failed' },
  { name: 'self-healing unavailable', ci: { cipeStatus: 'FAILED', selfHealingStatus: 'NOT_EXECUTABLE' }, code: 'no_fix' },
  { name: 'unknown state falls back to polling', ci: {}, action: 'poll', code: 'fallback' },
  { name: 'total timeout precedes success', ci: { cipeStatus: 'SUCCEEDED' }, args: ['--timeout', '1', '--elapsed-seconds', '60'], code: 'polling_timeout' },
  { name: 'timeout falls back to poll cadence when elapsed is absent', ci: { cipeStatus: 'IN_PROGRESS' }, pollCount: 1, args: ['--timeout', '1'], code: 'polling_timeout' },
  { name: 'invalid elapsed uses poll cadence fallback', ci: { cipeStatus: 'IN_PROGRESS' }, pollCount: 1, args: ['--timeout', '1', '--elapsed-seconds', 'invalid'], code: 'polling_timeout' },
  { name: 'wall clock takes priority over poll cadence', ci: { cipeStatus: 'IN_PROGRESS' }, pollCount: 2, args: ['--timeout', '1', '--elapsed-seconds', '59'], action: 'poll', code: 'ci_running' },
  { name: 'circuit breaker precedes success', ci: { cipeStatus: 'SUCCEEDED' }, args: ['--no-progress-count', '12'], code: 'circuit_breaker' },
  { name: 'changed CI status resets circuit breaker', ci: { cipeStatus: 'IN_PROGRESS' }, args: ['--no-progress-count', '12', '--prev-cipe-status', 'NOT_STARTED'], action: 'poll', code: 'ci_running', delay: 60 },
  { name: 'changed self-healing status resets circuit breaker', ci: { selfHealingStatus: 'IN_PROGRESS' }, args: ['--no-progress-count', '12', '--prev-sh-status', 'NOT_STARTED'], action: 'poll', code: 'sh_running' },
  { name: 'changed verification status resets circuit breaker', ci: { verificationStatus: 'IN_PROGRESS' }, args: ['--no-progress-count', '12', '--prev-verification-status', 'NOT_STARTED'], action: 'poll', code: 'fallback' },
  { name: 'changed failure classification resets circuit breaker', ci: { failureClassification: 'FLAKY_TASK' }, args: ['--no-progress-count', '12', '--prev-failure-classification', 'environment_state'], action: 'poll', code: 'flaky_rerun' },
  { name: 'unchanged statuses do not reset circuit breaker', ci: { cipeStatus: 'IN_PROGRESS', selfHealingStatus: 'IN_PROGRESS', verificationStatus: 'IN_PROGRESS', failureClassification: 'OTHER' }, args: ['--no-progress-count', '12', '--prev-cipe-status', 'IN_PROGRESS', '--prev-sh-status', 'IN_PROGRESS', '--prev-verification-status', 'IN_PROGRESS', '--prev-failure-classification', 'other'], code: 'circuit_breaker' },
  { name: 'empty previous status does not reset circuit breaker', ci: { cipeStatus: 'IN_PROGRESS' }, args: ['--no-progress-count', '12', '--prev-cipe-status', ''], code: 'circuit_breaker' },
  { name: 'new attempt wins over timeout in wait mode', ci: { cipeUrl: 'new' }, args: ['--wait-mode', '--prev-cipe-url', 'old', '--timeout', '1', '--elapsed-seconds', '60'], action: 'poll', code: 'new_cipe_detected', delay: 60 },
  { name: 'expected commit identifies new attempt', ci: { commitSha: 'abc' }, args: ['--wait-mode', '--expected-sha', 'abc'], action: 'poll', code: 'new_cipe_detected', delay: 60 },
  { name: 'matching commit on previous URL remains waiting', ci: { commitSha: 'abc', cipeUrl: 'old' }, args: ['--wait-mode', '--expected-sha', 'abc', '--prev-cipe-url', 'old'], action: 'wait', code: 'waiting_for_cipe', delay: 30 },
  { name: 'matching commit without URL remains waiting when previous URL is known', ci: { commitSha: 'abc' }, args: ['--wait-mode', '--expected-sha', 'abc', '--prev-cipe-url', 'old'], action: 'wait', code: 'waiting_for_cipe', delay: 30 },
  { name: 'matching commit on new URL identifies attempt', ci: { commitSha: 'abc', cipeUrl: 'new' }, args: ['--wait-mode', '--expected-sha', 'abc', '--prev-cipe-url', 'old'], action: 'poll', code: 'new_cipe_detected', delay: 60 },
  { name: 'new URL with different commit keeps waiting for expected commit', ci: { commitSha: 'other', cipeUrl: 'new' }, args: ['--wait-mode', '--expected-sha', 'abc', '--prev-cipe-url', 'old'], action: 'wait', code: 'waiting_for_cipe', delay: 30 },
  { name: 'new URL without commit keeps waiting for expected commit', ci: { cipeUrl: 'new' }, args: ['--wait-mode', '--expected-sha', 'abc', '--prev-cipe-url', 'old'], action: 'wait', code: 'waiting_for_cipe', delay: 30 },
  { name: 'different commit does not identify new attempt', ci: { commitSha: 'other' }, args: ['--wait-mode', '--expected-sha', 'abc'], action: 'wait', code: 'waiting_for_cipe', delay: 30 },
  { name: 'total timeout wins over new-attempt timeout', ci: {}, args: ['--wait-mode', '--timeout', '1', '--elapsed-seconds', '60', '--new-cipe-timeout', '1'], code: 'polling_timeout' },
  { name: 'new-attempt timeout expires', ci: {}, pollCount: 2, args: ['--wait-mode', '--new-cipe-timeout', '1'], code: 'no_new_cipe' },
  { name: 'wait for new attempt', ci: {}, args: ['--wait-mode'], action: 'wait', code: 'waiting_for_cipe', delay: 30 },
];

function runDecision(path, ci, args = [], pollCount = 0) {
  const result = spawnSync(process.execPath, [path, JSON.stringify(ci), String(pollCount), 'medium', ...args], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

test('standalone decision scripts remain identical', () => {
  const contents = copies.map((path) => readFileSync(path, 'utf8'));
  assert.equal(contents[1], contents[0]);
  assert.equal(contents[2], contents[0]);
});

for (const path of copies) {
  for (const value of ['-1', '1x', '1.5', '', '9007199254740991']) {
    for (const flag of ['--timeout', '--new-cipe-timeout', '--env-rerun-count', '--no-progress-count']) {
      test(`${path}: rejects ${flag}=${JSON.stringify(value)}`, () => {
        const output = runDecision(path, { cipeStatus: 'IN_PROGRESS' }, [flag, value]);
        assert.equal(output.action, 'done');
        assert.equal(output.code, 'error');
        assert.equal(output.message, 'Invalid numeric argument');
      });
    }
    test(`${path}: rejects poll count ${JSON.stringify(value)}`, () => {
      const result = spawnSync(process.execPath, [path, '{}', value, 'medium'], { encoding: 'utf8' });
      assert.equal(result.status, 0, result.stderr);
      assert.equal(JSON.parse(result.stdout).code, 'error');
    });
  }
  test(`${path}: rejects a missing numeric flag value`, () => {
    const output = runDecision(path, {}, ['--timeout']);
    assert.equal(output.code, 'error');
  });
  for (const scenario of scenarios) {
    test(`${path}: ${scenario.name}`, () => {
      const output = runDecision(path, {
        cipeStatus: 'FAILED',
        selfHealingStatus: 'COMPLETED',
        verificationStatus: 'COMPLETED',
        failedTaskIds: scenario.failed,
        verifiedTaskIds: scenario.verified,
      });
      assert.equal(output.action, 'done');
      assert.equal(output.code, scenario.code);
      assert.deepEqual(output.verifiableTaskIds, scenario.tasks);
    });
  }
  for (const scenario of decisions) {
    test(`${path}: ${scenario.name}`, () => {
      const output = runDecision(path, scenario.ci, scenario.args, scenario.pollCount);
      assert.equal(output.action, scenario.action ?? 'done');
      assert.equal(output.code, scenario.code);
      if (scenario.delay !== undefined) assert.equal(output.delay, scenario.delay);
      for (const [key, value] of Object.entries(scenario.extra ?? {})) assert.equal(output[key], value);
    });
  }
  test(`${path}: malformed input returns a safe error and advances counter`, () => {
    const result = spawnSync(process.execPath, [path, '{', '0', 'medium', '--no-progress-count', '4'], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), {
      action: 'done', code: 'error', message: 'Failed to parse ci_information JSON',
      noProgressCount: 5, envRerunCount: 0,
    });
  });
  for (const input of ['null', '[]', '"text"', '42']) {
    test(`${path}: non-object JSON ${input} returns a safe error`, () => {
      const result = spawnSync(process.execPath, [path, input, '0', 'medium', '--no-progress-count', '4'], { encoding: 'utf8' });
      assert.equal(result.status, 0, result.stderr);
      assert.deepEqual(JSON.parse(result.stdout), {
        action: 'done', code: 'error', message: 'Failed to parse ci_information JSON',
        noProgressCount: 5, envRerunCount: 0,
      });
    });
  }
  for (const [field, value] of [
    ['failureClassification', 7],
    ['cipeStatus', {}],
    ['selfHealingStatus', false],
    ['verificationStatus', []],
    ['selfHealingSkippedReason', 3],
    ['autoApplySkipReason', {}],
    ['userAction', true],
    ['cipeUrl', []],
    ['commitSha', 123],
    ['selfHealingEnabled', 'false'],
    ['couldAutoApplyTasks', 'true'],
    ['autoApplySkipped', 1],
    ['failedTaskIds', null],
    ['failedTaskIds', 'app:test'],
    ['failedTaskIds', ['app:test', null]],
    ['verifiedTaskIds', {}],
    ['verifiedTaskIds', [42]],
  ]) {
    test(`${path}: invalid ${field} is rejected`, () => {
      const output = runDecision(path, {
        cipeStatus: 'FAILED', selfHealingStatus: 'COMPLETED',
        verificationStatus: 'COMPLETED', failedTaskIds: ['app:test'],
        [field]: value,
      });
      assert.equal(output.action, 'done');
      assert.equal(output.code, 'error');
    });
  }
  test(`${path}: nullable optional fields and unknown status remain supported`, () => {
    const output = runDecision(path, {
      cipeStatus: 'FUTURE_STATUS', failureClassification: null,
      selfHealingEnabled: null, commitSha: null,
    });
    assert.equal(output.code, 'fallback');
  });
  test(`${path}: minimal verbosity suppresses unchanged status`, () => {
    const result = spawnSync(process.execPath, [path, JSON.stringify({ cipeStatus: 'IN_PROGRESS' }), '0', 'minimal', '--prev-status', JSON.stringify(['poll', 'ci_running', 'CI: IN_PROGRESS'])], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    const output = JSON.parse(result.stdout);
    assert.equal(output.code, 'ci_running');
    assert.equal(output.message, null);
    assert.equal(output.statusKey, JSON.stringify(['poll', 'ci_running', 'CI: IN_PROGRESS']));
  });
  test(`${path}: minimal verbosity reports a changed status`, () => {
    const result = spawnSync(process.execPath, [path, JSON.stringify({ cipeStatus: 'IN_PROGRESS' }), '0', 'minimal', '--prev-status', JSON.stringify(['poll', 'ci_running', 'CI: NOT_STARTED'])], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(JSON.parse(result.stdout).message, 'CI: IN_PROGRESS');
  });
  test(`${path}: emitted status key suppresses the next identical message`, () => {
    const ci = JSON.stringify({ cipeStatus: 'IN_PROGRESS' });
    const first = spawnSync(process.execPath, [path, ci, '0', 'minimal'], { encoding: 'utf8' });
    assert.equal(first.status, 0, first.stderr);
    const previous = JSON.parse(first.stdout);
    const second = spawnSync(process.execPath, [path, ci, '1', 'minimal', '--prev-status', previous.statusKey], { encoding: 'utf8' });
    assert.equal(second.status, 0, second.stderr);
    assert.equal(JSON.parse(second.stdout).message, null);
  });
  test(`${path}: progress counter drives capped polling backoff`, () => {
    const output = runDecision(path, { cipeStatus: 'IN_PROGRESS' }, ['--no-progress-count', '9']);
    assert.equal(output.noProgressCount, 10);
    assert.equal(output.delay, 180);
    assert.equal(output.fields, 'light');
  });
  test(`${path}: successful completion resets progress`, () => {
    const output = runDecision(path, { cipeStatus: 'SUCCEEDED' }, ['--no-progress-count', '4']);
    assert.equal(output.noProgressCount, 0);
    assert.equal(output.delay, undefined);
  });
  test(`${path}: waiting retains progress until a new attempt`, () => {
    const output = runDecision(path, {}, ['--wait-mode', '--no-progress-count', '4']);
    assert.equal(output.noProgressCount, 4);
    assert.equal(output.delay, 30);
    assert.equal(output.fields, undefined);
  });
  test(`${path}: verbose output includes status and poll number`, () => {
    const result = spawnSync(process.execPath, [path, JSON.stringify({ cipeStatus: 'IN_PROGRESS' }), '2', 'verbose'], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    const output = JSON.parse(result.stdout);
    assert.match(output.message, /^Poll #3 \| CI: IN_PROGRESS \| Self-healing: N\/A \| Verification: N\/A\n/);
  });
}
