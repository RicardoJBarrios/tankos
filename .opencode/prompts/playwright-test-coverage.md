---
agent: Build
description: Produce test coverage
---

Parameters:
- Task: the task to perform
- Seed file (optional): the seed file to use, defaults to `apps/tankos-e2e/src/seed.spec.ts`
- Test plan file (optional): the test plan file to write, under `docs/playwright/specs/`.

1. Call #playwright-test-planner subagent with prompt:

<plan>
  <task-text><!-- the task --></task-text>
  <seed-file><!-- path to seed file --></seed-file>
  <plan-file><!-- path to test plan file to generate --></plan-file>
</plan>

2. For each test case from the test plan file (1.1, 1.2, ...), one after another, not in parallel, call #playwright-test-generator subagent with prompt:

<generate>
  <test-suite><!-- Verbatim name of the test spec group w/o ordinal like "Multiplication tests" --></test-suite>
  <test-name><!-- Name of the test case without the ordinal like "should add two numbers" --></test-name>
  <test-file><!-- Name of the file to save the test into, like tests/multiplication/should-add-two-numbers.spec.ts --></test-file>
  <seed-file><!-- Seed file path from test plan --></seed-file>
  <body><!-- Test case content including steps and expectations --></body>
</generate>

3. Call #playwright-test-healer subagent with prompt:

<heal>Run all tests through `pnpm nx run tankos-e2e:e2e` and fix the failing ones one after another. Do not run `playwright test` directly or use the Playwright MCP test_run/test_debug tools.</heal>
