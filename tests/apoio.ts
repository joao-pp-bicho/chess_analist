// Ambiente de teste: Blobs em disco temporário, variáveis e /fire simulado.

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setEnvironmentContext } from '@netlify/blobs';
import { BlobsServer } from '@netlify/blobs/server';
import type { Context } from '@netlify/functions';
import { criarCookie } from '../netlify/lib/sessao.ts';

export const SITE = 'https://partidas.example';
export const AMBIENTE = {
  CLAUDE_FIRE_URL: 'https://api.anthropic.com/v1/claude_code/routines/trig_teste/fire',
  CLAUDE_ROUTINE_TOKEN: 'token-de-teste-da-tarefa',
  JOB_SECRET: 'segredo-da-tarefa',
  SITE_PASSWORD: 'cavalo-em-f3',
  SESSION_SECRET: 'segredo-da-sessao-com-32-caracteres',
};

export interface ChamadaFire {
  cabecalhos: Headers;
  texto: string;
}

export async function prepararAmbiente() {
  Object.assign(process.env, AMBIENTE);
  (globalThis as Record<string, unknown>).Netlify = {
    env: {
      get: (nome: string) => process.env[nome],
      has: (nome: string) => nome in process.env,
      set: (nome: string, valor: string) => void (process.env[nome] = valor),
      delete: (nome: string) => void delete process.env[nome],
      toObject: () => process.env,
    },
  };

  const pasta = await mkdtemp(join(tmpdir(), 'partidas-'));
  const servidor = new BlobsServer({ directory: pasta, token: 'teste' });
  const { port } = (await servidor.start()) as { port: number };
  const endereco = `http://localhost:${port}`;
  setEnvironmentContext({ edgeURL: endereco, uncachedEdgeURL: endereco, siteID: 'site', token: 'teste' });

  const fire = {
    chamadas: [] as ChamadaFire[],
    responder: (): Response => Response.json({ type: 'routine_fire', claude_code_session_url: 'https://claude.ai/code/session_1' }),
  };
  const original = globalThis.fetch;
  globalThis.fetch = async (entrada, opcoes) => {
    const url = entrada instanceof Request ? entrada.url : String(entrada);
    if (url !== AMBIENTE.CLAUDE_FIRE_URL) return original(entrada, opcoes);
    const { text } = JSON.parse(String(opcoes?.body)) as { text: string };
    fire.chamadas.push({ cabecalhos: new Headers(opcoes?.headers), texto: text });
    return fire.responder();
  };
  return {
    fire,
    async fechar() {
      globalThis.fetch = original;
      await servidor.stop();
      await rm(pasta, { recursive: true, force: true });
    },
  };
}

export const contexto = (params: Record<string, string> = {}) => ({ params, site: { url: SITE } }) as unknown as Context;

export async function pedidoComSessao(caminho: string, opcoes: RequestInit = {}): Promise<Request> {
  const cabecalhos = new Headers(opcoes.headers);
  cabecalhos.set('cookie', (await criarCookie(AMBIENTE.SESSION_SECRET)).split(';')[0]!);
  return new Request(SITE + caminho, { ...opcoes, headers: cabecalhos });
}
