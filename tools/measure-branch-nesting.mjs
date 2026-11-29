import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';

// A local triage indicator, not Sonar cognitive complexity: count each branch
// with one extra point per enclosing branch, independently for each function.
function isBranch(node) {
  return ts.isIfStatement(node) || ts.isConditionalExpression(node) ||
    ts.isForStatement(node) || ts.isForInStatement(node) || ts.isForOfStatement(node) ||
    ts.isWhileStatement(node) || ts.isDoStatement(node) || ts.isCatchClause(node) ||
    ts.isCaseClause(node);
}

function score(fn) {
  let total = 0;
  function visit(node, depth) {
    if (node !== fn && ts.isFunctionLike(node)) return;
    const branch = isBranch(node);
    if (branch) total += 1 + depth;
    ts.forEachChild(node, (child) => visit(child, depth + Number(branch)));
  }
  visit(fn, 0);
  return total;
}

function isSourcePath(path) {
  return /\.(?:[cm]?[jt]s|[jt]sx)$/.test(path);
}

function existingPaths(paths, deleted) {
  return paths.filter((path) => !deleted.has(path));
}

function functions(source, file) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const results = [];
  function visit(node) {
    if (ts.isFunctionLike(node) && node.body) {
      const { line } = tree.getLineAndCharacterOfPosition(node.getStart(tree));
      results.push({ file, line: line + 1, score: score(node) });
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return results;
}

const selfCheck = functions(
  'function outer(x) { if (x) { if (x) return 1; } function inner() { if (x) return 2; } }',
  'self-check.ts',
);
if (selfCheck.length !== 2 || selfCheck[0].score !== 3 || selfCheck[1].score !== 1) {
  throw new Error('Branch nesting self-check failed');
}

const sourceExtensionCheck = [
  'file.js',
  'file.mjs',
  'file.cjs',
  'file.jsx',
  'file.ts',
  'file.mts',
  'file.cts',
  'file.tsx',
];
if (!sourceExtensionCheck.every(isSourcePath) || isSourcePath('file.json')) {
  throw new Error('Source extension self-check failed');
}
if (existingPaths(['kept.ts', 'deleted.ts'], new Set(['deleted.ts'])).join() !== 'kept.ts') {
  throw new Error('Deleted file self-check failed');
}

const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
const deleted = new Set(execFileSync('git', ['ls-files', '-z', '--deleted'], { cwd: root, encoding: 'utf8' }).split('\0'));
const candidates = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' })
  .split('\0')
  .filter((path) => /^(apps|libs|tools|\.agents\/skills|\.github\/skills|\.opencode\/skills)\//.test(path))
  .filter(isSourcePath);
const paths = existingPaths(candidates, deleted);
if (paths.length === 0) throw new Error('No source files found');
const results = paths.flatMap((path) => functions(readFileSync(resolve(root, path), 'utf8'), path));
results.sort((a, b) => b.score - a.score || a.file.localeCompare(b.file) || a.line - b.line);
console.log(`Analyzed ${paths.length} files and ${results.length} functions (branch nesting indicator; not cognitive complexity).`);
for (const item of results.slice(0, 20)) console.log(`${item.score}\t${item.file}:${item.line}`);
