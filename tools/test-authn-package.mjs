import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { getPackedFilename } from './authn-pack-result.mjs';

const root = process.cwd();
const temporary = await mkdtemp(resolve(tmpdir(), 'tankos-authn-consumer-'));
try {
  const env = { ...process.env };
  delete env.NODE_PATH;
  delete env.NODE_OPTIONS;
  const packed = JSON.parse(execFileSync('npm', [
    'pack', '--json', '--ignore-scripts', '--pack-destination', temporary,
  ], { cwd: resolve(root, 'dist/libs/authn-distribution'), encoding: 'utf8', env }));
  const filename = getPackedFilename(packed);
  await writeFile(resolve(temporary, 'package.json'), JSON.stringify({ private: true, type: 'module' }));
  execFileSync('npm', [
    'install', '--ignore-scripts', '--no-audit', '--no-fund', '--strict-peer-deps',
    resolve(temporary, filename), '@angular/compiler@^22.2.0',
  ], { cwd: temporary, stdio: 'inherit', env });
  const manifest = JSON.parse(await readFile(resolve(temporary, 'node_modules/@tankos/authn/package.json'), 'utf8'));
  for (const dependency of ['@angular/core', '@angular/forms', '@ngrx/signals', '@ngx-translate/core', 'firebase', 'rxjs', 'zod']) {
    if (!manifest.peerDependencies?.[dependency] && !manifest.dependencies?.[dependency]) {
      throw new Error(`Missing direct dependency declaration: ${dependency}`);
    }
  }
  const contract = await readFile(resolve(root, 'tools/authn-package-types.ts'), 'utf8');
  const contractPath = resolve(temporary, 'consumer-types.ts');
  await writeFile(contractPath, contract);
  for (const options of [
    ['--skipLibCheck', '--module', 'esnext', '--moduleResolution', 'bundler'],
    ['--module', 'nodenext', '--moduleResolution', 'nodenext'],
  ]) {
    execFileSync(process.execPath, [
      resolve(root, 'node_modules/typescript/bin/tsc'), '--noEmit',
      ...options, '--target', 'es2022', contractPath,
    ], { cwd: temporary, stdio: 'inherit', env });
  }
  const source = await readFile(resolve(root, 'tools/authn-package-consumer.mjs'), 'utf8');
  const output = resolve(temporary, 'consumer.mjs');
  const result = await build({
    stdin: { contents: source, resolveDir: temporary, sourcefile: 'consumer-entry.mjs' },
    outfile: output,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node26',
    // Bundle the installed package; its dependencies are resolved by Node
    // from the independent consumer's node_modules at runtime.
    external: ['node:*'],
    tsconfigRaw: { compilerOptions: {} },
    metafile: true,
    plugins: [{
      name: 'bundle-authn',
      setup(plugin) {
        plugin.onResolve({ filter: /^[^./]/ }, (args) =>
          args.path === '@tankos/authn' || args.path.startsWith('@tankos/authn/')
            ? undefined
            : { path: args.path, external: true });
      },
    }],
  });
  if (!Object.keys(result.metafile.inputs).some((path) => path.includes('node_modules/@tankos/authn/'))) {
    throw new Error('Consumer did not bundle the installed authn package');
  }
  execFileSync(process.execPath, [output], { cwd: temporary, stdio: 'inherit', env });
  const identityCheck = resolve(temporary, 'error-identity.mjs');
  await writeFile(identityCheck, `
    import '@angular/compiler';
    import { strict as assert } from 'node:assert';
    import { readdir } from 'node:fs/promises';
    import { AuthnError } from '@tankos/authn';
    const directory = new URL('.', import.meta.resolve('@tankos/authn/firebase'));
    const chunks = (await readdir(directory)).filter(name =>
      /^tankos-authn-firebase-firebase-authn\\.adapter-.*\\.mjs$/.test(name));
    assert.equal(chunks.length, 1, 'Expected one packaged lazy Firebase adapter');
    const { createFirebaseAuthnAdapter } = await import(new URL(chunks[0], directory));
    const adapter = await createFirebaseAuthnAdapter({ currentUser: null });
    await assert.rejects(adapter.deleteAccount({ currentPassword: 'test' }),
      error => error instanceof AuthnError && error.code === 'not-authenticated');
  `);
  execFileSync(process.execPath, [identityCheck], { cwd: temporary, stdio: 'inherit', env });
  const translationCheck = resolve(temporary, 'translation-loader.mjs');
  await writeFile(translationCheck, `
    import '@angular/compiler';
    import { strict as assert } from 'node:assert';
    import { createEnvironmentInjector, Injector } from '@angular/core';
    import { provideTranslateService, TranslateLoader } from '@ngx-translate/core';
    import { provideAuthnTranslations } from '@tankos/authn/ui';
    import { firstValueFrom } from 'rxjs';
    const root = createEnvironmentInjector([provideTranslateService()], Injector.NULL);
    const child = createEnvironmentInjector([
      provideAuthnTranslations({ es: { signIn: 'Acceder' } }),
    ], root);
    try {
      const loader = child.get(TranslateLoader);
      const en = await firstValueFrom(loader.getTranslation('en'));
      const es = await firstValueFrom(loader.getTranslation('es'));
      assert.equal(en.authn.signIn, 'Sign in');
      assert.equal(es.authn.signIn, 'Acceder');
      assert.equal(es.authn.password, 'Contraseña');
    } finally {
      child.destroy();
      root.destroy();
    }
  `);
  execFileSync(process.execPath, [translationCheck], { cwd: temporary, stdio: 'inherit', env });
  console.log('Installed and consumed the packed authn package outside the workspace.');
} finally {
  await rm(temporary, { recursive: true, force: true });
}
