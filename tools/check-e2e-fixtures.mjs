import { readdir, readFile } from 'node:fs/promises';
import { resolve, dirname, relative } from 'node:path';
import ts from 'typescript';

const root = resolve('apps/tankos-e2e/src');
const fixture = resolve(root, 'test-fixtures');
const bypassMessage = 'runtime import from @playwright/test bypasses the shared fixture';
const computedMessage = 'computed module imports cannot be checked for fixture bypass';
const missingFixtureMessage = 'missing test import from the shared fixture';

function isNodeModule(expression) {
  return !!expression && (ts.isStringLiteral(expression) || ts.isNoSubstitutionTemplateLiteral(expression)) &&
    ['node:module', 'module'].includes(expression.text);
}

async function specs(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = await Promise.all(entries.map((entry) => {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) return specs(path);
    if (path.endsWith('.spec.ts')) return [path];
    return [];
  }));
  return files.flat();
}

function importsFixtureTest(statement, file) {
  const name = statement.moduleSpecifier.text;
  const clause = statement.importClause;
  if (!name.startsWith('.') || resolve(dirname(file), name) !== fixture || clause?.isTypeOnly) return false;
  const bindings = clause?.namedBindings;
  if (!bindings || !ts.isNamedImports(bindings)) return false;
  return bindings.elements.some((item) =>
    !item.isTypeOnly && (item.propertyName?.text ?? item.name.text) === 'test');
}

function classifyModuleCall(node, createRequireNames = new Set()) {
  if (!ts.isCallExpression(node)) return null;
  const expression = node.expression;
  if (ts.isIdentifier(expression) &&
      (expression.text === 'createRequire' || createRequireNames.has(expression.text))) {
    return { kind: 'createRequire', argument: node.arguments[0] };
  }
  if (ts.isPropertyAccessExpression(expression) && expression.name.text === 'createRequire') {
    return { kind: 'createRequire', argument: node.arguments[0] };
  }
  if (expression.kind === ts.SyntaxKind.ImportKeyword) {
    return { kind: 'import', argument: node.arguments[0] };
  }
  if (ts.isIdentifier(expression) && expression.text === 'require') {
    return { kind: 'require', argument: node.arguments[0] };
  }
  return null;
}

function moduleCallError(node, names) {
  const call = classifyModuleCall(node, names);
  if (!call) return null;
  if (call.kind === 'createRequire') return computedMessage;
  const { argument } = call;
  if (!argument || !(ts.isStringLiteral(argument) || ts.isNoSubstitutionTemplateLiteral(argument))) {
    return computedMessage;
  }
  if (isNodeModule(argument)) return computedMessage;
  return argument.text === '@playwright/test'
    ? bypassMessage
    : null;
}

function isPlaywrightSpecifier(expression) {
  return !!expression && ts.isStringLiteral(expression) && expression.text === '@playwright/test';
}

function isPlaywrightImportEquals(statement) {
  if (!ts.isImportEqualsDeclaration(statement) || statement.isTypeOnly ||
      !ts.isExternalModuleReference(statement.moduleReference)) return false;
  return isPlaywrightSpecifier(statement.moduleReference.expression);
}

function createRequireNames(statements) {
  const createRequireNames = new Set(['createRequire']);
  for (const statement of statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier) ||
        !['node:module', 'module'].includes(statement.moduleSpecifier.text)) continue;
    const bindings = statement.importClause?.namedBindings;
    if (!bindings || !ts.isNamedImports(bindings)) continue;
    for (const item of bindings.elements) {
      if ((item.propertyName?.text ?? item.name.text) === 'createRequire') createRequireNames.add(item.name.text);
    }
  }
  return createRequireNames;
}

function collectCallErrors(tree, names) {
  const errors = [];
  function checkCalls(node) {
    const error = moduleCallError(node, names);
    if (error) errors.push(error);
    ts.forEachChild(node, checkCalls);
  }
  checkCalls(tree);
  return errors;
}

function exposesNodeLoader(statement) {
  if (ts.isImportEqualsDeclaration(statement)) {
    return !statement.isTypeOnly && ts.isExternalModuleReference(statement.moduleReference) &&
      isNodeModule(statement.moduleReference.expression);
  }
  if (ts.isExportDeclaration(statement)) {
    if (statement.isTypeOnly || !isNodeModule(statement.moduleSpecifier)) return false;
    return !statement.exportClause || !ts.isNamedExports(statement.exportClause) ||
      statement.exportClause.elements.some((item) => !item.isTypeOnly &&
        ['createRequire', 'default'].includes(item.propertyName?.text ?? item.name.text));
  }
  if (!ts.isImportDeclaration(statement) || !isNodeModule(statement.moduleSpecifier)) return false;
  const clause = statement.importClause;
  if (!clause || clause.isTypeOnly) return false;
  const bindings = clause.namedBindings;
  return !!clause.name || !!bindings && (ts.isNamespaceImport(bindings) ||
    ts.isNamedImports(bindings) && bindings.elements.some((item) => !item.isTypeOnly &&
      (item.propertyName?.text ?? item.name.text) === 'createRequire'));
}

function collectStatementErrors(statements, file) {
  let hasFixtureTest = false;
  const errors = [];
  for (const statement of statements) {
    if (exposesNodeLoader(statement)) errors.push(computedMessage);
    if (isPlaywrightImportEquals(statement)) errors.push(bypassMessage);
    if (ts.isExportDeclaration(statement) && !statement.isTypeOnly &&
        isPlaywrightSpecifier(statement.moduleSpecifier)) errors.push(bypassMessage);
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
    const clause = statement.importClause;
    if (isPlaywrightSpecifier(statement.moduleSpecifier) && !clause?.isTypeOnly) {
      errors.push(bypassMessage);
    }
    hasFixtureTest ||= importsFixtureTest(statement, file);
  }
  if (!hasFixtureTest) errors.push(missingFixtureMessage);
  return errors;
}

function validate(source, file) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  return [
    ...collectCallErrors(tree, createRequireNames(tree.statements)),
    ...collectStatementErrors(tree.statements, file),
  ];
}

// Resolve runtime module edges; the shared fixture is the sole trusted
// boundary allowed to import Playwright directly.
function runtimeModuleSpecifier(node, createRequireNames) {
  if (ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly) {
    return node.moduleSpecifier;
  }
  if (ts.isExportDeclaration(node) && !node.isTypeOnly) return node.moduleSpecifier;
  if (ts.isImportEqualsDeclaration(node) && !node.isTypeOnly &&
      ts.isExternalModuleReference(node.moduleReference)) {
    return node.moduleReference.expression;
  }
  const call = classifyModuleCall(node, createRequireNames);
  return call && call.kind !== 'createRequire' ? call.argument : null;
}

function isRuntimeSpecifier(expression) {
  return !!expression &&
    (ts.isStringLiteral(expression) || ts.isNoSubstitutionTemplateLiteral(expression));
}

function runtimeImports(source, file) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const requireNames = createRequireNames(tree.statements);
  const imports = [];
  function visit(node) {
    const specifier = runtimeModuleSpecifier(node, requireNames);
    if (isRuntimeSpecifier(specifier)) imports.push(specifier.text);
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return imports;
}

async function validateGraph(entry, readSource, resolveImport) {
  const visited = new Set();
  const failures = [];
  async function visit(file, isEntry = false) {
    if (visited.has(file)) return;
    visited.add(file);
    const source = await readSource(file);
    const errors = validate(source, file).filter((error) => isEntry || error !== missingFixtureMessage);
    failures.push(...errors.map((error) => `${file}: ${error}`));
    for (const name of runtimeImports(source, file)) {
      const dependency = resolveImport(file, name);
      if (dependency === undefined) {
        failures.push(`${file}: cannot resolve runtime import ${name}`);
      } else if (dependency && dependency !== `${fixture}.ts`) {
        await visit(dependency);
      }
    }
  }
  await visit(entry, true);
  return failures;
}

const sample = resolve(root, 'example.spec.ts');
for (const [source, expectedImports] of [
  ["import './static'; export * from '@tankos/barrel';", ['./static', '@tankos/barrel']],
  ["import helper = require('./equals');", ['./equals']],
  ["import('./dynamic'); require('./commonjs');", ['./dynamic', './commonjs']],
  ["import type { Helper } from './types'; export type { Type } from '@tankos/types';", []],
  ["import { createRequire } from 'node:module'; const load = createRequire(import.meta.url); load('./external');", ['node:module']],
  ["import 'external-package'; other('./not-a-module');", ['external-package']],
]) {
  const imports = runtimeImports(source, sample);
  if (JSON.stringify(imports) !== JSON.stringify(expectedImports)) {
    throw new Error(`Runtime import self-check failed: ${source}\nExpected ${JSON.stringify(expectedImports)}, got ${JSON.stringify(imports)}`);
  }
}

for (const [source, expectedErrors] of [
  ["import { test } from '@playwright/test';", [bypassMessage, missingFixtureMessage]],
  ["import { test } from './test-fixtures';", []],
  ["import { test as scenario } from './test-fixtures';", []],
  ["import type { test } from './test-fixtures';", [missingFixtureMessage]],
  ["import { type test } from './test-fixtures';", [missingFixtureMessage]],
  ["import type { Page } from '@playwright/test'; import { test } from './test-fixtures';", []],
  ["import { test } from './test-fixtures'; export { test as rawTest } from '@playwright/test';", [bypassMessage]],
  ["import { test } from './test-fixtures'; export * from '@playwright/test';", [bypassMessage]],
  ["import { test } from './test-fixtures'; export type { Page } from '@playwright/test';", []],
  ["import { test } from './test-fixtures'; export { thing } from './helper';", []],
  ["import '@playwright/test'; import { test } from './test-fixtures';", [bypassMessage]],
  ["import { test } from './test-fixtures'; import('@playwright/test');", [bypassMessage]],
  ["import { test } from './test-fixtures'; require(`@playwright/test`);", [bypassMessage]],
  ["import { test } from './test-fixtures'; import playwright = require('@playwright/test');", [bypassMessage]],
  ["import { test } from './test-fixtures'; import type playwright = require('@playwright/test');", []],
  ["import { test } from './test-fixtures'; import helper = require('./helper');", []],
  ["import { test } from './test-fixtures'; import(prefix + '/test');", [computedMessage]],
  ["import { test } from './test-fixtures'; require(name);", [computedMessage]],
  ["import { test } from './test-fixtures'; import('./helper');", []],
  ["import { test } from './test-fixtures'; require('./helper');", []],
  ["import { test } from './test-fixtures'; other('@playwright/test');", []],
  ["import { test } from './test-fixtures'; createRequire(import.meta.url);", [computedMessage]],
  ["import { test } from './test-fixtures'; module.createRequire(import.meta.url);", [computedMessage]],
  ["import { test } from './test-fixtures'; import { createRequire } from 'node:module'; const factory = createRequire; const load = factory(import.meta.url); load('@playwright/test');", [computedMessage]],
  ["import { test } from './test-fixtures'; import * as module from 'node:module'; const { createRequire: factory } = module; const load = factory(import.meta.url); load('@playwright/test');", [computedMessage]],
  ["import { test } from './test-fixtures'; const { createRequire: factory } = require('node:module'); factory(import.meta.url)('@playwright/test');", [computedMessage]],
  ["import { test } from './test-fixtures'; const module = await import('node:module'); const factory = module.createRequire; factory(import.meta.url)('@playwright/test');", [computedMessage]],
  ["import { test } from './test-fixtures'; import { builtinModules } from 'node:module'; import type { createRequire } from 'node:module';", []],
  ["import { test } from './test-fixtures'; export { createRequire as factory } from 'node:module';", [computedMessage]],
]) {
  const errors = validate(source, sample);
  if (JSON.stringify(errors) !== JSON.stringify(expectedErrors)) {
    throw new Error(`Fixture boundary self-check failed: ${source}\nExpected ${JSON.stringify(expectedErrors)}, got ${JSON.stringify(errors)}`);
  }
}

const graphSources = new Map([
  [sample, "import { test } from './test-fixtures'; import '@tankos/helper';"],
  [resolve(root, 'helper.ts'), "export * from './nested';"],
  [resolve(root, 'nested.ts'), "import './helper'; import { test } from '@playwright/test';"],
]);
const graphResolve = (file, name) => name === '@tankos/helper'
  ? resolve(root, 'helper.ts')
  : name.startsWith('.') ? `${resolve(dirname(file), name)}.ts` : null;
const graphErrors = await validateGraph(sample, async (file) => graphSources.get(file), graphResolve);
if (graphErrors.length !== 1 || graphErrors[0] !== `${resolve(root, 'nested.ts')}: ${bypassMessage}`) {
  throw new Error(`Transitive fixture boundary self-check failed: ${JSON.stringify(graphErrors)}`);
}
const aliasSources = new Map([
  [sample, "import { test } from './test-fixtures'; import '@helpers/bypass';"],
  [resolve(root, 'bypass.ts'), "import { test } from '@playwright/test';"],
  [`${fixture}.ts`, ''],
]);
const aliasErrors = await validateGraph(sample, async (file) => aliasSources.get(file), (file, name) =>
  name === '@helpers/bypass' ? resolve(root, 'bypass.ts') :
    name.startsWith('.') ? `${resolve(dirname(file), name)}.ts` : null);
if (aliasErrors.length !== 1 || aliasErrors[0] !== `${resolve(root, 'bypass.ts')}: ${bypassMessage}`) {
  throw new Error(`Non-Tankos alias fixture self-check failed: ${JSON.stringify(aliasErrors)}`);
}
for (const reference of [
  "export * from '@playwright/test';",
  "import('@playwright/test');",
  "require('@playwright/test');",
  "import playwright = require('@playwright/test');",
]) {
  graphSources.set(resolve(root, 'nested.ts'), reference);
  const errors = await validateGraph(sample, async (file) => graphSources.get(file), graphResolve);
  if (errors.length !== 1 || !errors[0].endsWith(bypassMessage)) {
    throw new Error(`Transitive import self-check failed: ${reference}`);
  }
}
for (const reference of ["require('./bypass');", "import('./bypass');"]) {
  graphSources.set(resolve(root, 'nested.ts'), reference);
  graphSources.set(
    resolve(root, 'bypass.ts'),
    "import { test } from '@playwright/test';",
  );
  const errors = await validateGraph(sample, async (file) => graphSources.get(file), graphResolve);
  if (errors.length !== 1 || errors[0] !== `${resolve(root, 'bypass.ts')}: ${bypassMessage}`) {
    throw new Error(`Transitive local call self-check failed: ${reference}`);
  }
}
for (const reference of [
  "import { createRequire } from 'node:module'; const load = createRequire(import.meta.url); load('@playwright/test');",
  "import { createRequire as makeLoader } from 'node:module'; const load = makeLoader(import.meta.url); load('@playwright/test');",
  "import { createRequire } from 'node:module'; const factory = createRequire; factory(import.meta.url)('@playwright/test');",
  "import * as module from 'node:module'; const { createRequire: factory } = module; factory(import.meta.url)('@playwright/test');",
]) {
  graphSources.set(resolve(root, 'nested.ts'), reference);
  const errors = await validateGraph(sample, async (file) => graphSources.get(file), graphResolve);
  if (!errors.some((error) => error.endsWith(computedMessage))) {
    throw new Error(`Transitive createRequire self-check failed: ${reference}`);
  }
}
graphSources.set(resolve(root, 'nested.ts'), "import type { Page } from '@playwright/test'; import './helper';");
if ((await validateGraph(sample, async (file) => graphSources.get(file), graphResolve)).length) {
  throw new Error('Type-only or cyclic dependency fixture self-check failed');
}
graphSources.set(resolve(root, 'nested.ts'), "require(name);");
if (!(await validateGraph(sample, async (file) => graphSources.get(file), graphResolve))
  .some((error) => error.endsWith(computedMessage))) {
  throw new Error('Transitive computed import fixture self-check failed');
}
const unresolvedErrors = await validateGraph(sample, async (file) => graphSources.get(file), () => undefined);
if (!unresolvedErrors.some((error) => error.includes('cannot resolve runtime import'))) {
  throw new Error('Unresolved dependency fixture self-check failed');
}

const files = await specs(root);
if (files.length === 0) throw new Error('No E2E specs found');
const configPath = resolve('apps/tankos-e2e/tsconfig.json');
const config = ts.readConfigFile(configPath, ts.sys.readFile);
if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, '\n'));
const compilerOptions = ts.parseJsonConfigFileContent(config.config, ts.sys, dirname(configPath)).options;
function matchesPathAlias(name, paths) {
  return Object.keys(paths ?? {}).some((pattern) => {
    const [prefix, suffix] = pattern.split('*');
    return suffix === undefined ? name === prefix :
      name.startsWith(prefix) && name.endsWith(suffix) && name.length >= prefix.length + suffix.length;
  });
}

function createImportResolver(options, host) {
  return (file, name) => {
    const resolved = ts.resolveModuleName(name, file, options, host).resolvedModule?.resolvedFileName;
    if (resolved && resolve(resolved).startsWith(`${root}/`)) return resolve(resolved);
    if (!resolved && (name.startsWith('.') || name.startsWith('@tankos/') || matchesPathAlias(name, options.paths))) {
      return undefined;
    }
    return null;
  };
}

const resolveImport = createImportResolver(compilerOptions, ts.sys);
const aliasOptions = { ...compilerOptions, baseUrl: root, paths: { '@helpers/*': ['*'] } };
const aliasHost = {
  ...ts.sys,
  fileExists: (file) => aliasSources.has(resolve(file)),
  readFile: (file) => aliasSources.get(resolve(file)),
  directoryExists: () => true,
  realpath: (file) => file,
};
const resolvedAliasErrors = await validateGraph(sample, async (file) => aliasSources.get(file),
  createImportResolver(aliasOptions, aliasHost));
if (resolvedAliasErrors.length !== 1 ||
    resolvedAliasErrors[0] !== `${resolve(root, 'bypass.ts')}: ${bypassMessage}`) {
  throw new Error(`TypeScript alias resolution self-check failed: ${JSON.stringify(resolvedAliasErrors)}`);
}
if (createImportResolver(aliasOptions, aliasHost)(sample, '@helpers/missing') !== undefined ||
    createImportResolver(aliasOptions, aliasHost)(sample, 'external-package') !== null) {
  throw new Error('Alias and external package resolution self-check failed');
}
const failures = (await Promise.all(files.map((file) =>
  validateGraph(file, (path) => readFile(path, 'utf8'), resolveImport),
))).flat().map((error) => relative(process.cwd(), error));
if (failures.length) throw new Error(failures.join('\n'));
console.log(`Shared E2E fixture imports verified for ${files.length} specs.`);
