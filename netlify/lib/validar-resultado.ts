// Validação do resultado enviado pela tarefa: primeiro o esquema, depois a coerência.

import { Ajv } from 'ajv';
import schema from '../../analysis/schema.json' with { type: 'json' };
import type { Job, ResultadoRecebido, Sumario, Analise } from './tipos.ts';

const ajv = new Ajv({ allErrors: true, strict: true, allowUnionTypes: true, strictRequired: false });
const verificar = ajv.compile<ResultadoRecebido>(schema);

const MAX_ERROS = 12;

function incoerencias(a: Analise, job: Job): string[] {
  const erros: string[] = [];
  if (a.cor !== job.cor) erros.push(`cor: o pedido diz «${job.cor}»`);
  if (a.posicoes.length !== a.lances.length + 1) erros.push('posicoes: tem de haver mais uma posição do que lances');
  if (a.posicoes.some((p, i) => p.ply !== i)) erros.push('posicoes: ply fora de ordem');
  if (a.lances.some((l, i) => l.ply !== i + 1)) erros.push('lances: ply fora de ordem');
  const vistos = new Set<number>();
  for (const m of a.momentos) {
    const lance = a.lances[m.ply - 1];
    if (!lance?.do_jogador || lance.cor !== a.cor) erros.push(`momentos: o ply ${m.ply} não é um lance do jogador`);
    if (vistos.has(m.ply)) erros.push(`momentos: o ply ${m.ply} está repetido`);
    vistos.add(m.ply);
  }
  return erros;
}

export function validarResultado(dados: unknown, job: Job): { resultado: ResultadoRecebido } | { erros: string[] } {
  if (!verificar(dados)) {
    const erros = (verificar.errors ?? [])
      .filter((e) => e.keyword !== 'if')
      .map((e) => `${e.instancePath || '/'}: ${e.message}${e.params.additionalProperty ? ` (${e.params.additionalProperty})` : ''}`);
    return { erros: [...new Set(erros)].slice(0, MAX_ERROS) };
  }
  if (dados.job !== job.id) return { erros: ['job: não corresponde ao endereço'] };
  if (dados.estado === 'pronto') {
    const erros = incoerencias(dados, job);
    if (erros.length) return { erros: erros.slice(0, MAX_ERROS) };
  }
  return { resultado: dados };
}

/** O que o histórico precisa, para não ter de abrir todos os resultados. */
export function resumir(a: Analise): Sumario {
  const adversario = a.cor === 'brancas' ? 'pretas' : 'brancas';
  return {
    precisao: a.resumo.precisao[a.cor],
    contagem: a.resumo.contagem,
    faseCritica: a.resumo.fase_critica.fase,
    temas: [...new Set(a.resumo.licoes.map((l) => l.tema))],
    adversario: a.jogadores?.[adversario] || null,
    abertura: a.abertura || null,
    lances: Math.ceil(a.lances.length / 2),
  };
}
