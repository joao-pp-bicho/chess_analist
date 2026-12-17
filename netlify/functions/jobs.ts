// GET /api/jobs: lista para o histórico, da mais recente para a mais antiga.

import type { Config } from '@netlify/functions';
import { exigirSessao, json } from '../lib/http.ts';
import { listarJobs, publico } from '../lib/loja.ts';

export default async (pedido: Request): Promise<Response> => {
  const recusa = await exigirSessao(pedido);
  if (recusa) return recusa;
  return json({ jobs: (await listarJobs()).map(publico) });
};

export const config: Config = { path: '/api/jobs', method: 'GET' };
