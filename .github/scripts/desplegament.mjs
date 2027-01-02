// Comprovacions que han de passar abans de desplegar (openspec: desplegament).
//   node .github/scripts/desplegament.mjs entorn <nom>        som a main i l'entorn demana aprovació
//   node .github/scripts/desplegament.mjs aprovat <intent>    l'aprovació és d'aquest intent i no d'un d'anterior
//   node .github/scripts/desplegament.mjs vigent <rutes...>   a main no hi ha cap versió més nova d'aquests fitxers
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

/** «Re-run failed jobs» conserva l'aprovació d'un intent anterior: cada intent necessita la seva. */
export function comprovaAprovacio(intentAprovat, intentActual) {
  if (!intentActual || intentAprovat !== intentActual) {
    throw new Error('Aquest intent no està aprovat. Fes servir «Re-run all jobs» i torna a aprovar-lo.');
  }
}

export function comprovaBranca(ref) {
  if (ref !== 'refs/heads/main') throw new Error(`Només es pot desplegar des de main, no des de ${ref}.`);
}

/** GitHub crea sense protecció els entorns que no existeixen: per això es comprova abans de fer-lo servir. */
export async function comprovaEntorn({ entorn, repositori, token, fetch = globalThis.fetch }) {
  const ajuda = `Configura l'entorn «${entorn}» a Settings → Environments, amb «Required reviewers». Vegeu docs/supabase.md.`;
  const resposta = await fetch(`https://api.github.com/repos/${repositori}/environments/${entorn}`, {
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(30_000),
  });
  if (resposta.status === 404) throw new Error(`L'entorn «${entorn}» no existeix. ${ajuda}`);
  if (!resposta.ok) throw new Error(`No s'ha pogut comprovar l'entorn «${entorn}»: GitHub respon ${resposta.status}.`);
  const { protection_rules: regles = [] } = await resposta.json();
  if (!regles.some((r) => r.type === 'required_reviewers' && r.reviewers?.length > 0)) {
    throw new Error(`L'entorn «${entorn}» no demana l'aprovació de ningú. ${ajuda}`);
  }
}

/** Compara els fitxers i no els commits: un canvi posterior que no es desplega no invalida el pendent. */
export function esVigent(rutes, cwd = process.cwd()) {
  execFileSync('git', ['fetch', '--quiet', '--depth=1', 'origin', 'main'], { cwd, stdio: 'pipe' });
  const canvis = execFileSync('git', ['diff', '--name-only', 'HEAD', 'FETCH_HEAD', '--', ...rutes], { cwd, encoding: 'utf8' });
  return canvis.trim() === '';
}

async function main([ordre, ...args]) {
  if (ordre === 'entorn' && args.length === 1) {
    comprovaBranca(process.env.GITHUB_REF);
    await comprovaEntorn({ entorn: args[0], repositori: process.env.GITHUB_REPOSITORY, token: process.env.GITHUB_TOKEN });
    console.log(`L'entorn «${args[0]}» demana aprovació.`);
  } else if (ordre === 'aprovat' && args.length === 1) {
    comprovaAprovacio(args[0], process.env.GITHUB_RUN_ATTEMPT);
    console.log('Aprovat en aquest intent.');
  } else if (ordre === 'vigent' && args.length > 0) {
    if (!esVigent(args)) throw new Error('A main hi ha una versió més nova. Aprova el desplegament més recent en lloc d’aquest.');
    console.log('És la versió vigent de main.');
  } else {
    throw new Error('Ús: desplegament.mjs entorn <nom> | aprovat <intent> | vigent <rutes...>');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(`::error::${error.message}`);
    process.exitCode = 1;
  });
}
