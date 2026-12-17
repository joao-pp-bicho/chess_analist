// GET /api/job-image/<id>: devolve o print à tarefa do Claude Code.

import type { Config, Context } from '@netlify/functions';
import { exigirSegredo, falha } from '../lib/http.ts';
import { idValido, lerImagem, lerJob } from '../lib/loja.ts';

export default async (pedido: Request, contexto: Context): Promise<Response> => {
  const recusa = await exigirSegredo(pedido);
  if (recusa) return recusa;

  const { id } = contexto.params;
  const job = idValido(id) ? await lerJob(id) : null;
  const imagem = job?.tipoImagem ? await lerImagem(job.id) : null;
  if (!job?.tipoImagem || !imagem) return falha('Print não encontrado.', 404);
  return new Response(imagem, {
    headers: {
      'content-type': job.tipoImagem,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });
};

export const config: Config = { path: '/api/job-image/:id', method: 'GET' };
