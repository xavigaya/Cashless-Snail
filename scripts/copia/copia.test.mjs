// Còpia i restauració amb bases de dades reals i temporals. Cal PostgreSQL (initdb, pg_dump…): vegeu carpetaEines.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { compara, comprova, copia, desxifra, empremta, desaSenseSubstituir, llegeixCadena, restaura, rebutjaRepositori, sql, servidorTemporal, xifra } from './copia.mjs';

const ARREL = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CLAU = 'una clau de proves prou llarga';
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
let servidor;
let origen;
let bona;

before(async () => {
  servidor = await servidorTemporal();
  // Els mateixos rols públics que Supabase, amb els permisos per defecte oberts.
  await sql(servidor.connexio, `CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE supabase_admin;`);
  origen = await servidor.crea('origen');
  const migracions = join(ARREL, 'apps/api/migrations');
  for (const f of readdirSync(migracions).filter((x) => x.endsWith('.sql')).sort()) await sql(origen, readFileSync(join(migracions, f), 'utf8'));
  await sql(origen, `
    INSERT INTO organizations (id, name, tax_regime) VALUES ('${id(1)}', 'Comissió de Festes «L’Olla» 🎉', 'association');
    INSERT INTO events (id, organization_id, name, slug, starts_at, ends_at) VALUES ('${id(2)}', '${id(1)}', 'Prova', 'prova', now(), now() + interval '1 day');
    INSERT INTO wristbands (id, code) VALUES ('${id(3)}', 'AAAAABBBBB');
    INSERT INTO wallets (id, wristband_id, organization_id, paid_cents) VALUES ('${id(4)}', '${id(3)}', '${id(1)}', 800);
    INSERT INTO movements (id, event_id, organization_id, wallet_id, wristband_id, type, payment_method, amount_cents, paid_delta_cents, request_hash) VALUES
      ('${id(5)}', '${id(2)}', '${id(1)}', '${id(4)}', '${id(3)}', 'topup', 'cash', 1000, 1000, 'a'),
      ('${id(6)}', '${id(2)}', '${id(1)}', '${id(4)}', '${id(3)}', 'sale', 'wallet', 200, -200, 'b');
    INSERT INTO audit_log (actor_type, action) VALUES ('system', 'prova');`);
  bona = await copia(origen, CLAU);
});
after(() => servidor?.atura());

test('una còpia es restaura igual que l’original, i no conté res llegible', async () => {
  assert.equal(bona.includes(Buffer.from('Comissió')), false);
  const resultat = await comprova(bona, CLAU);
  assert.deepEqual(resultat.diferencies, []);
  assert.equal(resultat.correcta, true);
  assert.equal(resultat.moviments, 2);
  assert.equal(resultat.saldosQueNoQuadren, 0);
});

test('detecta una fila canviada, una taula buida i una taula que falta', async () => {
  const original = await empremta(origen);
  const copiaDe = () => structuredClone(original);
  assert.deepEqual(compara(original, copiaDe()), []);
  const canviada = copiaDe();
  canviada.taules.movements.resum = 'x';
  assert.match(compara(original, canviada).join(), /movements/);
  const buida = copiaDe();
  buida.taules.wallets.files = 0;
  assert.match(compara(original, buida).join(), /wallets/);
  const falta = copiaDe();
  delete falta.taules.events;
  assert.match(compara(original, falta).join(), /events/);
  const oberta = copiaDe();
  oberta.taules.admin_users.protegida = false;
  assert.match(compara(original, oberta).join(), /admin_users/);
  const sense = copiaDe();
  sense.disparadors = [];
  assert.notDeepEqual(compara(original, sense), []);
});

test('l’empremta canvia amb una sola dada diferent', async () => {
  const abans = await empremta(origen);
  await sql(origen, `UPDATE wristbands SET code = 'AAAAABBBBC'`);
  const despres = await empremta(origen);
  await sql(origen, `UPDATE wristbands SET code = 'AAAAABBBBB'`);
  assert.deepEqual(Object.keys(abans.taules).filter((t) => abans.taules[t].resum !== despres.taules[t].resum), ['wristbands']);
});

test('avisa si un saldo no és la suma dels seus moviments', async () => {
  const dolenta = await servidor.crea('dolenta', 'origen');
  await sql(dolenta, `UPDATE wallets SET paid_cents = 900`);
  const fitxer = await copia(dolenta, CLAU);
  const resultat = await comprova(fitxer, CLAU, { servidor });
  assert.equal(resultat.saldosQueNoQuadren, 1);
  assert.equal(resultat.correcta, false);
  // No es restaura si no es demana expressament, i la base de dades nova queda buida per a una còpia bona.
  const nova = await servidor.crea('incoherent');
  await assert.rejects(restaura(fitxer, CLAU, nova, { servidor }), /No s’ha restaurat res/);
  assert.equal(await sql(nova, `SELECT count(*) FROM pg_tables WHERE schemaname = 'public'`), '0');
  const forcada = await restaura(fitxer, CLAU, nova, { acceptaSaldos: true, servidor });
  assert.deepEqual([forcada.diferencies, forcada.saldosQueNoQuadren], [[], 1]);
});

test('no dona per bona una còpia on els moviments es poden modificar, encara que l’original ja fos així', async () => {
  const oberta = await servidor.crea('modificable', 'origen');
  await sql(oberta, `ALTER TABLE movements DISABLE TRIGGER movements_no_update`);
  const resultat = await comprova(await copia(oberta, CLAU), CLAU, { servidor });
  assert.match(resultat.diferencies.join(), /es poden modificar/);
  assert.equal(resultat.correcta, false);
  // El disparador hi és i està actiu, però ja no impedeix res.
  for (const cos of ['BEGIN RETURN coalesce(NEW, OLD); END', `BEGIN IF TG_OP = 'DELETE' THEN RETURN OLD; END IF; RAISE EXCEPTION 'immutable'; END`]) {
    await sql(oberta, `ALTER TABLE movements ENABLE TRIGGER movements_no_update; CREATE OR REPLACE FUNCTION movements_immutable() RETURNS trigger LANGUAGE plpgsql AS $f$ ${cos} $f$;`);
    assert.match((await comprova(await copia(oberta, CLAU), CLAU, { servidor })).diferencies.join(), /es poden modificar/, cos);
  }
});

test('si a l’original li faltava la seguretat per files, la restauració la hi posa', async () => {
  const sense = await servidor.crea('sense_rls', 'origen');
  await sql(sense, `ALTER TABLE products DISABLE ROW LEVEL SECURITY`);
  const fitxer = await copia(sense, CLAU);
  const nova = await servidor.crea('amb_rls');
  assert.equal((await restaura(fitxer, CLAU, nova, { servidor })).correcta, true);
  assert.equal(await sql(nova, `SELECT count(*) FROM pg_tables WHERE schemaname = 'public' AND NOT rowsecurity`), '0');
});

test('un error de la base de dades no ensenya les dades de la fila', async () => {
  const error = await sql(origen, `INSERT INTO wristbands (id, code, status) VALUES ('${id(9)}', 'DADAPRIVADA', 'res')`).catch((e) => e);
  assert.match(error.message, /check constraint/);
  assert.doesNotMatch(error.message, /DADAPRIVADA/);
});

test('les variables de PostgreSQL de l’ordinador no desvien la connexió', async () => {
  Object.assign(process.env, { PGHOSTADDR: '203.0.113.1', PGSERVICE: 'un-altre', PGOPTIONS: '-c search_path=res' });
  try {
    assert.equal(await sql(origen, 'SELECT current_database()'), 'origen');
  } finally {
    for (const v of ['PGHOSTADDR', 'PGSERVICE', 'PGOPTIONS']) delete process.env[v];
  }
});

test('una venda feta durant la còpia no hi entra a mitges', async () => {
  const viva = await servidor.crea('viva', 'origen');
  const fitxer = await copia(viva, CLAU, {
    abansDeBolcar: () =>
      sql(viva, `INSERT INTO movements (id, event_id, organization_id, type, payment_method, amount_cents, request_hash) VALUES ('${id(7)}', '${id(2)}', '${id(1)}', 'sale', 'wallet', 200, 'c')`),
  });
  assert.equal((await empremta(viva)).taules.movements.files, 3);
  const resultat = await comprova(fitxer, CLAU, { servidor });
  assert.equal(resultat.moviments, 2);
  assert.equal(resultat.correcta, true);
});

test('un comptador que avança durant la còpia no la invalida, i un d’endarrerit sí', async () => {
  const viva = await servidor.crea('comptadors', 'origen');
  // Els comptadors no formen part de la instantània: una venda simultània els mou.
  const bona = await copia(viva, CLAU, { despresDeBolcar: () => sql(viva, `INSERT INTO audit_log (actor_type, action) VALUES ('system', 'simultània')`) });
  assert.equal((await comprova(bona, CLAU, { servidor })).correcta, true);
  await sql(viva, `SELECT setval('audit_log_id_seq', 1, true)`);
  const resultat = await comprova(await copia(viva, CLAU), CLAU, { servidor });
  assert.match(resultat.diferencies.join(), /audit_log_id_seq/);
  assert.equal(resultat.correcta, false);
});

test('amb una altra clau o el fitxer alterat no s’obre', () => {
  const dades = Buffer.from('dades');
  const xifrat = xifra(dades, CLAU);
  assert.deepEqual(desxifra(xifrat, CLAU), dades);
  assert.throws(() => desxifra(xifrat, 'una altra clau ben llarga'), /clau no és correcta o el fitxer està malmès/);
  for (const posicio of [0, 10, 30, 40, xifrat.length - 1]) {
    const alterat = Buffer.from(xifrat);
    alterat[posicio] ^= 1;
    assert.throws(() => desxifra(alterat, CLAU), Error, String(posicio));
  }
  assert.throws(() => desxifra(xifrat.subarray(0, 20), CLAU), /no és una còpia/);
  assert.notDeepEqual(xifra(dades, CLAU), xifrat);
});

test('restaura en una base de dades nova, i hi manté les proteccions', async () => {
  const nova = await servidor.crea('nova');
  // Com a Supabase: els objectes nous neixen oberts als rols públics.
  await sql(nova, `GRANT USAGE ON SCHEMA public TO anon, authenticated; ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated; ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated;
    GRANT USAGE, CREATE ON SCHEMA public TO supabase_admin; ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;`);
  const resultat = await restaura(bona, CLAU, nova, { servidor });
  assert.equal(resultat.correcta, true);
  assert.equal(await sql(nova, `SELECT count(*) FROM pg_tables WHERE schemaname = 'public' AND NOT rowsecurity`), '0');
  assert.equal(await sql(nova, `SELECT count(*) FROM information_schema.role_table_grants WHERE grantee IN ('anon', 'authenticated', 'PUBLIC') AND table_schema = 'public'`), '0');
  assert.equal(await sql(nova, `SELECT has_function_privilege('anon', 'public.movements_immutable()', 'EXECUTE')`), 'f');
  // També les funcions que es creïn més endavant.
  await sql(nova, `CREATE FUNCTION public.futura() RETURNS int LANGUAGE sql AS 'SELECT 1'`);
  assert.equal(await sql(nova, `SELECT has_function_privilege('anon', 'public.futura()', 'EXECUTE')`), 'f');
  await sql(nova, `SET ROLE supabase_admin; CREATE TABLE public.interna (a int)`);
  assert.equal(await sql(nova, `SELECT has_table_privilege('anon', 'public.interna', 'SELECT')`), 'f');
  await assert.rejects(sql(nova, `DELETE FROM movements`), /immutables/);
  // Les seqüències continuen on eren: un registre nou no xoca amb els antics.
  await sql(nova, `INSERT INTO audit_log (actor_type, action) VALUES ('system', 'nova')`);
});

test('no restaura mai sobre una base de dades que ja té taules', async () => {
  const abans = await empremta(origen);
  await assert.rejects(restaura(bona, CLAU, origen, { servidor }), /ja té taules/);
  assert.deepEqual(await empremta(origen), abans);
});

test('una restauració que falla no deixa res a mitges', async () => {
  const nova = await servidor.crea('fallida');
  await sql(nova, `CREATE FUNCTION public.movements_immutable() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN RETURN NULL; END'`);
  await assert.rejects(restaura(bona, CLAU, nova, { servidor }));
  assert.equal(await sql(nova, `SELECT count(*) FROM pg_tables WHERE schemaname = 'public'`), '0');
});

test('si no es pot tancar l’accés públic, no queda cap taula restaurada', async () => {
  const nova = await servidor.crea('oberta');
  await sql(nova, `CREATE SCHEMA control; CREATE FUNCTION control.falla() RETURNS event_trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'tall simulat'; END $$;
    CREATE EVENT TRIGGER talla ON ddl_command_start WHEN TAG IN ('REVOKE') EXECUTE FUNCTION control.falla();`);
  await assert.rejects(restaura(bona, CLAU, nova, { servidor }), /tall simulat/);
  assert.equal(await sql(nova, `SELECT count(*) FROM pg_tables WHERE schemaname = 'public'`), '0');
  await sql(nova, `DROP EVENT TRIGGER talla`);
  assert.equal((await restaura(bona, CLAU, nova, { servidor })).correcta, true);
});

test('no substitueix mai una còpia anterior', () => {
  const dir = mkdtempSync(join(tmpdir(), 'copia-'));
  try {
    writeFileSync(join(dir, 'a'), 'nova');
    writeFileSync(join(dir, 'b'), 'antiga');
    assert.throws(() => desaSenseSubstituir(join(dir, 'a'), join(dir, 'b')), /Ja existeix/);
    assert.equal(readFileSync(join(dir, 'b'), 'utf8'), 'antiga');
    // Si el disc o l'USB desa malament el fitxer, no en queda cap que sembli bo.
    assert.throws(() => desaSenseSubstituir(join(dir, 'a'), join(dir, 'c'), (_, a) => writeFileSync(a, 'nov')), /no és igual/);
    assert.deepEqual(readdirSync(dir).sort(), ['a', 'b']);
    desaSenseSubstituir(join(dir, 'a'), join(dir, 'c'));
    assert.equal(readFileSync(join(dir, 'c'), 'utf8'), 'nova');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// A Windows, Node no pot enviar aquests senyals a un altre procés: es prova a la CI.
test('si s’interromp, no deixa el servidor engegat ni les dades al disc', { skip: process.platform === 'win32' }, async () => {
  for (const senyal of ['SIGTERM', 'SIGHUP', 'SIGINT']) {
    const codi = `import { netejaEnInterrompre, servidorTemporal } from ${JSON.stringify(pathToFileURL(join(ARREL, 'scripts/copia/copia.mjs')).href)};
      netejaEnInterrompre(); const s = await servidorTemporal(); console.log(s.dir); setInterval(() => {}, 1000);`;
    const fill = spawn(process.execPath, ['--input-type=module', '-e', codi], { stdio: ['ignore', 'pipe', 'inherit'] });
    const dir = String(await new Promise((r) => fill.stdout.once('data', r))).trim();
    const pid = Number(readFileSync(join(dir, 'dades', 'postmaster.pid'), 'utf8').split('\n')[0]);
    fill.kill(senyal);
    await new Promise((r) => fill.once('close', r));
    assert.equal(existsSync(dir), false, senyal);
    assert.throws(() => process.kill(pid, 0), /ESRCH/, senyal);
  }
});

test('llegeix la cadena de Supabase sense quedar-se la contrasenya', () => {
  const esperat = { host: 'aws-1-eu-central-1.pooler.supabase.com', port: '5432', usuari: 'postgres.abc', base: 'postgres' };
  for (const c of ['[YOUR-PASSWORD]', 'p@ss:w/rd', 'simple']) {
    assert.deepEqual(llegeixCadena(` postgresql://postgres.abc:${c}@aws-1-eu-central-1.pooler.supabase.com:5432/postgres `), esperat);
  }
  assert.throws(() => llegeixCadena('postgresql://postgres.abc:x@aws-1-eu-central-1.pooler.supabase.com:6543/postgres'), /Session pooler/);
  assert.throws(() => llegeixCadena('https://supabase.com'), /cadena/);
});

test('no desa còpies dins de cap repositori', () => {
  const dir = mkdtempSync(join(tmpdir(), 'copia-'));
  try {
    assert.doesNotThrow(() => rebutjaRepositori(join(dir, 'encara-no-existeix')));
    mkdirSync(join(dir, '.git'));
    assert.throws(() => rebutjaRepositori(join(dir, 'a', 'b')), /repositori/);
    assert.throws(() => rebutjaRepositori(ARREL), /repositori/);
    // Un enllaç de fora que porta a dins del repositori.
    const fora = mkdtempSync(join(tmpdir(), 'copia-'));
    mkdirSync(join(dir, 'dins'));
    symlinkSync(join(dir, 'dins'), join(fora, 'enllac'), 'junction');
    assert.throws(() => rebutjaRepositori(join(fora, 'enllac', 'nova')), /repositori/);
    rmSync(join(fora, 'enllac'));
    rmSync(fora, { recursive: true, force: true });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('el repositori no conté cap còpia', () => {
  const fitxers = execFileSync('git', ['ls-files', '-z'], { cwd: ARREL, encoding: 'utf8' }).split('\0'); // -z: noms amb accents, sense cometes
  assert.ok(fitxers.length > 50);
  assert.deepEqual(fitxers.filter((f) => /\.(copia|dump|backup|bak|pgdump|sql\.gz)$/i.test(f)), []);
});
