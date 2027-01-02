/**
 * Còpia, comprovació i restauració de la base de dades (vegeu docs/supabase.md).
 *
 *   node scripts/copia/copia.mjs fes [--carpeta <carpeta>] [--segona <carpeta>]
 *   node scripts/copia/copia.mjs comprova <fitxer>
 *   node scripts/copia/copia.mjs restaura <fitxer> [--accepta-saldos]
 *
 * Les dades només surten de la base de dades xifrades. Per comprovar una còpia es restaura en un PostgreSQL
 * temporal d'aquest ordinador, que s'esborra en acabar.
 */
import { spawn, spawnSync } from 'node:child_process';
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { appendFileSync, constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { devNull, homedir, tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ARREL = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CARPETA = join(homedir(), 'Cashless-copies');
const CLAU_MINIMA = 12;

// --- Eines de PostgreSQL -------------------------------------------------------------------------

const exe = (nom) => (process.platform === 'win32' ? `${nom}.exe` : nom);

function carpetaEines() {
  const candidates = [process.env.COPIA_PG_BIN, process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'cashless-eines', 'postgresql-17', 'bin')];
  const trobada = candidates.find((c) => c && existsSync(join(c, exe('pg_dump'))));
  if (!trobada) throw new Error('No trobo PostgreSQL. Instal·la’l com diu docs/supabase.md, o indica’n la carpeta «bin» a COPIA_PG_BIN.');
  return trobada;
}

/** La contrasenya va per l'entorn del procés: a la línia d'ordres la podria veure qualsevol programa. */
function entorn(connexio) {
  const local = connexio.host === '127.0.0.1';
  return {
    // Una PGHOSTADDR o una PGSERVICE de l'ordinador podria portar la connexió a un altre servidor.
    ...Object.fromEntries(Object.entries(process.env).filter(([nom]) => !/^PG/i.test(nom))),
    PGHOST: connexio.host,
    PGPORT: String(connexio.port),
    PGUSER: connexio.usuari,
    PGDATABASE: connexio.base,
    PGPASSWORD: connexio.contrasenya,
    PGSSLMODE: local ? 'disable' : 'require',
    PGCONNECT_TIMEOUT: '20',
    PGCLIENTENCODING: 'UTF8',
    PGTZ: 'UTC',
    LC_MESSAGES: 'C',
  };
}

function engega(nom, args, connexio) {
  const proces = spawn(join(carpetaEines(), exe(nom)), args, { env: connexio ? entorn(connexio) : process.env, windowsHide: true });
  const sortida = [];
  let errors = '';
  proces.stdout.on('data', (d) => sortida.push(d));
  proces.stderr.on('data', (d) => (errors += d));
  // Si el programa acaba abans de llegir-ho tot, l'error que importa és el seu codi de sortida.
  proces.stdin.on('error', () => undefined);
  const final = new Promise((resol, rebutja) => {
    proces.on('error', rebutja);
    proces.on('close', (codi) => (codi === 0 ? resol(Buffer.concat(sortida)) : rebutja(new Error(`${nom}: ${errors.trim() || `ha acabat amb el codi ${codi}`}`))));
  });
  final.catch(() => undefined);
  return { proces, sortida, final };
}

function executa(nom, args, connexio, entrada) {
  const { proces, final } = engega(nom, args, connexio);
  proces.stdin.end(entrada);
  return final;
}

// Errors curts: el context podria ensenyar en pantalla files amb dades personals.
const PSQL = ['-X', '-A', '-t', '-q', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=terse', '-v', 'SHOW_CONTEXT=never', '-f', '-'];

export async function sql(connexio, text) {
  return (await executa('psql', PSQL, connexio, text)).toString('utf8').trim();
}

// --- Comparació ----------------------------------------------------------------------------------

const PREPARA = `SET TimeZone = 'UTC'; SET DateStyle = 'ISO, YMD'; SET IntervalStyle = 'postgres'; SET bytea_output = 'hex';\n`;

/** Resum del contingut de cada taula i de les proteccions. Una sola dada diferent canvia el resum de la taula. */
const EMPREMTA = `
SELECT 'SELECT json_build_object(''taules'', (SELECT json_object_agg(n, json_build_object(''files'', c, ''resum'', h, ''protegida'', p)) FROM ('
  || string_agg(format(
    'SELECT %L n, count(*) c, md5(coalesce(string_agg(md5(t::text), '''' ORDER BY md5(t::text) COLLATE "C"), '''')) h, %L::boolean p FROM public.%I t',
    tablename, rowsecurity, tablename), ' UNION ALL ')
  || ') x), ''disparadors'', (SELECT coalesce(json_agg(d ORDER BY d COLLATE "C"), ''[]'') FROM (SELECT tgrelid::regclass::text || ''.'' || tgname || ''.'' || tgenabled::text d FROM pg_trigger WHERE NOT tgisinternal AND tgrelid IN (SELECT oid FROM pg_class WHERE relnamespace = ''public''::regnamespace)) y)'
  || ')'
FROM pg_tables WHERE schemaname = 'public'
\\gexec
`;

export async function empremta(connexio) {
  return JSON.parse(await sql(connexio, PREPARA + EMPREMTA));
}

/** Diferències entre dues empremtes, en paraules. Buit si són iguals. */
export function compara(original, restaurada) {
  const diferencies = [];
  for (const taula of new Set([...Object.keys(original.taules), ...Object.keys(restaurada.taules)])) {
    const [a, b] = [original.taules[taula], restaurada.taules[taula]];
    if (!a || !b) diferencies.push(`${taula}: ${a ? 'falta a la còpia' : 'no és a l’original'}`);
    else if (a.files !== b.files) diferencies.push(`${taula}: ${a.files} files a l’original i ${b.files} a la còpia`);
    else if (a.resum !== b.resum) diferencies.push(`${taula}: el contingut és diferent`);
    else if (a.protegida && !b.protegida) diferencies.push(`${taula}: ha perdut la seguretat per files`);
  }
  if (JSON.stringify(original.disparadors) !== JSON.stringify(restaurada.disparadors)) diferencies.push('proteccions dels moviments: són diferents');
  return diferencies;
}

const SALDOS = `
SELECT count(*) FROM wallets w LEFT JOIN (
  SELECT wallet_id, sum(paid_delta_cents) paid, sum(promo_delta_cents) promo, sum(deposit_delta_cents) deposit FROM movements GROUP BY 1
) m ON m.wallet_id = w.id
WHERE (w.paid_cents, w.promo_cents, w.deposit_cents) IS DISTINCT FROM (coalesce(m.paid, 0), coalesce(m.promo, 0), coalesce(m.deposit, 0))`;

/**
 * Comptadors que tornarien a donar un número ja usat. No es comparen amb l'original: PostgreSQL no els inclou
 * en la instantània, i una venda simultània els fa avançar.
 */
const COMPTADORS = `
SELECT format('SELECT %L WHERE (SELECT max(%I) FROM public.%I) > coalesce((SELECT last_value FROM pg_sequences WHERE schemaname = ''public'' AND sequencename = %L), 0)',
  s.relname, a.attname, t.relname, s.relname)
FROM pg_class s
JOIN pg_depend d ON d.objid = s.oid AND d.classid = 'pg_class'::regclass AND d.refclassid = 'pg_class'::regclass AND d.deptype IN ('a', 'i')
JOIN pg_class t ON t.oid = d.refobjid
JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = d.refobjsubid
WHERE s.relkind = 'S' AND s.relnamespace = 'public'::regnamespace
\\gexec
`;

/** El disparador que impedeix modificar o esborrar moviments, actiu. */
const IMMUTABLES = `
SELECT count(*) FROM pg_trigger
WHERE tgrelid = to_regclass('public.movements') AND tgfoid = to_regproc('public.movements_immutable') AND tgenabled IN ('O', 'A')
  AND tgtype & 1 = 1 AND tgtype & 2 = 2 AND tgtype & 8 = 8 AND tgtype & 16 = 16 AND tgqual IS NULL AND tgattr = ''`;

/** Ho intenta de veritat amb un moviment, i ho desfà. Retorna 1 si s'ha pogut modificar o esborrar. */
const INTENTA_MODIFICAR = `
BEGIN;
DO $$
DECLARE
  u uuid := (SELECT id FROM public.movements LIMIT 1);
  n int := 0;
BEGIN
  BEGIN
    UPDATE public.movements SET amount_cents = amount_cents WHERE id = u;
    IF FOUND THEN n := 1; END IF;
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  BEGIN
    DELETE FROM public.movements WHERE id = u;
    IF FOUND THEN n := 1; END IF;
  EXCEPTION
    WHEN raise_exception THEN NULL;
    WHEN OTHERS THEN n := 1; -- L'ha aturat una altra cosa, com una referència, i no el disparador.
  END;
  PERFORM set_config('copia.modificable', n::text, true);
END $$;
SELECT current_setting('copia.modificable');
ROLLBACK;`;

async function avalua(original, connexio) {
  const restaurada = await empremta(connexio);
  const diferencies = compara(original, restaurada);
  if ((await sql(connexio, IMMUTABLES)) === '0' || (await sql(connexio, INTENTA_MODIFICAR)) !== '0') diferencies.push('movements: els moviments es poden modificar o esborrar (falta la protecció de la base de dades)');
  const endarrerits = await sql(connexio, COMPTADORS);
  for (const comptador of endarrerits.split(/\r?\n/).filter(Boolean)) diferencies.push(`${comptador}: el comptador és més baix que l’últim registre`);
  const saldosQueNoQuadren = Number(await sql(connexio, SALDOS));
  return {
    diferencies,
    saldosQueNoQuadren,
    moviments: restaurada.taules.movements?.files ?? 0,
    saldos: restaurada.taules.wallets?.files ?? 0,
    correcta: diferencies.length === 0 && saldosQueNoQuadren === 0,
  };
}

// --- Xifratge ------------------------------------------------------------------------------------

/** Fitxer: marca (8) · sal (16) · vector (12) · segell (16) · contingut. Clau amb scrypt, contingut amb AES-256-GCM. */
const MARCA = Buffer.from('CSNAIL1\n');
const INICI = MARCA.length + 16 + 12 + 16;

const deriva = (clau, sal) => scryptSync(clau.normalize('NFC'), sal, 32, { N: 2 ** 17, r: 8, p: 1, maxmem: 2 ** 28 });

export function xifra(dades, clau) {
  const sal = randomBytes(16);
  const vector = randomBytes(12);
  const xifrador = createCipheriv('aes-256-gcm', deriva(clau, sal), vector).setAAD(MARCA);
  const contingut = Buffer.concat([xifrador.update(dades), xifrador.final()]);
  return Buffer.concat([MARCA, sal, vector, xifrador.getAuthTag(), contingut]);
}

export function desxifra(fitxer, clau) {
  if (fitxer.length < INICI || !fitxer.subarray(0, MARCA.length).equals(MARCA)) throw new Error('Aquest fitxer no és una còpia del sistema, o està malmès.');
  const sal = fitxer.subarray(8, 24);
  const desxifrador = createDecipheriv('aes-256-gcm', deriva(clau, sal), fitxer.subarray(24, 36), { authTagLength: 16 }).setAAD(MARCA).setAuthTag(fitxer.subarray(36, INICI));
  try {
    return Buffer.concat([desxifrador.update(fitxer.subarray(INICI)), desxifrador.final()]);
  } catch {
    throw new Error('La clau no és correcta o el fitxer està malmès.');
  }
}

/** Dins del fitxer xifrat: longitud de l'empremta (4) · empremta (JSON) · bolcat de pg_dump. */
function obre(fitxer, clau) {
  const dades = desxifra(fitxer, clau);
  const final = 4 + dades.readUInt32BE(0);
  return { original: JSON.parse(dades.subarray(4, final).toString('utf8')), bolcat: dades.subarray(final) };
}

// --- Còpia i restauració -------------------------------------------------------------------------

/** Copia la base de dades i en retorna el fitxer xifrat. Bolcat i empremta són del mateix instant. */
export async function copia(connexio, clau, { abansDeBolcar, despresDeBolcar } = {}) {
  const sessio = engega('psql', PSQL, connexio);
  try {
    sessio.proces.stdin.write(`${PREPARA}BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;\nSELECT pg_export_snapshot();\n`);
    const instant = await Promise.race([primeraLinia(sessio), sessio.final.then(() => Promise.reject(new Error('La base de dades ha tancat la connexió.')))]);
    await abansDeBolcar?.();
    const bolcat = await executa('pg_dump', ['--schema=public', '--no-owner', '--no-privileges', '--format=custom', `--snapshot=${instant}`], connexio);
    await despresDeBolcar?.();
    const abans = Buffer.concat(sessio.sortida).length;
    sessio.proces.stdin.end(`${EMPREMTA}COMMIT;\n`);
    const text = (await sessio.final).subarray(abans).toString('utf8').trim();
    if (!text) throw new Error('La base de dades no té cap taula per copiar.');
    const original = Buffer.from(JSON.stringify(JSON.parse(text)));
    const longitud = Buffer.alloc(4);
    longitud.writeUInt32BE(original.length);
    return xifra(Buffer.concat([longitud, original, bolcat]), clau);
  } finally {
    sessio.proces.stdin.end();
    if (sessio.proces.exitCode === null) sessio.proces.kill();
  }
}

function primeraLinia({ proces, sortida }) {
  return new Promise((resol) => {
    const mira = () => {
      const text = Buffer.concat(sortida).toString('utf8');
      if (!text.includes('\n')) return;
      proces.stdout.off('data', mira);
      resol(text.split('\n')[0].trim());
    };
    proces.stdout.on('data', mira);
  });
}

/** Es torna a mirar dins de la transacció: entre la primera comprovació i la restauració, algú hi podria crear taules. */
const SI_ES_BUIDA = `DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public') THEN RAISE EXCEPTION 'Aquesta base de dades ja té taules'; END IF; END $$;\n`;

/** Restaura el bolcat en una base de dades sense taules. Amb `tancament` (SQL), tot va en una sola transacció: o tot o res. */
async function aboca(bolcat, connexio, tancament = '') {
  const taules = Number(await sql(connexio, `SELECT count(*) FROM pg_tables WHERE schemaname = 'public'`));
  if (taules > 0) throw new Error('Aquesta base de dades ja té taules. Només es pot restaurar en una de nova i buida.');
  // L'esquema «public» ja existeix a qualsevol base de dades nova: se'n salta la creació.
  const index = (await executa('pg_restore', ['--list'], undefined, bolcat)).toString('utf8');
  const dir = mkdtempSync(join(tmpdir(), 'cashless-index-'));
  try {
    const llista = join(dir, 'index.txt');
    writeFileSync(llista, index.split(/\r?\n/).filter((l) => !/ (SCHEMA - public|COMMENT - SCHEMA public) /.test(l)).join('\n'));
    const ordres = await executa('pg_restore', ['--no-owner', '--no-privileges', `--use-list=${llista}`, '--file=-'], undefined, bolcat);
    await executa('psql', ['--single-transaction', '-o', devNull, ...PSQL], connexio, Buffer.concat([Buffer.from(SI_ES_BUIDA), ordres, Buffer.from(`\nRESET search_path;\n${tancament}`)]));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Comprova una còpia restaurant-la en un PostgreSQL temporal d'aquest ordinador. `servidor`: n'aprofita un que ja està engegat. */
export async function comprova(fitxer, clau, { servidor: engegat } = {}) {
  const { original, bolcat } = obre(fitxer, clau);
  const servidor = engegat ?? (await servidorTemporal());
  try {
    const connexio = await servidor.crea(`comprovacio_${randomBytes(6).toString('hex')}`);
    await aboca(bolcat, connexio);
    return await avalua(original, connexio);
  } finally {
    if (!engegat) servidor.atura();
  }
}

/**
 * Restaura una còpia en una base de dades nova i en torna a tancar l'accés públic. Abans la comprova en aquest
 * ordinador: si no és bona, la base de dades nova no es toca. `acceptaSaldos`: l'original ja tenia saldos que no quadraven.
 */
export async function restaura(fitxer, clau, connexio, { acceptaSaldos = false, servidor } = {}) {
  const previa = await comprova(fitxer, clau, { servidor });
  if (previa.diferencies.length > 0) throw new Error(`La còpia no és bona (${previa.diferencies.join('; ')}). No s’ha restaurat res.`);
  if (previa.saldosQueNoQuadren > 0 && !acceptaSaldos) {
    throw new Error(`En aquesta còpia, ${previa.saldosQueNoQuadren} saldos no són la suma dels seus moviments. No s’ha restaurat res. Prova-ho amb una còpia anterior o, si no n’hi ha cap de bona, torna-hi amb --accepta-saldos.`);
  }
  const { original, bolcat } = obre(fitxer, clau);
  // El bolcat no porta permisos: a Supabase, les taules noves neixen obertes als rols públics.
  const migracio = (nom) => readFileSync(join(ARREL, 'apps/api/migrations', nom), 'utf8');
  // De la 0004 només calen els blocs que retiren permisos: les columnes ja venen amb el bolcat.
  const permisos = migracio('0004_bloqueig_i_permisos.sql').match(/^DO \$\$[\s\S]*?^\$\$;/gm);
  if (!permisos?.join().includes('supabase_admin')) throw new Error('No trobo els permisos de la migració 0004. No s’ha restaurat res.');
  const tancament = `${migracio('0003_tancar_api_publica.sql')}
${permisos.join('\n')}
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;\n`; // Sense «IN SCHEMA»: aquest permís és global i per esquema no es pot retirar.
  await aboca(bolcat, connexio, tancament);
  return avalua(original, connexio);
}

// --- PostgreSQL temporal -------------------------------------------------------------------------

const engegats = new Set();
process.on('exit', () => engegats.forEach((atura) => atura()));

/** Ctrl+C, tancar la finestra o una ordre d'acabar: també cal esborrar les dades temporals. */
export function netejaEnInterrompre() {
  for (const [senyal, codi] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129], ['SIGBREAK', 149]]) {
    if (senyal !== 'SIGBREAK' || process.platform === 'win32') process.on(senyal, () => process.exit(codi));
  }
}

const portLliure = () =>
  new Promise((resol, rebutja) => {
    const s = createServer().on('error', rebutja);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resol(port));
    });
  });

/** Només escolta en aquest ordinador, amb una contrasenya d'un sol ús, i s'esborra en aturar-lo. */
export async function servidorTemporal() {
  const eines = carpetaEines();
  const dir = mkdtempSync(join(tmpdir(), 'cashless-pg-'));
  const dades = join(dir, 'dades');
  const contrasenya = randomBytes(24).toString('hex');
  // Sense canonades: a Windows, el servidor les heretaria i l'ordre no acabaria mai.
  const ctl = (...args) => spawnSync(join(eines, exe('pg_ctl')), ['-D', dades, ...args], { stdio: 'ignore', windowsHide: true }).status;
  const atura = () => {
    if (!engegats.delete(atura)) return;
    if (existsSync(join(dades, 'postmaster.pid'))) ctl('stop', '-m', 'immediate', '-w');
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  };
  engegats.add(atura);
  try {
    const fitxerClau = join(dir, 'clau');
    writeFileSync(fitxerClau, contrasenya, { mode: 0o600 });
    await executa('initdb', ['-D', dades, '-U', 'postgres', '-A', 'scram-sha-256', `--pwfile=${fitxerClau}`, '-E', 'UTF8', '--locale=C', '--no-sync']);
    rmSync(fitxerClau);
    const port = await portLliure();
    appendFileSync(join(dades, 'postgresql.conf'), `\nlisten_addresses = '127.0.0.1'\nport = ${port}\nunix_socket_directories = ''\nfsync = off\n`);
    if (ctl('start', '-w', '-t', '60', '-l', join(dir, 'registre.txt')) !== 0) throw new Error('No s’ha pogut engegar el PostgreSQL temporal.');
    const connexio = { host: '127.0.0.1', port, usuari: 'postgres', base: 'postgres', contrasenya };
    return {
      connexio,
      dir,
      atura,
      async crea(nom, plantilla) {
        await sql(connexio, `CREATE DATABASE "${nom}" TEMPLATE "${plantilla ?? 'template0'}"`);
        return { ...connexio, base: nom };
      },
    };
  } catch (error) {
    atura();
    throw error;
  }
}

// --- Ordres --------------------------------------------------------------------------------------

/** Llegeix la cadena «Session pooler» de Supabase. La contrasenya, si n'hi ha, es descarta. */
export function llegeixCadena(text) {
  const m = /^postgres(?:ql)?:\/\/([^:/@\s]+)(?::.*)?@([^:@/\s]+):(\d+)\/([^?\s]+)/.exec(text.trim());
  if (!m) throw new Error('No reconec la cadena de connexió. Copia-la de Supabase: Connect → Session pooler.');
  const [, usuari, host, port, base] = m;
  if (port === '6543') throw new Error('Aquesta és la cadena «Transaction pooler». Cal la de «Session pooler» (port 5432).');
  return { host, port, usuari, base };
}

/** El repositori és públic: una còpia no hi ha d'entrar mai. */
export function rebutjaRepositori(carpeta) {
  // La carpeta pot no existir encara, i un enllaç pot portar a un altre lloc: es mira la ruta real del que ja existeix.
  let existent = resolve(carpeta);
  while (!existsSync(existent) && dirname(existent) !== existent) existent = dirname(existent);
  for (let dir = existsSync(existent) ? realpathSync(existent) : existent; ; dir = dirname(dir)) {
    if (existsSync(join(dir, '.git'))) throw new Error(`La carpeta ${resolve(carpeta)} és dins d’un repositori (${dir}). Desa les còpies en un altre lloc.`);
    if (dirname(dir) === dir) return;
  }
}

/** Copia un fitxer i només li dona el nom definitiu quan ha comprovat que és igual. No en substitueix mai cap. */
export function desaSenseSubstituir(de, a, copiaFitxer = copyFileSync) {
  if (existsSync(a)) throw new Error(`Ja existeix el fitxer ${a}.`);
  // Acaba en .copia perquè el repositori també el rebutgi, i cada operació té el seu.
  const incomplet = `${a}-incomplet-${randomBytes(4).toString('hex')}.copia`;
  try {
    copiaFitxer(de, incomplet, constants.COPYFILE_EXCL);
    if (!readFileSync(incomplet).equals(readFileSync(de))) throw new Error('el fitxer desat no és igual');
  } catch (error) {
    rmSync(incomplet, { force: true });
    throw new Error(`No s’ha pogut desar ${a}: ${error.message}. La còpia bona és a ${de}.`);
  }
  renameSync(incomplet, a);
}

/** Llegeix una contrasenya sense mostrar-la. */
function preguntaSecret(text) {
  return new Promise((resol, rebutja) => {
    let valor = '';
    process.stdout.write(text);
    process.stdin.setRawMode(true).setEncoding('utf8').resume();
    const acaba = (error) => {
      process.stdin.off('data', llegeix).setRawMode(false).pause();
      process.stdout.write('\n');
      if (error) rebutja(error);
      else resol(valor);
    };
    const llegeix = (tros) => {
      for (const c of tros) {
        if (c === '\u0003') return acaba(new Error('Cancel·lat.'));
        if (c === '\r' || c === '\n') return acaba();
        if (c === '\u007f' || c === '\b') valor = [...valor].slice(0, -1).join('');
        else if (c >= ' ') valor += c;
      }
    };
    process.stdin.on('data', llegeix);
  });
}

async function demanaConnexio(fitxer) {
  let connexio = fitxer && existsSync(fitxer) ? JSON.parse(readFileSync(fitxer, 'utf8')) : null;
  if (!connexio) {
    console.log('A Supabase: Connect → Session pooler. Enganxa la cadena tal com surt, amb [YOUR-PASSWORD].');
    connexio = llegeixCadena(await preguntaSecret('Cadena de connexió (no es veurà, per si porta la contrasenya): '));
    if (fitxer) writeFileSync(fitxer, JSON.stringify(connexio, null, 2));
  }
  console.log(`Base de dades: ${connexio.usuari} a ${connexio.host}`);
  return { ...connexio, contrasenya: await preguntaSecret('Contrasenya de la base de dades (no es veurà): ') };
}

function mostra(r) {
  for (const d of r.diferencies) console.error(`  ✕ ${d}`);
  if (r.saldosQueNoQuadren > 0) console.error(`  ✕ ${r.saldosQueNoQuadren} saldos no són la suma dels seus moviments`);
  console.log(r.correcta ? `CORRECTE: ${r.moviments} moviments i ${r.saldos} saldos, idèntics a l’original.` : 'NO ÉS CORRECTE: no et refiïs d’aquesta còpia.');
  if (!r.correcta) process.exitCode = 1;
}

const ara = () => {
  const d = new Date();
  const n = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${n(d.getMonth() + 1)}-${n(d.getDate())}-${n(d.getHours())}${n(d.getMinutes())}${n(d.getSeconds())}`;
};

async function fes(opcions) {
  const carpeta = resolve(opcions.carpeta ?? CARPETA);
  for (const c of [carpeta, opcions.segona]) if (c) rebutjaRepositori(c);
  carpetaEines();
  if (opcions.segona && !existsSync(opcions.segona)) throw new Error(`No trobo la carpeta ${opcions.segona}. Has connectat l’USB?`);
  mkdirSync(carpeta, { recursive: true });
  const connexio = await demanaConnexio(join(carpeta, 'connexio.json'));
  const clau = await preguntaSecret(`Clau per xifrar la còpia (mínim ${CLAU_MINIMA} caràcters): `);
  if (clau.length < CLAU_MINIMA) throw new Error(`La clau ha de tenir ${CLAU_MINIMA} caràcters o més.`);
  if ((await preguntaSecret('Repeteix la clau: ')) !== clau) throw new Error('Les dues claus no coincideixen.');

  console.log('Copiant…');
  const fitxer = await copia(connexio, clau);
  const nom = `cashless-${ara()}-${randomBytes(2).toString('hex')}`;
  const provisional = join(carpeta, `${nom}-sense-comprovar.copia`);
  writeFileSync(provisional, fitxer, { mode: 0o600, flag: 'wx' });
  console.log('Comprovant-la en una base de dades temporal…');
  const resultat = await comprova(readFileSync(provisional), clau);
  if (!resultat.correcta) {
    mostra(resultat);
    console.error(`Desada, només per si de cas, a ${provisional}`);
    return;
  }
  const final = join(carpeta, `${nom}.copia`);
  desaSenseSubstituir(provisional, final);
  rmSync(provisional);
  console.log(`Desada a ${final}`);
  if (opcions.segona) {
    const segona = join(resolve(opcions.segona), basename(final));
    desaSenseSubstituir(final, segona);
    console.log(`Segona còpia a ${segona}`);
  }
  mostra(resultat);
}

async function principal([ordre, ...args]) {
  const opcions = {};
  const fitxers = [];
  while (args.length > 0) {
    const a = args.shift();
    if (a === '--carpeta' || a === '--segona') {
      opcions[a.slice(2)] = args.shift();
      if (!opcions[a.slice(2)]) throw new Error(`Falta la carpeta de ${a}.`);
    } else if (a === '--accepta-saldos') opcions.acceptaSaldos = true;
    else fitxers.push(a);
  }
  const us = 'Ús: copia.mjs fes [--carpeta <carpeta>] [--segona <carpeta>] | comprova <fitxer> | restaura <fitxer> [--accepta-saldos]';
  if (!['fes', 'comprova', 'restaura'].includes(ordre) || fitxers.length !== (ordre === 'fes' ? 0 : 1)) throw new Error(us);
  if (!process.stdin.isTTY) throw new Error('Obre una finestra de PowerShell i executa-hi l’ordre: cal escriure-hi contrasenyes.');
  if (ordre === 'fes') return fes(opcions);

  const fitxer = readFileSync(fitxers[0]);
  const clau = await preguntaSecret('Clau de la còpia: ');
  if (ordre === 'comprova') {
    console.log('Comprovant-la en una base de dades temporal…');
    return mostra(await comprova(fitxer, clau));
  }
  desxifra(fitxer, clau); // Abans de demanar res més, que la clau sigui bona.
  console.log('Es restaurarà en una base de dades NOVA i buida, mai a la de producció.');
  const connexio = await demanaConnexio();
  console.log('Comprovant la còpia i restaurant-la…');
  const resultat = await restaura(fitxer, clau, connexio, opcions);
  if (resultat.diferencies.length === 0 && resultat.saldosQueNoQuadren > 0) {
    console.log(`RESTAURADA AMB AVISOS: les dades són idèntiques a la còpia, però ${resultat.saldosQueNoQuadren} saldos ja no quadraven amb els seus moviments. No cal tornar-la a restaurar; revisa aquests saldos abans d’obrir.`);
    return;
  }
  mostra(resultat);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  netejaEnInterrompre();
  principal(process.argv.slice(2)).catch((error) => {
    console.error(`\n${error.message}`);
    process.exitCode = 1;
  });
}
