// Proves de les condicions de desplegament (openspec: desplegament).
// S'executen amb: node --test .github/scripts/desplegament.test.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { comprovaBranca, comprovaEntorn, esVigent } from './desplegament.mjs';

const resposta = (status, body) => async () => new Response(JSON.stringify(body), { status });
const consulta = (fetchFals) => comprovaEntorn({ entorn: 'supabase', repositori: 'a/b', token: 't', fetch: fetchFals });
const aprovadors = (reviewers) => ({ protection_rules: [{ type: 'branch_policy' }, { type: 'required_reviewers', reviewers }] });

test('un entorn amb aprovadors és vàlid', async () => {
  await consulta(resposta(200, aprovadors([{ type: 'User' }])));
});

test('un entorn que no existeix atura el desplegament i diu quin és', async () => {
  await assert.rejects(consulta(resposta(404, {})), /«supabase»/);
});

test('un entorn sense aprovadors atura el desplegament', async () => {
  await assert.rejects(consulta(resposta(200, { protection_rules: [] })), /«supabase»/);
  await assert.rejects(consulta(resposta(200, { protection_rules: [{ type: 'branch_policy' }] })), /«supabase»/);
  await assert.rejects(consulta(resposta(200, aprovadors([]))), /«supabase»/);
  await assert.rejects(consulta(resposta(200, {})), /«supabase»/);
});

test('si no es pot consultar l’entorn, el desplegament s’atura', async () => {
  await assert.rejects(consulta(resposta(403, {})), /403/);
  await assert.rejects(consulta(async () => { throw new TypeError('xarxa'); }));
});

test('només es desplega des de main', () => {
  comprovaBranca('refs/heads/main');
  for (const ref of ['refs/heads/prova', 'refs/tags/main', undefined]) assert.throws(() => comprovaBranca(ref), /main/);
});

/** Crea un origen amb un commit, i un clon superficial d'aquell commit, com fa actions/checkout. */
function repositori(t) {
  const arrel = mkdtempSync(join(tmpdir(), 'desplegament-'));
  t.after(() => rmSync(arrel, { recursive: true, force: true, maxRetries: 5 }));
  const origen = join(arrel, 'origen');
  const clon = join(arrel, 'clon');
  const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=p', '-c', 'user.email=p@exemple.cat', ...args], { cwd, stdio: 'pipe' });
  const puja = (fitxer, text) => {
    mkdirSync(dirname(join(origen, fitxer)), { recursive: true });
    writeFileSync(join(origen, fitxer), text);
    git(origen, 'add', '.');
    git(origen, 'commit', '-qm', fitxer);
  };
  git(arrel, 'init', '-qb', 'main', origen);
  puja('apps/api/src/a.ts', '1');
  git(arrel, 'clone', '-q', '--depth=1', `file://${origen.replaceAll('\\', '/')}`, clon);
  return { clon, puja };
}
const RUTES = ['apps/api/**', 'pnpm-lock.yaml'];

test('el commit més nou de main és vigent', (t) => {
  const { clon } = repositori(t);
  assert.equal(esVigent(RUTES, clon), true);
});

test('un canvi posterior del que es desplega deixa antic el pendent', (t) => {
  const { clon, puja } = repositori(t);
  puja('apps/api/src/b/c.ts', '2');
  assert.equal(esVigent(RUTES, clon), false);
});

test('un canvi posterior només de documentació no el deixa antic', (t) => {
  const { clon, puja } = repositori(t);
  puja('docs/a.md', '2');
  assert.equal(esVigent(RUTES, clon), true);
});

test('si no es pot consultar main, el desplegament s’atura', (t) => {
  const { clon } = repositori(t);
  execFileSync('git', ['remote', 'set-url', 'origin', 'file:///no-existeix'], { cwd: clon });
  assert.throws(() => esVigent(RUTES, clon));
});

// Ordre de les etapes. Es llegeix el YAML per sagnat per no afegir cap dependència.
const workflow = (nom) => readFileSync(new URL(`../workflows/${nom}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
function tasques(nom) {
  const [, cos] = workflow(nom).split(/^jobs:\n/m);
  return new Map(cos.split(/^(?= {2}[\w-]+:\n)/m).filter((b) => /^ {2}[\w-]+:\n/.test(b)).map((b) => [b.match(/^ {2}([\w-]+):/)[1], b]));
}
const necessita = (bloc) => bloc.match(/^ {4}needs: \[?([\w, -]+)\]?$/m)?.[1].split(/,\s*/) ?? [];
function etapesPrevies(mapa, nom) {
  const previes = necessita(mapa.get(nom));
  return new Set(previes.flatMap((p) => [p, ...etapesPrevies(mapa, p)]));
}

for (const [fitxer, final, entorn, publica] of [
  ['supabase.yml', 'desplega', 'supabase', 'node apps/api/dist/db/migrate.js'],
  ['backoffice-pages.yml', 'deploy', 'github-pages', 'uses: actions/deploy-pages'],
]) {
  test(`${fitxer}: res no es publica sense proves, comprovacions i aprovació`, () => {
    const mapa = tasques(fitxer);
    const previes = etapesPrevies(mapa, final);
    assert.ok(previes.has('proves') && previes.has('comprovacions'));
    assert.match(mapa.get('proves'), /^ {4}uses: \.\/\.github\/workflows\/ci\.yml$/m);
    assert.deepEqual(necessita(mapa.get('comprovacions')), ['proves']);
    assert.match(mapa.get('comprovacions'), new RegExp(`desplegament\\.mjs entorn ${entorn}$`, 'm'));

    // La tasca que demana aprovació ve després de les comprovacions.
    const ambEntorn = [...mapa].filter(([, b]) => /^ {4}environment:/m.test(b)).map(([n]) => n);
    assert.equal(ambEntorn.length, 1);
    assert.ok(ambEntorn[0] === final || previes.has(ambEntorn[0]));
    assert.ok(etapesPrevies(mapa, ambEntorn[0]).has('comprovacions'));
    assert.match(mapa.get(ambEntorn[0]), new RegExp(`^ {4}environment:(?: ${entorn}$|\\n {6}name: ${entorn}$)`, 'm'));

    // I torna a comprovar l'entorn com a primer pas, perquè en repetir-la no es repeteixen les comprovacions.
    const protegida = mapa.get(ambEntorn[0]).split(/^ {6}- /m);
    assert.match(protegida[1], /^uses: actions\/checkout@/);
    assert.match(protegida[2], new RegExp(`GITHUB_TOKEN: .*\\n {8}run: .*desplegament\\.mjs entorn ${entorn}$`, 'm'));

    // Cap tasca no s'executa si n'ha fallat una d'anterior, i només l'última publica.
    assert.doesNotMatch(workflow(fitxer), /always\(\)|failure\(\)|cancelled\(\)|continue-on-error/);
    for (const [nom, bloc] of mapa) assert.equal(bloc.includes(publica), nom === final, nom);

    // La versió es comprova just abans de publicar: mentre es compila, main pot canviar.
    const passos = mapa.get(final).split(/^ {6}- /m);
    const publicacio = passos.findIndex((p) => p.includes(publica));
    assert.match(passos[publicacio - 1], /desplegament\.mjs vigent/);
  });

  test(`${fitxer}: la versió es compara amb els mateixos fitxers que activen el desplegament`, () => {
    const text = workflow(fitxer);
    const activadors = [...text.match(/^ {4}paths:\n((?: {6}- .*\n)+)/m)[1].matchAll(/"(.+)"/g)].map((m) => m[1]);
    // La configuració de l'arrel també canvia el que es compila.
    for (const ruta of ['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'tsconfig.base.json', `.github/workflows/${fitxer}`]) {
      assert.ok(activadors.includes(ruta), ruta);
    }
    for (const [, rutes] of text.matchAll(/desplegament\.mjs vigent (.+)$/gm)) {
      assert.deepEqual([...rutes.matchAll(/"(.+?)"/g)].map((m) => m[1]), activadors);
    }
  });
}

// GitHub només guarda una tasca en espera per grup: una d'antiga hi desplaçaria la vigent.
test('supabase.yml: un desplegament antic es descarta abans d’entrar a la cua', () => {
  const mapa = tasques('supabase.yml');
  assert.match(mapa.get('aprovacio'), /desplegament\.mjs vigent/);
  assert.doesNotMatch(mapa.get('aprovacio'), /concurrency:/);
  assert.match(mapa.get('desplega'), /^ {4}concurrency:/m);
});

// «Re-run failed jobs» no repeteix les tasques que ja havien acabat bé, com l'aprovació.
test('supabase.yml: repetir només el desplegament no reaprofita l’aprovació', () => {
  const mapa = tasques('supabase.yml');
  assert.match(mapa.get('aprovacio'), /^ {4}outputs:\n {6}intent: \$\{\{ steps\.aprovat\.outputs\.intent \}\}$/m);
  assert.match(mapa.get('aprovacio'), /- id: aprovat\n {8}run: echo "intent=\$GITHUB_RUN_ATTEMPT" >> "\$GITHUB_OUTPUT"/);
  // A la condició de la tasca i no en un pas: així no arriba a entrar a la cua, d'on trauria la vigent.
  assert.match(mapa.get('desplega'), /^ {4}if: needs\.aprovacio\.outputs\.intent == github\.run_attempt$/m);
});

test('només la tasca que publica el backoffice té permís per publicar', () => {
  const [capcalera] = workflow('backoffice-pages.yml').split(/^jobs:\n/m);
  assert.match(capcalera, /^permissions:\n {2}contents: read\n {2}actions: read\n\n/m);
  for (const [nom, bloc] of tasques('backoffice-pages.yml')) {
    assert.equal(/: write$/m.test(bloc), nom === 'deploy', nom);
  }
});

test('supabase.yml: l’aprovació no consta a GitHub com un desplegament fet', () => {
  assert.match(tasques('supabase.yml').get('aprovacio'), /^ {4}environment:\n {6}name: supabase\n {6}deployment: false$/m);
});

test('cap execució no en cancel·la una altra', () => {
  for (const fitxer of ['supabase.yml', 'backoffice-pages.yml']) {
    assert.doesNotMatch(workflow(fitxer), /^concurrency:|cancel-in-progress: true/m);
  }
});

test('backoffice-pages.yml: el que s’ha compilat es conserva tant com pot durar l’aprovació (30 dies)', () => {
  assert.match(tasques('backoffice-pages.yml').get('build'), /upload-pages-artifact@v\d+\n {8}with:\n(?: {10}.*\n)* {10}retention-days: 30\n/);
});

test('ci.yml es pot cridar des dels desplegaments', () => {
  assert.match(workflow('ci.yml'), /^ {2}workflow_call:$/m);
});
