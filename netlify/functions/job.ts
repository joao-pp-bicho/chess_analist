// GET /api/job/<id>: estado, ligação da sessão e resultado.

import type { Config, Context } from '@netlify/functions';
import { exigirSessao, falha, json } from '../lib/http.ts';
import { idValido, lerJob, lerResultado, publico } from '../lib/loja.ts';

export default async (pedido: Request, contexto: Context): Promise<Response> => {
  const recusa = await exigirSessao(pedido);
  if (recusa) return recusa;

  const { id } = contexto.params;
  const job = idValido(id) ? await lerJob(id) : null;
  if (!job) return falha('Partida não encontrada.', 404);
  return json({ job: publico(job), resultado: job.estado === 'pronto' ? await lerResultado(job.id) : null });
};

export const config: Config = { path: '/api/job/:id', method: 'GET' };
