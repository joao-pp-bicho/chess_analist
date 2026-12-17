import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { enParaPt, extrairLances, normalizarLance, ptParaEn } from '../lib/notacao.mjs';
import { validar, validarTexto } from '../validate.mjs';

const exemplo = readFileSync(new URL('../exemplos/partida.pgn', import.meta.url), 'utf8');

test('converte letras portuguesas para inglesas e de volta', () => {
  assert.equal(ptParaEn('Cf3'), 'Nf3');
  assert.equal(ptParaEn('Rd1'), 'Kd1');
  assert.equal(ptParaEn('Txd8'), 'Rxd8');
  assert.equal(ptParaEn('e8=D'), 'e8=Q');
  for (const san of ['Kd1', 'Qxh7+', 'Rae1', 'Bb5', 'Nf3', 'O-O-O', 'exd8=N#']) {
    assert.equal(ptParaEn(enParaPt(san)), san);
  }
});

test('normaliza roques com zeros, figuras e anotações', () => {
  assert.equal(normalizarLance('0-0'), 'O-O');
  assert.equal(normalizarLance('0–0–0+'), 'O-O-O+');
  assert.equal(normalizarLance('♘f3!?'), 'Nf3');
  assert.equal(normalizarLance('♖e1', { pt: true }), 'Re1');
  assert.equal(normalizarLance('exd6e.p.'), 'exd6');
});

test('extrai os lances de um PGN com comentários, variantes e NAGs', () => {
  const { cabecalhos, lances } = extrairLances(exemplo);
  assert.equal(cabecalhos.White, 'Brancas');
  assert.equal(lances.length, 50);
  assert.deepEqual(lances.slice(0, 4), ['e4', 'e5', 'Nf3', 'Nc6']);
  assert.ok(!lances.includes('Nh7'));
});

test('devolve o FEN de cada posição', () => {
  const r = validarTexto('1. e4 e5 2. Cf3 Cc6 3. Bb5', { pt: true });
  assert.equal(r.ok, true);
  assert.equal(r.posicoes.length, 6);
  assert.equal(r.posicoes[3].san, 'Nf3');
  assert.equal(r.posicoes[3].uci, 'g1f3');
  assert.match(r.posicoes[5].fen, /^r1bqkbnr\/pppp1ppp\/2n5\/1B2p3\/4P3\/5N2\/PPPP1PPP\/RNBQK2R b/);
});

test('indica o primeiro lance ilegal e os lances legais', () => {
  const r = validar(['e4', 'e5', 'Nf3', 'Nc6', 'Bb6', 'a6']);
  assert.equal(r.ok, false);
  assert.equal(r.indice, 4);
  assert.equal(r.numero, 3);
  assert.equal(r.motivo, 'ilegal');
  assert.ok(r.legais.includes('Bb5'));
  assert.ok(!r.legais.includes('Bb6'));
});

test('não adivinha lances ambíguos', () => {
  const r = validar(['Nf3', 'd5', 'd3', 'e5', 'Nd2']);
  assert.equal(r.ok, false);
  assert.equal(r.motivo, 'ambiguo');
  assert.deepEqual(r.candidatos.toSorted(), ['Nbd2', 'Nfd2']);
});

test('reconhece mate e lances depois do fim', () => {
  const mate = ['f3', 'e5', 'g4', 'Qh4#'];
  assert.deepEqual(validar(mate).fim, { tipo: 'xeque-mate', vencedor: 'pretas' });
  assert.equal(validar([...mate, 'a3']).motivo, 'partida-terminada');
});
