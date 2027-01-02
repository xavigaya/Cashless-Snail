// Empaqueta les proves amb substituts dels mòduls natius i les executa amb Node (no cal cap mòbil).
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = dirname(fileURLToPath(import.meta.url));
const out = mkdtempSync(join(tmpdir(), 'cashless-tpv-'));
try {
  await build({
    entryPoints: readdirSync(here).filter((f) => f.endsWith('.test.ts')).map((f) => join(here, f)),
    outdir: out,
    outExtension: { '.js': '.cjs' },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    alias: {
      'react-native': join(here, 'stubs/react-native.ts'),
      'react-native-nfc-manager': join(here, 'stubs/nfc-manager.ts'),
      'expo-crypto': join(here, 'stubs/expo-crypto.ts'),
      'expo-secure-store': join(here, 'stubs/expo-secure-store.ts'),
      '@react-native-async-storage/async-storage': join(here, 'stubs/async-storage.ts'),
    },
    logLevel: 'error',
  });
  const files = readdirSync(out).map((f) => join(out, f));
  process.exitCode = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit' }).status ?? 1;
} finally {
  rmSync(out, { recursive: true, force: true });
}
