import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const copies = ['.agents', '.github', '.opencode'].map((directory) =>
  fileURLToPath(new URL(`../${directory}/skills/monitor-ci/scripts/ci-state-update.mjs`, import.meta.url)),
);

const cases = [
  { name: 'local budget starts at one', args: ['gate', '--gate-type', 'local-fix'], expected: { allowed: true, localVerifyCount: 1, message: null } },
  { name: 'local budget last attempt', args: ['gate', '--gate-type', 'local-fix', '--local-verify-count', '2'], expected: { allowed: true, localVerifyCount: 3, message: null } },
  { name: 'local budget exhausted', args: ['gate', '--gate-type', 'local-fix', '--local-verify-count', '3'], expected: { allowed: false, localVerifyCount: 3, message: 'Local fix budget exhausted (3/3 attempts)' } },
  { name: 'custom local budget', args: ['gate', '--gate-type', 'local-fix', '--local-verify-count', '1', '--local-verify-attempts', '1'], expected: { allowed: false, localVerifyCount: 1, message: 'Local fix budget exhausted (1/1 attempts)' } },
  { name: 'zero local budget blocks first attempt', args: ['gate', '--gate-type', 'local-fix', '--local-verify-attempts', '0'], expected: { allowed: false, localVerifyCount: 0, message: 'Local fix budget exhausted (0/0 attempts)' } },
  { name: 'invalid local count', args: ['gate', '--gate-type', 'local-fix', '--local-verify-count', 'invalid'], expected: { allowed: false, error: 'Invalid numeric argument' } },
  { name: 'environment budget last attempt', args: ['gate', '--gate-type', 'env-rerun', '--env-rerun-count', '1'], expected: { allowed: true, envRerunCount: 2, message: null } },
  { name: 'environment budget exhausted', args: ['gate', '--gate-type', 'env-rerun', '--env-rerun-count', '2'], expected: { allowed: false, envRerunCount: 2, message: 'Environment issue persists after 2 reruns. Manual investigation needed.' } },
  { name: 'environment budget remains exhausted beyond limit', args: ['gate', '--gate-type', 'env-rerun', '--env-rerun-count', '3'], expected: { allowed: false, envRerunCount: 3, message: 'Environment issue persists after 3 reruns. Manual investigation needed.' } },
  { name: 'invalid environment count', args: ['gate', '--gate-type', 'env-rerun', '--env-rerun-count', 'invalid'], expected: { allowed: false, error: 'Invalid numeric argument' } },
  { name: 'unknown gate', args: ['gate', '--gate-type', 'other'], expected: { allowed: false, message: 'Unknown gate type: other' } },
  { name: 'unknown command', args: ['other'], expected: { error: 'Unknown command: other' } },
  { name: 'unknown action', args: ['post-action', '--action', 'other'], expected: { error: 'Unknown action: other' } },
  { name: 'missing commit stops tracking', args: ['post-action', '--action', 'local-fix-push'], expected: { error: 'Missing tracking identifier: --commit-sha' } },
  { name: 'commit tracking permits omitted previous URL', args: ['post-action', '--action', 'local-fix-push', '--commit-sha', 'abc'], expected: { waitMode: true, pollCount: 0, lastCipeUrl: null, expectedCommitSha: 'abc', agentTriggered: true } },
  { name: 'commit tracking rejects URL option without value', args: ['post-action', '--action', 'local-fix-push', '--cipe-url', '--commit-sha', 'abc'], expected: { error: 'Missing tracking identifier: --cipe-url' } },
  { name: 'commit tracking rejects blank previous URL', args: ['post-action', '--action', 'local-fix-push', '--commit-sha', 'abc', '--cipe-url', '  '], expected: { error: 'Missing tracking identifier: --cipe-url' } },
  { name: 'cycle resets environment count', args: ['cycle-check', '--code', 'fix_failed', '--cycle-count', '2', '--env-rerun-count', '1'], expected: { cycleCount: 2, agentTriggered: false, envRerunCount: 0, approachingLimit: false, limitReached: false, message: null } },
  { name: 'environment cycle preserves rerun count', args: ['cycle-check', '--code', 'environment_issue', '--env-rerun-count', '1'], expected: { cycleCount: 0, agentTriggered: false, envRerunCount: 1, approachingLimit: false, limitReached: false, message: null } },
  { name: 'agent action advances to warning', args: ['cycle-check', '--agent-triggered', '--cycle-count', '7'], expected: { cycleCount: 8, agentTriggered: false, envRerunCount: 0, approachingLimit: true, limitReached: false, message: 'Approaching cycle limit (8/10)' } },
  { name: 'cycle limit stops', args: ['cycle-check', '--agent-triggered', '--cycle-count', '9'], expected: { cycleCount: 10, agentTriggered: false, envRerunCount: 0, approachingLimit: true, limitReached: true, message: 'Cycle limit reached (10/10). Stopping.' } },
  { name: 'custom cycle limit', args: ['cycle-check', '--cycle-count', '3', '--max-cycles', '4'], expected: { cycleCount: 3, agentTriggered: false, envRerunCount: 0, approachingLimit: true, limitReached: false, message: 'Approaching cycle limit (3/4)' } },
];

for (const action of ['fix-auto-applying', 'apply-mcp', 'env-rerun']) {
  cases.push({
    name: `${action} tracks CI URL`,
    args: ['post-action', '--action', action, '--cipe-url', 'old-url', '--commit-sha', 'abc'],
    expected: { waitMode: true, pollCount: 0, lastCipeUrl: 'old-url', expectedCommitSha: null, agentTriggered: action !== 'fix-auto-applying' },
  });
}
for (const action of ['apply-local-push', 'reject-fix-push', 'local-fix-push', 'auto-fix-push', 'empty-commit-push']) {
  cases.push({
    name: `${action} tracks commit`,
    args: ['post-action', '--action', action, '--cipe-url', 'old-url', '--commit-sha', 'abc'],
    expected: { waitMode: true, pollCount: 0, lastCipeUrl: 'old-url', expectedCommitSha: 'abc', agentTriggered: true },
  });
}

test('standalone state scripts remain identical', () => {
  const contents = copies.map((path) => readFileSync(path, 'utf8'));
  assert.equal(contents[1], contents[0]);
  assert.equal(contents[2], contents[0]);
});

for (const path of copies) {
  for (const [action, flag] of [
    ['fix-auto-applying', '--cipe-url'], ['apply-mcp', '--cipe-url'], ['env-rerun', '--cipe-url'],
    ['apply-local-push', '--commit-sha'], ['reject-fix-push', '--commit-sha'],
    ['local-fix-push', '--commit-sha'], ['auto-fix-push', '--commit-sha'], ['empty-commit-push', '--commit-sha'],
  ]) {
    for (const value of [null, '', '  ', '--other-flag']) {
      test(`${path}: ${action} rejects missing or invalid ${flag} ${JSON.stringify(value)}`, () => {
        const args = ['post-action', '--action', action];
        if (value !== null) args.push(flag, value);
        const result = spawnSync(process.execPath, [path, ...args], { encoding: 'utf8' });
        assert.equal(result.status, 0, result.stderr);
        assert.deepEqual(JSON.parse(result.stdout), { error: `Missing tracking identifier: ${flag}` });
      });
    }
  }
  for (const value of ['-1', '1x', '1.5', '9007199254740991', '']) {
    for (const [command, flag] of [
      ['local-fix', '--local-verify-count'],
      ['local-fix', '--local-verify-attempts'],
      ['env-rerun', '--env-rerun-count'],
    ]) {
      test(`${path}: gate rejects ${flag}=${JSON.stringify(value)}`, () => {
        const result = spawnSync(process.execPath, [path, 'gate', '--gate-type', command, flag, value], { encoding: 'utf8' });
        assert.equal(result.status, 0, result.stderr);
        assert.deepEqual(JSON.parse(result.stdout), { allowed: false, error: 'Invalid numeric argument' });
      });
    }
    for (const flag of ['--cycle-count', '--max-cycles', '--env-rerun-count']) {
      test(`${path}: cycle-check rejects ${flag}=${JSON.stringify(value)}`, () => {
        const result = spawnSync(process.execPath, [path, 'cycle-check', flag, value], { encoding: 'utf8' });
        assert.equal(result.status, 0, result.stderr);
        assert.deepEqual(JSON.parse(result.stdout), { limitReached: true, error: 'Invalid numeric argument' });
      });
    }
  }
  test(`${path}: missing numeric argument fails closed`, () => {
    const result = spawnSync(process.execPath, [path, 'gate', '--gate-type', 'local-fix', '--local-verify-count'], { encoding: 'utf8' });
    assert.deepEqual(JSON.parse(result.stdout), { allowed: false, error: 'Invalid numeric argument' });
  });
  for (const scenario of cases) {
    test(`${path}: ${scenario.name}`, () => {
      const result = spawnSync(process.execPath, [path, ...scenario.args], { encoding: 'utf8' });
      assert.equal(result.status, 0, result.stderr);
      assert.deepEqual(JSON.parse(result.stdout), scenario.expected);
    });
  }
}
