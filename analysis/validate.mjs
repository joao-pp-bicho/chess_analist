#!/usr/bin/env node
// Valida uma lista de lances (SAN ou PGN) e devolve o FEN de cada posição, ou o
// índice do primeiro lance ilegal com os lances legais nessa posição.
//
//   node analysis/validate.mjs lances.txt --pt --out jogo.json
//   node analysis/validate.mjs --lances "e4 e5 Cf3" --pt

import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { Chess, DEFAULT_POSITION } from 'chess.js';
import { executadoDiretamente } from './lib/cli.mjs';
import { enParaPt, extrairLances, normalizarLance, procurarLance } from './lib/notacao.mjs';

function fimDoJogo(jogo) {
  if (jogo.isCheckmate()) return { tipo: 'xeque-mate', vencedor: jogo.turn() === 'w' ? 'pretas' : 'brancas' };
  if (jogo.isStalemate()) return { tipo: 'afogamento', vencedor: null };
  if (jogo.isInsufficientMaterial()) return { tipo: 'material-insuficiente', vencedor: null };
  if (jogo.isThreefoldRepetition()) return { tipo: 'repeticao', vencedor: null };
  return null;
}

/**
 * @param {string[]} lances lances pela ordem em que foram jogados
 * @param {{ pt?: boolean, fenInicial?: string }} opcoes
 */
export function validar(lances, { pt = false, fenInicial = DEFAULT_POSITION } = {}) {
  const jogo = new Chess(fenInicial);
  const posicoes = [{ ply: 0, fen: jogo.fen() }];

  for (const [indice, original] of lances.entries()) {
    const legais = jogo.moves({ verbose: true });
    const fen = jogo.fen();
    const numero = Number(fen.split(' ')[5]);
    const cor = jogo.turn() === 'w' ? 'brancas' : 'pretas';
    const candidatos = procurarLance(normalizarLance(original, { pt }), legais);

    if (candidatos?.length !== 1) {
      let motivo = 'ilegal';
      if (legais.length === 0) motivo = 'partida-terminada';
      else if (candidatos === null) motivo = 'ilegivel';
      else if (candidatos.length > 1) motivo = 'ambiguo';
      const sans = legais.map((l) => l.san);
      return {
        ok: false,
        indice,
        numero,
        cor,
        lance: original,
        motivo,
        ...(motivo === 'ambiguo' ? { candidatos: candidatos.map((l) => l.san) } : {}),
        fen,
        legais: sans,
        legais_pt: sans.map(enParaPt),
        posicoes_validas: posicoes,
      };
    }

    const { from, to, promotion } = candidatos[0];
    const feito = jogo.move({ from, to, promotion });
    posicoes.push({
      ply: indice + 1,
      numero,
      cor,
      san: feito.san,
      uci: from + to + (promotion ?? ''),
      fen: jogo.fen(),
    });
  }
  return { ok: true, fen_inicial: posicoes[0].fen, total: lances.length, fim: fimDoJogo(jogo), posicoes };
}

/** Aceita PGN completo ou só a lista de lances. */
export function validarTexto(texto, { pt = false } = {}) {
  const { cabecalhos, lances } = extrairLances(texto);
  const resultado = validar(lances, { pt, fenInicial: cabecalhos.FEN || undefined });
  return { ...resultado, cabecalhos };
}

function principal() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      pt: { type: 'boolean', default: false },
      lances: { type: 'string' },
      out: { type: 'string' },
    },
  });
  const ficheiro = positionals[0];
  if (!values.lances && !ficheiro) {
    console.error('Uso: node analysis/validate.mjs <ficheiro | -> [--pt] [--out jogo.json]\n' +
      '     node analysis/validate.mjs --lances "e4 e5 Nf3" [--pt]');
    process.exit(2);
  }
  const texto = values.lances ?? readFileSync(ficheiro === '-' ? 0 : ficheiro, 'utf8');
  const resultado = validarTexto(texto, { pt: values.pt });

  if (resultado.total === 0) {
    console.error('Não foi encontrado nenhum lance.');
    process.exit(2);
  }
  if (!resultado.ok) {
    const { posicoes_validas, ...resumo } = resultado;
    console.log(JSON.stringify(resumo, null, 2));
    process.exit(1);
  }
  if (values.out) {
    writeFileSync(values.out, JSON.stringify(resultado, null, 2));
    const ultimo = resultado.posicoes.at(-1);
    console.log(JSON.stringify({
      ok: true, total: resultado.total, fim: resultado.fim, ultimo_lance: ultimo.san, fen_final: ultimo.fen, ficheiro: values.out,
    }, null, 2));
  } else {
    console.log(JSON.stringify(resultado, null, 2));
  }
}

if (executadoDiretamente(import.meta.url)) principal();
