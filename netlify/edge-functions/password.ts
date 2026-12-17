// Porta de entrada do site: sem cookie de sessão válido, ninguém passa.
// As duas rotas usadas pela tarefa do Claude Code ficam de fora e exigem X-Job-Secret.

import { getStore } from '@netlify/blobs';
import type { Config, Context } from '@netlify/edge-functions';
import { paginaDeLogin, paginaDeRepeticao } from '../lib/pagina-login.ts';
import { assinar, criarCookie, iguais, sessaoValida } from '../lib/sessao.ts';
import { esquecer, redeDoIp, reservarTentativa } from '../lib/tentativas.ts';

declare const Netlify: { env: { get(nome: string): string | undefined } };

const MAX_FORMULARIO = 4096;

async function entrar(pedido: Request, contexto: Context, password: string, segredo: string): Promise<Response> {
  const origem = pedido.headers.get('origin');
  if (origem && origem !== new URL(pedido.url).origin) return paginaDeLogin(403, 'Pedido recusado.');
  if (Number(pedido.headers.get('content-length') ?? 0) > MAX_FORMULARIO) return paginaDeLogin(413, 'Pedido demasiado grande.');

  const loja = getStore('login');
  // Guarda-se um HMAC do IP, não o IP.
  const chave = `ip/${await assinar(segredo, `ip:${redeDoIp(contexto.ip)}`)}`;
  let reserva;
  try {
    reserva = await reservarTentativa(loja, chave);
  } catch {
    return paginaDeLogin(503, 'Não foi possível verificar a password agora. Tenta de novo dentro de momentos.');
  }
  if (!reserva.permitida) {
    const minutos = Math.ceil(reserva.esperarSeg / 60);
    return paginaDeLogin(429, `Demasiadas tentativas falhadas. Tenta de novo daqui a ${minutos} min.`, {
      'retry-after': String(reserva.esperarSeg),
    });
  }

  let recebida = '';
  try {
    const campo = (await pedido.formData()).get('password');
    if (typeof campo === 'string') recebida = campo;
  } catch {
    // corpo inválido: conta como tentativa falhada
  }
  if (!(await iguais(recebida, password))) return paginaDeLogin(401, 'Password errada.');

  await esquecer(loja, chave).catch(() => {});
  return new Response(null, {
    status: 303,
    headers: { location: '/', 'set-cookie': await criarCookie(segredo), 'cache-control': 'no-store' },
  });
}

export default async (pedido: Request, contexto: Context): Promise<Response | undefined> => {
  const password = Netlify.env.get('SITE_PASSWORD');
  const segredo = Netlify.env.get('SESSION_SECRET');
  if (!password || !segredo) {
    return new Response('Falta configurar SITE_PASSWORD e SESSION_SECRET no Netlify.', {
      status: 503,
      headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
    });
  }

  const url = new URL(pedido.url);
  if (pedido.method === 'POST' && url.pathname === '/entrar') return entrar(pedido, contexto, password, segredo);
  if (await sessaoValida(pedido.headers.get('cookie'), segredo)) return undefined;

  if (url.pathname.startsWith('/api/')) {
    return Response.json({ erro: 'Sessão expirada. Volta a entrar.' }, { status: 401, headers: { 'cache-control': 'no-store' } });
  }
  const vemDeFora = pedido.headers.get('sec-fetch-site') === 'cross-site' && pedido.headers.get('sec-fetch-mode') === 'navigate';
  if (pedido.method === 'GET' && vemDeFora && !url.searchParams.has('r')) return paginaDeRepeticao();
  return paginaDeLogin(401);
};

export const config: Config = {
  path: '/*',
  excludedPath: ['/api/job-image/*', '/api/job-result/*'],
};
