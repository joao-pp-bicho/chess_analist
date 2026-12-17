// POST /api/job-result/<id>: recebe o resultado da tarefa do Claude Code.

import type { Config, Context } from '@netlify/functions';
import { exigirSegredo, falha, json } from '../lib/http.ts';
import { atualizarJob, guardarResultado, idValido, lerJob } from '../lib/loja.ts';
import { resumir, validarResultado } from '../lib/validar-resultado.ts';

export default async (pedido: Request, contexto: Context): Promise<Response> => {
  const recusa = await exigirSegredo(pedido);
  if (recusa) return recusa;

  const { id } = contexto.params;
  const job = idValido(id) ? await lerJob(id) : null;
  if (!job) return falha('Pedido não encontrado.', 404);
  if (job.estado === 'pronto') return falha('Este pedido já tem resultado.', 409);

  let dados: unknown;
  try {
    dados = await pedido.json();
  } catch {
    return falha('O corpo não é JSON válido.', 400);
  }
  const validado = validarResultado(dados, job);
  if ('erros' in validado) return falha('O resultado não segue analysis/schema.json.', 422, { erros: validado.erros });

  const { resultado } = validado;
  if (resultado.estado === 'pronto') {
    await guardarResultado(job.id, resultado);
    const sumario = resumir(resultado);
    await atualizarJob(job.id, (atual) => ({ ...atual, estado: 'pronto', erro: null, sumario }));
  } else {
    const { mensagem } = resultado.erro;
    await atualizarJob(job.id, (atual) => (atual.estado === 'pronto' ? null : { ...atual, estado: 'erro', erro: mensagem }));
  }
  return json({ ok: true, estado: resultado.estado });
};

export const config: Config = { path: '/api/job-result/:id', method: 'POST' };
