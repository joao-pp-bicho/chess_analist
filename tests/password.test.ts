import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Context } from '@netlify/edge-functions';
import { AMBIENTE, prepararAmbiente, SITE } from './apoio.ts';
import porta, { config } from '../netlify/edge-functions/password.ts';
import { assinar, criarCookie, DURACAO_SEG, iguais, sessaoValida } from '../netlify/lib/sessao.ts';
import { JANELA_MS, redeDoIp, reservarTentativa, type LojaDeTentativas } from '../netlify/lib/tentativas.ts';

let ambiente: Awaited<ReturnType<typeof prepararAmbiente>>;
before(async () => { ambiente = await prepararAmbiente(); });
after(() => ambiente.fechar());

const de = (ip: string) => ({ ip }) as Context;
const entrar = (password: string, ip: string) =>
  porta(
    new Request(`${SITE}/entrar`, { method: 'POST', body: new URLSearchParams({ password }), headers: { origin: SITE } }),
    de(ip),
  ) as Promise<Response>;

test('só as duas rotas da tarefa ficam fora da password', () => {
  assert.equal(config.path, '/*');
  assert.deepEqual(config.excludedPath, ['/api/job-image/*', '/api/job-result/*']);
});

test('sem cookie: login nas páginas e 401 na API', async () => {
  const pagina = (await porta(new Request(`${SITE}/`), de('1.1.1.1')))!;
  assert.equal(pagina.status, 401);
  assert.match(await pagina.text(), /<form method="post"/);
  const api = (await porta(new Request(`${SITE}/api/jobs`), de('1.1.1.1')))!;
  assert.equal(api.status, 401);
  assert.equal(api.headers.get('content-type'), 'application/json');
});

test('password certa dá um cookie que abre o site', async () => {
  const r = await entrar(AMBIENTE.SITE_PASSWORD, '2.2.2.2');
  assert.equal(r.status, 303);
  const cookie = r.headers.get('set-cookie')!;
  for (const parte of ['HttpOnly', 'Secure', 'SameSite=Strict', `Max-Age=${DURACAO_SEG}`]) assert.ok(cookie.includes(parte), parte);
  const pedido = new Request(`${SITE}/`, { headers: { cookie: cookie.split(';')[0]! } });
  assert.equal(await porta(pedido, de('2.2.2.2')), undefined);
});

test('cookie adulterado, expirado ou assinado com outro segredo é recusado', async () => {
  const segredo = AMBIENTE.SESSION_SECRET;
  const bom = (await criarCookie(segredo)).split(';')[0]!;
  assert.equal(await sessaoValida(bom, segredo), true);
  assert.equal(await sessaoValida(bom.slice(0, -1) + (bom.endsWith('0') ? '1' : '0'), segredo), false);
  assert.equal(await sessaoValida(bom.replace(/=\d/, '=9'), segredo), false);
  assert.equal(await sessaoValida(bom, 'outro'), false);
  assert.equal(await sessaoValida(bom, undefined), false);
  assert.equal(await sessaoValida(bom, segredo, Date.now() + (DURACAO_SEG + 5) * 1000), false);
  assert.equal(await iguais('abc', 'abd'), false);
  assert.equal((await assinar('a', 'b')).length, 64);
});

test('à sexta tentativa falhada bloqueia, mesmo com a password certa, e só esse IP', async () => {
  for (let i = 0; i < 5; i++) assert.equal((await entrar('errada', '3.3.3.3')).status, 401);
  const bloqueado = await entrar(AMBIENTE.SITE_PASSWORD, '3.3.3.3');
  assert.equal(bloqueado.status, 429);
  assert.ok(Number(bloqueado.headers.get('retry-after')) > 800);
  assert.equal((await entrar(AMBIENTE.SITE_PASSWORD, '4.4.4.4')).status, 303);
});

/** Loja em memória com escritas condicionais atómicas, como os Blobs em produção, e leituras lentas. */
function lojaAtomica(): LojaDeTentativas {
  const dados = new Map<string, { data: unknown; etag: string }>();
  let versao = 0;
  const demora = () => new Promise((r) => setTimeout(r, Math.random() * 8));
  return {
    async getWithMetadata(chave: string) {
      const atual = dados.get(chave);
      await demora();
      return atual ? { ...atual, metadata: {} } : null;
    },
    async setJSON(chave: string, data: unknown, condicao: { onlyIfNew?: boolean; onlyIfMatch?: string }) {
      await demora();
      const atual = dados.get(chave);
      if (condicao.onlyIfNew ? atual : atual?.etag !== condicao.onlyIfMatch) return { modified: false };
      dados.set(chave, { data, etag: String(++versao) });
      return { modified: true };
    },
    delete: async (chave: string) => void dados.delete(chave),
  } as unknown as LojaDeTentativas;
}

test('tentativas em paralelo não passam o limite', async () => {
  const loja = lojaAtomica();
  const reservas = await Promise.all(Array.from({ length: 30 }, () => reservarTentativa(loja, 'x')));
  const permitidas = reservas.filter((r) => r.permitida).length;
  assert.ok(permitidas >= 1 && permitidas <= 5, `${permitidas} permitidas`);
});

test('a janela de 15 minutos desliza', async () => {
  const loja = lojaAtomica();
  for (let i = 0; i < 5; i++) assert.equal((await reservarTentativa(loja, 'x', i)).permitida, true);
  assert.equal((await reservarTentativa(loja, 'x', 1000)).permitida, false);
  assert.equal((await reservarTentativa(loja, 'x', JANELA_MS + 1)).permitida, true);
});

test('agrupa IPv6 por /64', () => {
  assert.equal(redeDoIp('2001:db8:1:2:aaaa::1'), redeDoIp('2001:0db8:1:2:bbbb:1:2:3'));
  assert.notEqual(redeDoIp('2001:db8:1:2::1'), redeDoIp('2001:db8:1:3::1'));
  assert.equal(redeDoIp('9.8.7.6'), '9.8.7.6');
});

test('vindo de outro site repete o pedido uma vez, para o cookie Strict seguir', async () => {
  const cabecalhos = { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate' };
  const r = (await porta(new Request(`${SITE}/`, { headers: cabecalhos }), de('6.6.6.6')))!;
  assert.match(await r.text(), /location\.replace/);
  const segunda = (await porta(new Request(`${SITE}/?r=1`, { headers: cabecalhos }), de('6.6.6.6')))!;
  assert.equal(segunda.status, 401);
});

test('sem variáveis configuradas fica fechado', async () => {
  delete process.env.SITE_PASSWORD;
  const r = (await porta(new Request(`${SITE}/`), de('7.7.7.7')))!;
  process.env.SITE_PASSWORD = AMBIENTE.SITE_PASSWORD;
  assert.equal(r.status, 503);
});
