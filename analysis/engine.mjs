#!/usr/bin/env node
// Analisa com o Stockfish uma partida já validada e classifica os lances do jogador.
//
//   node analysis/engine.mjs jogo.json --cor brancas --out analise.json

import { readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';
import { Chess } from 'chess.js';
import { executadoDiretamente } from './lib/cli.mjs';
import {
  arredondar, classificar, escolherMomentos, faseCritica, fases, precisao, winBrancas,
} from './lib/classificacao.mjs';
import { localizarMotor, Motor } from './lib/uci.mjs';

const PROFUNDIDADE = 16;
const MOVETIME = 1500;
const MULTIPV = 2;
const MAX_LINHA = 6;
const MAX_PROCESSOS = 4;

/** Converte a linha do motor para SAN + UCI, até 6 lances. */
function converterLinha(fen, pv) {
  const jogo = new Chess(fen);
  const linha = { san: [], uci: [] };
  for (const uci of pv.slice(0, MAX_LINHA)) {
    try {
      linha.san.push(jogo.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san);
      linha.uci.push(uci);
    } catch {
      break;
    }
  }
  return linha;
}

/** O motor avalia do lado de quem joga; o resultado é sempre do lado das brancas. */
function opcaoDoMotor(fen, info) {
  const sinal = fen.split(' ')[1] === 'w' ? 1 : -1;
  const linha = converterLinha(fen, info.pv);
  return {
    avaliacao: { tipo: info.tipo, valor: info.valor === 0 ? 0 : info.valor * sinal },
    melhor: { san: linha.san[0], uci: linha.uci[0] },
    linha,
  };
}

/** Posições em que já não há lances: mate, afogamento ou material insuficiente. */
function posicaoTerminal(fen) {
  const jogo = new Chess(fen);
  if (jogo.isCheckmate()) {
    return { avaliacao: { tipo: 'mate', valor: 0, vencedor: jogo.turn() === 'w' ? 'pretas' : 'brancas' } };
  }
  if (jogo.isStalemate() || jogo.isInsufficientMaterial()) return { avaliacao: { tipo: 'cp', valor: 0 } };
  return null;
}

async function avaliarPosicoes(jogo, { profundidade, movetime, processos, aoAvancar }) {
  const local = localizarMotor();
  const lancesUci = jogo.posicoes.slice(1).map((p) => p.uci);
  const avaliadas = new Array(jogo.posicoes.length);
  let feitas = 0;
  let nome = 'Stockfish';

  // Cada processo fica com um bloco seguido de posições, para reaproveitar a tabela hash.
  const n = Math.max(1, Math.min(processos, avaliadas.length));
  const tamanho = Math.ceil(avaliadas.length / n);
  const trabalhar = async (inicio) => {
    const motor = await Motor.iniciar(local, { multipv: MULTIPV });
    nome = motor.nome;
    try {
      for (let i = inicio; i < Math.min(inicio + tamanho, avaliadas.length); i++) {
        const { fen } = jogo.posicoes[i];
        let base = posicaoTerminal(fen);
        if (!base) {
          const infos = await motor.analisar(jogo.fen_inicial, lancesUci.slice(0, i), { profundidade, movetime });
          if (infos.length === 0) throw new Error(`O motor não devolveu avaliação para a posição ${i}: ${fen}`);
          const [principal, segunda] = infos.map((info) => opcaoDoMotor(fen, info));
          base = { ...principal, segunda: segunda ?? null, profundidade: infos[0].profundidade };
        }
        avaliadas[i] = {
          ply: i,
          fen,
          avaliacao: base.avaliacao,
          win_brancas: arredondar(winBrancas(base.avaliacao)),
          melhor: base.melhor ?? null,
          linha: base.linha ?? { san: [], uci: [] },
          segunda: base.segunda ?? null,
          profundidade: base.profundidade ?? 0,
        };
        aoAvancar?.(++feitas, avaliadas.length);
      }
    } finally {
      motor.fechar();
    }
  };
  await Promise.all(Array.from({ length: n }, (_, i) => trabalhar(i * tamanho)));
  return { posicoes: avaliadas, motor: { nome, origem: local.origem, profundidade, movetime, multipv: MULTIPV } };
}

function setasECasas(tipo, lance, posicaoAntes) {
  const de = (uci) => uci.slice(0, 2);
  const para = (uci) => uci.slice(2, 4);
  if (tipo === 'boa') {
    return {
      setas: [{ de: de(lance.uci), para: para(lance.uci), cor: 'verde' }],
      casas: [{ casa: para(lance.uci), cor: 'verde' }],
    };
  }
  const melhor = posicaoAntes.melhor.uci;
  return {
    setas: [
      { de: de(lance.uci), para: para(lance.uci), cor: 'vermelha' },
      { de: de(melhor), para: para(melhor), cor: 'verde' },
    ],
    casas: [
      { casa: de(lance.uci), cor: 'vermelha' },
      { casa: para(lance.uci), cor: 'vermelha' },
    ],
  };
}

/**
 * Corre o motor e devolve tudo o que é calculável; os textos ficam para o build-result.mjs.
 * @param {object} jogo resultado de validate.mjs
 * @param {'brancas'|'pretas'} cor cor do jogador
 */
export async function analisar(jogo, cor, opcoes = {}) {
  const {
    profundidade = PROFUNDIDADE, movetime = MOVETIME, aoAvancar,
    processos = Math.min(MAX_PROCESSOS, availableParallelism()),
  } = opcoes;
  const { posicoes, motor } = await avaliarPosicoes(jogo, { profundidade, movetime, processos, aoAvancar });
  const faseDe = fases(posicoes);

  const lances = jogo.posicoes.slice(1).map((p) => {
    const { classificacao, queda } = classificar({
      cor: p.cor, uci: p.uci, antes: posicoes[p.ply - 1], depois: posicoes[p.ply],
    });
    return {
      ply: p.ply, numero: p.numero, cor: p.cor, san: p.san, uci: p.uci,
      do_jogador: p.cor === cor, fase: faseDe[p.ply - 1], classificacao, queda,
    };
  });

  const de = (quem) => lances.filter((l) => l.cor === quem);
  const meus = de(cor);
  const contagem = { Melhor: 0, Bom: 0, Imprecisão: 0, Erro: 0, 'Erro grave': 0, 'Mate falhado': 0 };
  for (const l of meus) contagem[l.classificacao]++;
  const arredondada = (valor) => (valor === null ? null : arredondar(valor, 1));

  const momentos = escolherMomentos(lances, posicoes, cor).map(({ ply, tipo }) => ({
    ply, tipo, ...setasECasas(tipo, lances[ply - 1], posicoes[ply - 1]),
  }));
  const resumo = {
    precisao: { brancas: arredondada(precisao(de('brancas'))), pretas: arredondada(precisao(de('pretas'))) },
    contagem,
    fase_critica: faseCritica(meus),
  };
  for (const l of lances) l.queda = arredondar(l.queda);
  return { cor, motor, posicoes, lances, momentos, resumo };
}

async function principal() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      cor: { type: 'string' },
      out: { type: 'string' },
      depth: { type: 'string', default: String(PROFUNDIDADE) },
      movetime: { type: 'string', default: String(MOVETIME) },
      processos: { type: 'string' },
    },
  });
  if (!positionals[0] || !values.out || !['brancas', 'pretas'].includes(values.cor)) {
    console.error('Uso: node analysis/engine.mjs <jogo.json> --cor brancas|pretas --out analise.json');
    process.exit(2);
  }
  const jogo = JSON.parse(readFileSync(positionals[0], 'utf8'));
  if (!jogo.ok) {
    console.error('O jogo ainda não é válido. Corrige primeiro os lances com o validate.mjs.');
    process.exit(2);
  }
  const inicio = Date.now();
  const analise = await analisar(jogo, values.cor, {
    profundidade: Number(values.depth),
    movetime: Number(values.movetime),
    ...(values.processos ? { processos: Number(values.processos) } : {}),
    aoAvancar: (feitas, total) => {
      if (feitas % 10 === 0 || feitas === total) console.error(`${feitas}/${total} posições`);
    },
  });
  writeFileSync(values.out, JSON.stringify(analise, null, 2));
  console.log(JSON.stringify({
    ficheiro: values.out,
    motor: analise.motor,
    segundos: Math.round((Date.now() - inicio) / 1000),
    resumo: analise.resumo,
    momentos: analise.momentos.map(({ ply, tipo }) => {
      const l = analise.lances[ply - 1];
      return { ply, tipo, lance: `${l.numero}${l.cor === 'brancas' ? '.' : '...'} ${l.san}`, classificacao: l.classificacao, queda: l.queda };
    }),
  }, null, 2));
}

if (executadoDiretamente(import.meta.url)) {
  principal().catch((erro) => {
    console.error(erro.message);
    process.exit(1);
  });
}
