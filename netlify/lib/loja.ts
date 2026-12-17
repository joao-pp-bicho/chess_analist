// Acesso ao Netlify Blobs: images/<id>, jobs/<id> e results/<id>.

import { getStore } from '@netlify/blobs';
import type { Analise, Job, JobPublico } from './tipos.ts';

const loja = () => getStore({ name: 'partidas', consistency: 'strong' });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const idValido = (id: string | undefined): id is string => UUID.test(id ?? '');

export const guardarImagem = (id: string, dados: ArrayBuffer) => loja().set(`images/${id}`, dados);
export const lerImagem = (id: string) => loja().get(`images/${id}`, { type: 'arrayBuffer' }) as Promise<ArrayBuffer | null>;

export const criarJob = (job: Job) => loja().setJSON(`jobs/${job.id}`, job, { onlyIfNew: true });
export const lerJob = (id: string) => loja().get(`jobs/${id}`, { type: 'json' }) as Promise<Job | null>;

export const guardarResultado = (id: string, analise: Analise) => loja().setJSON(`results/${id}`, analise);
export const lerResultado = (id: string) => loja().get(`results/${id}`, { type: 'json' }) as Promise<Analise | null>;

/** Altera um job sem perder alterações feitas ao mesmo tempo. `mudar` pode devolver null para desistir. */
export async function atualizarJob(id: string, mudar: (job: Job) => Job | null): Promise<Job | null> {
  for (let i = 0; i < 5; i++) {
    const atual = await loja().getWithMetadata(`jobs/${id}`, { type: 'json' });
    if (!atual) return null;
    const novo = mudar(atual.data as Job);
    if (!novo) return null;
    const { modified } = await loja().setJSON(`jobs/${id}`, novo, atual.etag ? { onlyIfMatch: atual.etag } : undefined);
    if (modified) return novo;
  }
  throw new Error('Não foi possível atualizar o pedido.');
}

export async function listarJobs(): Promise<Job[]> {
  const { blobs } = await loja().list({ prefix: 'jobs/' });
  const jobs: Job[] = [];
  for (let i = 0; i < blobs.length; i += 25) {
    const lote = await Promise.all(blobs.slice(i, i + 25).map((b) => loja().get(b.key, { type: 'json' }) as Promise<Job | null>));
    jobs.push(...lote.filter((j): j is Job => j !== null));
  }
  return jobs.sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
}

export function publico({ pgn: _pgn, tipoImagem: _tipo, ...job }: Job): JobPublico {
  return job;
}
