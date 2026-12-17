import assert from 'node:assert/strict';
import { test } from 'node:test';
import schema from '../analysis/schema.json' with { type: 'json' };
import { licoesRepetidas } from '../site/src/licoes.ts';
import { avaliacaoCurta, emPortugues, SINAIS, TEMAS } from '../site/src/textos.ts';

test('há um rótulo para cada tema e classificação do esquema', () => {
  assert.deepEqual(Object.keys(TEMAS).toSorted(), schema.definitions.tema.enum.toSorted());
  assert.deepEqual(Object.keys(SINAIS).toSorted(), schema.definitions.classificacao.enum.toSorted());
});

test('conta em quantas partidas se repete cada lição', () => {
  const jogo = (...temas: string[]) => ({ sumario: { temas } }) as never;
  assert.deepEqual(
    licoesRepetidas([jogo('finais', 'mate'), jogo('mate'), jogo('mate', 'calculo'), jogo('finais'), { sumario: null }]),
    [{ tema: 'mate', vezes: 3 }, { tema: 'finais', vezes: 2 }],
  );
});

test('mostra lances e avaliações em português', () => {
  assert.equal(emPortugues('Nbxd7+'), 'Cbxd7+');
  assert.equal(emPortugues('exd8=Q#'), 'exd8=D#');
  assert.equal(emPortugues('O-O'), 'O-O');
  assert.equal(avaliacaoCurta({ tipo: 'cp', valor: 135 }), '+1,4');
  assert.equal(avaliacaoCurta({ tipo: 'cp', valor: -30 }), '−0,3');
  assert.equal(avaliacaoCurta({ tipo: 'mate', valor: -5 }), 'M5');
});
