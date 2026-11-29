import { readdir, readFile } from 'node:fs/promises';
import { resolve, relative, dirname } from 'node:path';
import ts from 'typescript';

const root = process.cwd();
const authn = resolve(root, 'libs/authn/src/lib');
const authnPath = normalizedPath(authn);
const adaptersPath = `${authnPath}/adapters/`;
const runtimePath = `${authnPath}/store/authn-sign-in-runtime`;
const secondaryEntries = new Set(['@tankos/authn/ui', '@tankos/authn/firebase', '@tankos/authn/validation']);
const violations = [];
const config = ts.readConfigFile(resolve(root, 'tsconfig.base.json'), ts.sys.readFile);
if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, '\n'));
const compilerOptions = ts.parseJsonConfigFileContent(config.config, ts.sys, root).options;

function normalizedPath(path) {
  return path.replaceAll('\\', '/');
}

async function files(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  return (await Promise.all(entries.map((entry) => {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) return files(path);
    if (path.endsWith('.ts') && !path.endsWith('.spec.ts')) return [path];
    return [];
  }))).flat();
}

function isCoreFile(file) {
  const local = normalizedPath(relative(authn, file));
  return /^(domain|application|store|ui)\//.test(local);
}

function isFirebaseImplementation(specifier, target) {
  return specifier === 'firebase' || specifier.startsWith('firebase/') ||
    specifier === '@tankos/authn/firebase' ||
    target.startsWith(adaptersPath) ||
    target === runtimePath || target === `${runtimePath}.ts`;
}

function isPrivateAuthnImport(specifier, target) {
  return !secondaryEntries.has(specifier) && (specifier.startsWith('@tankos/authn/') || target.startsWith(`${authnPath}/`));
}

function checkImport(file, specifier, options = compilerOptions) {
  const path = normalizedPath(relative(root, file));
  const target = normalizedPath(ts.resolveModuleName(specifier, file, options, ts.sys).resolvedModule?.resolvedFileName
    ?? (specifier.startsWith('.') ? resolve(dirname(file), specifier) : ''));
  if (isCoreFile(file) && isFirebaseImplementation(specifier, target)) {
    violations.push(`${path}: core must not import Firebase implementation (${specifier})`);
  }
  if (path.startsWith('apps/') && isPrivateAuthnImport(specifier, target)) {
    violations.push(`${path}: import authn only through its public entry points (${specifier})`);
  }
}

function checkModuleArgument(file, argument) {
  if (argument && (ts.isStringLiteral(argument) || ts.isNoSubstitutionTemplateLiteral(argument))) {
    // Dynamic/CommonJS module access exposes createRequire, including through aliases.
    if (['node:module', 'module'].includes(argument.text)) {
      violations.push(`${relative(root, file)}: createRequire module imports cannot be checked`);
      return;
    }
    checkImport(file, argument.text);
    return;
  }
  violations.push(`${relative(root, file)}: computed module imports cannot be checked`);
}

function exposesModuleLoader(node) {
  if (!ts.isExportDeclaration(node) || node.isTypeOnly || !node.moduleSpecifier ||
      !ts.isStringLiteral(node.moduleSpecifier) || !['node:module', 'module'].includes(node.moduleSpecifier.text)) {
    return false;
  }
  const clause = node.exportClause;
  if (!clause || ts.isNamespaceExport(clause)) return true;
  return clause.elements.some((item) =>
    !item.isTypeOnly && ['createRequire', 'default'].includes(item.propertyName?.text ?? item.name.text));
}

function checkModuleReference(file, node) {
  if (ts.isImportTypeNode(node)) {
    const argument = node.argument;
    if (ts.isLiteralTypeNode(argument) && ts.isStringLiteral(argument.literal)) {
      checkImport(file, argument.literal.text);
    }
    return;
  }
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
    if (node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) checkImport(file, node.moduleSpecifier.text);
    if (exposesModuleLoader(node)) {
      violations.push(`${relative(root, file)}: createRequire module exports cannot be checked`);
    }
    return;
  }
  if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
    checkModuleArgument(file, node.moduleReference.expression);
    return;
  }
  if (!ts.isCallExpression(node)) return;
  const expression = node.expression;
  if (expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(expression) && expression.text === 'require')) {
    checkModuleArgument(file, node.arguments[0]);
  }
}

function checkSource(file, text) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  // Reject access to the loader at its source, before it can be aliased.
  // Namespace and default imports are rejected conservatively: they expose
  // createRequire even when the actual property access is indirect.
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier) ||
        !['node:module', 'module'].includes(statement.moduleSpecifier.text) || statement.importClause?.isTypeOnly) continue;
    const bindings = statement.importClause?.namedBindings;
    if (statement.importClause?.name || (bindings && ts.isNamespaceImport(bindings)) ||
        (bindings && ts.isNamedImports(bindings) &&
         bindings.elements.some((item) => !item.isTypeOnly && (item.propertyName?.text ?? item.name.text) === 'createRequire'))) {
      violations.push(`${relative(root, file)}: createRequire module imports cannot be checked`);
    }
  }
  function visit(node) {
    checkModuleReference(file, node);
    ts.forEachChild(node, visit);
  }
  visit(source);
}

function expectOneViolation(message, check) {
  const previous = violations.length;
  check();
  if (violations.length !== previous + 1) throw new Error(message);
}

// Exercise each rule before inspecting production files, without modifying the workspace.
if (normalizedPath('apps\\tankos\\src\\example.ts') !== 'apps/tankos/src/example.ts') {
  throw new Error('Boundary path normalization self-test failed');
}
for (const [file, specifier] of [
  [resolve(authn, 'domain/example.ts'), 'firebase/auth'],
  [resolve(authn, 'ui/example.ts'), 'firebase/auth'],
  [resolve(authn, 'store/authn-sign-in-runtime.ts'), 'firebase/auth'],
  [resolve(authn, 'store/example.ts'), '../adapters/firebase/firebase-authn.adapter'],
  [resolve(authn, 'store/example.ts'), './authn-sign-in-runtime'],
  [resolve(authn, 'application/example.ts'), '@tankos/authn/firebase'],
  [resolve(root, 'apps/tankos/src/example.ts'), '@tankos/authn/internal'],
  [resolve(root, 'apps/tankos/src/example.ts'), '@tankos/authn/firebase/private'],
  [resolve(root, 'apps/tankos/src/example.ts'), '../../../libs/authn/src/lib/store/authn.store'],
]) {
  expectOneViolation(`Boundary self-test failed: ${specifier}`, () =>
    checkImport(file, specifier),
  );
}
violations.length = 0;
for (const specifier of ['@tankos/authn', ...secondaryEntries]) {
  checkImport(resolve(root, 'apps/tankos/src/example.ts'), specifier);
}
if (violations.length !== 0) throw new Error('Public entry point boundary self-test failed');

const aliasOptions = {
  ...compilerOptions,
  paths: { ...compilerOptions.paths, '@private-authn-store': ['./libs/authn/src/lib/store/authn.store.ts'] },
};
expectOneViolation('Boundary alias self-test failed', () =>
  checkImport(resolve(root, 'apps/tankos/src/example.ts'), '@private-authn-store', aliasOptions),
);
violations.length = 0;

for (const text of [
  "import { getAuth } from 'firebase/auth'",
  "export * from 'firebase/auth'",
  "require('firebase/auth')",
  "import(`firebase/auth`)",
  "import target = require('firebase/auth')",
  "type User = import('firebase/auth').User",
  "type FirebaseModule = typeof import('firebase/auth')",
  "import(prefix + '/auth')",
  "require(prefix + '/auth')",
  "import { createRequire } from 'node:module'; const load = createRequire(import.meta.url); load('firebase/auth')",
  "import { createRequire as makeLoader } from 'node:module'; const load = makeLoader(import.meta.url); load('firebase/auth')",
  "import * as module from 'node:module'; const load = module.createRequire(import.meta.url); load('firebase/auth')",
  "import module from 'node:module'; const load = module['createRequire'](import.meta.url); load('firebase/auth')",
  "import { createRequire } from 'node:module'; const factory = createRequire; const load = factory(import.meta.url); load('firebase/auth')",
  "import * as module from 'node:module'; const { createRequire: factory } = module; const load = factory(import.meta.url); load('firebase/auth')",
  "const { createRequire: factory } = require('node:module'); const load = factory(import.meta.url); load('firebase/auth')",
  "async function f() { const { createRequire: factory } = await import('node:module'); const load = factory(import.meta.url); load('firebase/auth'); }",
  "const module = require('module'); const load = module.createRequire(import.meta.url); load('firebase/auth')",
  "async function f() { const module = await import(`module`); const load = module.createRequire(import.meta.url); load('firebase/auth'); }",
  "import module = require('node:module')",
  "export { createRequire as factory } from 'node:module'",
  "export * from 'node:module'",
  "export * as module from 'module'",
  "export { default as module } from 'node:module'",
]) {
  expectOneViolation(`Boundary syntax self-test failed: ${text}`, () =>
    checkSource(resolve(authn, 'domain/example.ts'), text),
  );
}
expectOneViolation('Host module re-export self-test failed', () =>
  checkSource(resolve(root, 'apps/tankos/src/example.ts'), "export * from 'node:module'"),
);
expectOneViolation('Host import type self-test failed', () =>
  checkSource(resolve(root, 'apps/tankos/src/example.ts'), "type Store = import('@tankos/authn/internal').Store"),
);
violations.length = 0;
checkSource(resolve(authn, 'domain/example.ts'), "other('firebase/auth'); export { value };");
checkSource(resolve(authn, 'domain/example.ts'), "const createRequire = () => 1; createRequire();");
checkSource(resolve(authn, 'domain/example.ts'), "import { builtinModules } from 'node:module';");
checkSource(resolve(authn, 'domain/example.ts'), "import type { createRequire } from 'node:module';");
checkSource(resolve(authn, 'domain/example.ts'), "require('node:path'); import('node:path');");
checkSource(resolve(authn, 'domain/example.ts'), "export type { createRequire } from 'node:module'; export { builtinModules } from 'node:module';");
checkSource(resolve(authn, 'domain/example.ts'), "type Messages = typeof import('../ui/i18n/en').default; type Module = typeof import('node:module');");
if (violations.length !== 0) throw new Error('Boundary non-import syntax self-test failed');

for (const file of [...await files(authn), ...await files(resolve(root, 'apps/tankos/src'))]) {
  checkSource(file, await readFile(file, 'utf8'));
}

if (violations.length) {
  console.error(violations.join('\n'));
  process.exitCode = 1;
} else {
  console.log('Authn core/provider and host public-entry import boundaries passed.');
}
