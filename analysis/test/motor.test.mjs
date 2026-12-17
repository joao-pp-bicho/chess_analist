// Testes com o Stockfish a sério: um PGN com uma dama oferecida tem de dar «Erro grave».
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { criarErro, criarModelo, lancesForaDaLinha, montar } from '../build-result.mjs';
import { analisar } from '../engine.mjs';
import { enParaPt } from '../lib/notacao.mjs';
import { validarTexto } from '../validate.mjs';

const JOB = '3f2b8a52-6c1d-4e7a-9b0f-1234567890ab';
const rapido = { movetime: 400 };
const exemplo = validarTexto(readFileSync(new URL('../exemplos/partida.pgn', import.meta.url), 'utf8'));

/** Preenche o modelo com textos mínimos válidos. */
function preencher(analise) {
  const textos = criarModelo(analise);
  for (const m of textos.momentos) {
    const melhor = m._contexto.melhor_linha[0];
    Object.assign(m, {
      titulo: 'Título do momento',
      o_que_aconteceu: 'O lance jogado perdeu material sem compensação.',
      melhor_jogada: `O melhor era ${melhor}, que mantinha tudo protegido.`,
      a_reter: 'Antes de capturar, vê quem defende a casa.',
      tema: 'peca-indefesa',
    });
  }
  textos.resumo = {
    texto: 'Partida equilibrada até a dama ser oferecida no lance 15.',
    ponto_forte: '',
    licoes: [{ tema: 'peca-indefesa', texto: 'Confirma sempre os defensores antes de capturar.' }],
  };
  return textos;
}

test('deteta a dama oferecida em 15. Dxd5', async () => {
  assert.equal(exemplo.ok, true);
  const analise = await analisar(exemplo, 'brancas', rapido);
  const erro = analise.lances.find((l) => l.san === 'Qxd5');

  assert.equal(erro.numero, 15);
  assert.equal(erro.classificacao, 'Erro grave');
  assert.ok(erro.queda >= 20);
  const maior = analise.lances.filter((l) => l.do_jogador).toSorted((a, b) => b.queda - a.queda)[0];
  assert.equal(maior.ply, erro.ply);

  const momento = analise.momentos.find((m) => m.ply === erro.ply);
  assert.equal(momento.tipo, 'erro');
  assert.deepEqual(momento.setas[0], { de: 'b3', para: 'd5', cor: 'vermelha' });
  assert.ok(analise.momentos.filter((m) => m.tipo === 'erro').length <= 8);
  assert.ok(analise.resumo.precisao.pretas > analise.resumo.precisao.brancas);
  assert.equal(analise.posicoes.length, analise.lances.length + 1);
  assert.ok(analise.posicoes.every((p) => p.linha.san.length <= 6));
  // O motor reconhece que a resposta certa é capturar a dama.
  assert.equal(analise.posicoes[erro.ply].melhor.san, 'Nxd5');

  const textos = preencher(analise);
  const { resultado, erros } = montar(analise, textos, JOB);
  assert.deepEqual(erros, []);
  assert.equal(resultado.estado, 'pronto');
  assert.equal(resultado.momentos.length, analise.momentos.length);

  textos.momentos[0].a_reter = 'Jogar Th8 resolvia tudo, sem dúvida.';
  assert.match(montar(analise, textos, JOB).erros.join('\n'), /fora das linhas do Stockfish: Th8/);
});

test('mate do pastor: erro grave das pretas e mate no tabuleiro', async () => {
  const jogo = validarTexto('1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7#');
  const analise = await analisar(jogo, 'pretas', rapido);
  const erro = analise.lances.find((l) => l.san === 'Nf6');
  assert.equal(erro.classificacao, 'Erro grave');
  assert.deepEqual(analise.posicoes.at(-1).avaliacao, { tipo: 'mate', valor: 0, vencedor: 'brancas' });
  assert.equal(analise.posicoes.at(-1).win_brancas, 100);
  assert.equal(analise.lances.at(-1).classificacao, 'Melhor');
});

test('mate num lance não jogado é «Mate falhado»', async () => {
  const jogo = validarTexto('1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Nf3');
  const analise = await analisar(jogo, 'brancas', rapido);
  assert.equal(analise.lances.at(-1).classificacao, 'Mate falhado');
  assert.ok(analise.momentos.some((m) => m.ply === 7 && m.tipo === 'erro'));
});

test('os textos só podem citar lances permitidos, em notação portuguesa', () => {
  const permitidos = ['Nxd5', 'exd5', 'O-O'];
  assert.deepEqual(lancesForaDaLinha('Depois de Cxd5, exd5 e O-O, a casa e4 fica fraca.', permitidos), []);
  assert.deepEqual(lancesForaDaLinha('Nxd5 ganha, e Dh5+ também.', permitidos), ['Nxd5', 'Dh5']);
  assert.equal(enParaPt('Nxd5'), 'Cxd5');
});

test('cria um resultado de erro', () => {
  assert.deepEqual(criarErro(JOB, 'print-ilegivel', 'Não dá para ler.'), {
    versao: 1, job: JOB, estado: 'erro', erro: { codigo: 'print-ilegivel', mensagem: 'Não dá para ler.' },
  });
});
