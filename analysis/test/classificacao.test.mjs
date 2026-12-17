import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classificar, escolherMomentos, fases, precisaoDoLance, winBrancas } from '../lib/classificacao.mjs';
import { escolherLinhas, lerInfo } from '../lib/uci.mjs';

const cp = (valor) => ({ tipo: 'cp', valor });
const mate = (valor, vencedor) => ({ tipo: 'mate', valor, vencedor });
const lance = (cor, antes, depois, { uci = 'a2a3', melhor = 'e2e4' } = {}) =>
  classificar({ cor, uci, antes: { avaliacao: antes, melhor: { uci: melhor } }, depois: { avaliacao: depois } }).classificacao;

test('win% segue a fórmula e o mate vale 100 ou 0', () => {
  assert.equal(winBrancas(cp(0)), 50);
  assert.ok(Math.abs(winBrancas(cp(100)) - 59.1) < 0.05);
  assert.ok(Math.abs(winBrancas(cp(100)) + winBrancas(cp(-100)) - 100) < 1e-9);
  assert.equal(winBrancas(mate(3)), 100);
  assert.equal(winBrancas(mate(-3)), 0);
  assert.equal(winBrancas(mate(0, 'pretas')), 0);
});

test('classifica pelos limites de queda, do lado de quem joga', () => {
  assert.equal(lance('brancas', cp(0), cp(-40)), 'Bom');
  assert.equal(lance('brancas', cp(0), cp(-60)), 'Imprecisão');
  assert.equal(lance('brancas', cp(0), cp(-120)), 'Erro');
  assert.equal(lance('brancas', cp(0), cp(-300)), 'Erro grave');
  assert.equal(lance('pretas', cp(0), cp(300)), 'Erro grave');
  assert.equal(lance('pretas', cp(0), cp(-300)), 'Bom');
  assert.equal(lance('brancas', cp(0), cp(-300), { uci: 'e2e4' }), 'Melhor');
});

test('mate disponível e não jogado é «Mate falhado»', () => {
  assert.equal(lance('brancas', mate(3), cp(900)), 'Mate falhado');
  assert.equal(lance('pretas', mate(-2), cp(-900)), 'Mate falhado');
  assert.equal(lance('brancas', mate(1), mate(4)), 'Mate falhado');
  assert.equal(lance('brancas', mate(3), mate(3)), 'Bom');
  assert.equal(lance('brancas', mate(1), mate(0, 'brancas')), 'Melhor');
  assert.equal(lance('brancas', mate(-3), mate(-2)), 'Bom');
});

test('a precisão desce com a queda', () => {
  assert.ok(precisaoDoLance(0) > 99.9);
  assert.ok(precisaoDoLance(10) < 70);
  assert.equal(precisaoDoLance(100), 0);
});

test('a fase avança e nunca recua', () => {
  const fens = [
    'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    'r1bq1rk1/ppp2ppp/2n5/8/8/2N5/PPP2PPP/R1BQ1RK1 w - - 0 13',
    '4r1k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 30',
  ];
  assert.deepEqual(fases(fens.map((fen) => ({ fen }))), ['abertura', 'meio-jogo', 'final']);
});

test('escolhe no máximo 8 erros e só do jogador', () => {
  const lances = Array.from({ length: 40 }, (_, i) => ({
    ply: i + 1, cor: i % 2 ? 'pretas' : 'brancas', san: 'a3', uci: 'a2a3', classificacao: 'Erro', queda: 10 + i,
  }));
  const posicoes = lances.map(() => ({ avaliacao: cp(0), segunda: null }));
  const momentos = escolherMomentos(lances, posicoes, 'brancas');
  assert.equal(momentos.length, 8);
  assert.ok(momentos.every((m) => m.ply % 2 === 1));
  assert.equal(momentos.at(-1).ply, 39);
  assert.deepEqual(momentos.map((m) => m.ply), momentos.map((m) => m.ply).toSorted((a, b) => a - b));
});

test('lê as linhas UCI e fica com as finais', () => {
  const infos = [
    'info depth 15 seldepth 20 multipv 1 score cp 30 nodes 1 nps 1 time 1 pv e2e4 e7e5',
    'info depth 15 seldepth 20 multipv 2 score cp 20 nodes 1 nps 1 time 1 pv d2d4 d7d5',
    'info depth 16 seldepth 22 multipv 1 score cp 45 lowerbound nodes 1 nps 1 time 1 pv d2d4',
    'info depth 16 seldepth 22 multipv 1 score cp 41 nodes 1 nps 1 time 1 pv d2d4 g8f6',
    'info depth 15 seldepth 20 multipv 2 score mate -3 nodes 1 nps 1 time 1 pv e2e4 e7e5',
  ].map(lerInfo);
  const [primeira, segunda] = escolherLinhas(infos, 'd2d4');
  assert.deepEqual([primeira.valor, primeira.pv.length, segunda.tipo, segunda.valor], [41, 2, 'mate', -3]);
  assert.equal(lerInfo('info string NNUE evaluation using nn.nnue'), null);
});
